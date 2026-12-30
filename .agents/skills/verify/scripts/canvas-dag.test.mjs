import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  STEPS,
  addLinkedNode,
  adjustZone,
  choices,
  editCard,
  initialRoad,
  mainCard,
  resolveCardTargetImage,
  resolveTryOnInputs,
  spawnCraftDetailNode,
  spawnPattern2dNode,
  spawnVolumeDialNode,
  toggleTryOnInput,
  validRoad,
} from "../../../../src/components/road/roadState.ts";
import {
  mapEvaluateToStepProbs,
  predictNextNodes,
} from "../../../../src/lib/canvasDecisions.ts";
import {
  canvasDagEn,
  canvasDagZh,
  translateCanvasDag,
} from "../../../../src/lib/i18n/slices/canvasDag.ts";
import {
  buildParametricDialReceipt,
  gradeGarmentStyle,
  rankSilhouettesForFeedback,
} from "../../../../src/lib/parametricDialEngine.ts";
import { SAMPLE_PRESETS } from "../../../../src/lib/samples.ts";

const CJK_RE = /[\u4e00-\u9fff]/;
const BANNED_VISIBLE_TERMS = [
  "JEV",
  "Luna",
  "GPT",
  "WASM",
  "ERP",
  "SPU",
  "kPa",
  "API",
  "MCP",
];

function extractPlaceholders(value) {
  return Array.from(
    new Set(Array.from(String(value).matchAll(/\{(\w+)\}/g), (m) => m[1])),
  ).sort();
}

test("predictNextNodes returns Top-3 with bare % in [0.45, 0.94], zero model names, and all 7 steps", () => {
  const base = SAMPLE_PRESETS[0].garment;
  const road = initialRoad(base);
  const photoCard = mainCard(road, "photo");

  const doneInitial = {
    photo: true,
    views: false,
    fabric: false,
    volume: false,
    details: false,
    tryon: false,
    send: false,
  };
  const first = predictNextNodes(road, photoCard, doneInitial);
  assert.deepEqual([...first.allSteps], [...STEPS]);
  assert.equal(first.allSteps.length, 7);
  assert.equal(first.top3.length, 3);
  assert.equal(first.top3[0].kind, "views");

  for (let i = 0; i < first.top3.length; i++) {
    const item = first.top3[i];
    assert.ok(
      item.probability >= 0.45 && item.probability <= 0.94,
      `probability out of band: ${item.probability}`,
    );
    assert.match(item.percentText, /^\d+%$/, `must be bare percentage: ${item.percentText}`);
    for (const term of BANNED_VISIBLE_TERMS) {
      assert.doesNotMatch(item.percentText, new RegExp(`\\b${term}\\b`, "i"));
    }
    assert.ok(Object.hasOwn(canvasDagEn, item.reasonKey), `missing reasonKey ${item.reasonKey}`);
    if (i > 0) {
      assert.ok(
        first.top3[i - 1].probability >= item.probability,
        "top3 probabilities must be monotonically non-increasing",
      );
    }
  }

  // When all 5 upstream stages are ready, Try-On should be predicted #1
  let readyRoad = editCard(road, "views", {
    ...choices(road).views,
    byPhoto: {
      [base.id]: {
        back: "/samples/01/back.jpg",
        plates: [],
        options: {},
        picks: {},
      },
    },
  });
  readyRoad = editCard(readyRoad, "fabric", {
    ...choices(readyRoad).fabric,
    sloperPresetId: "09_knit_jersey_tee",
    sloperTier: "high",
  });
  readyRoad = editCard(
    readyRoad,
    "volume",
    adjustZone(choices(readyRoad).volume, "hem-drape", 1.8),
  );
  readyRoad = editCard(readyRoad, "details", {
    ...choices(readyRoad).details,
    sized: true,
    closure: "pull_on",
  });
  const doneUpstream = {
    photo: true,
    views: true,
    fabric: true,
    volume: true,
    details: true,
    tryon: false,
    send: false,
  };
  const readyPred = predictNextNodes(
    readyRoad,
    mainCard(readyRoad, "details"),
    doneUpstream,
  );
  assert.equal(readyPred.top3[0].kind, "tryon");

  // Once Try-On is done, Send should be predicted #1
  const sendPred = predictNextNodes(
    readyRoad,
    mainCard(readyRoad, "tryon"),
    { ...doneUpstream, tryon: true },
  );
  assert.equal(sendPred.top3[0].kind, "send");

  // Bridge remote /api/evaluate nextElementProbs cleanly
  const mapped = mapEvaluateToStepProbs({
    view_pair: 0.25,
    fabric_drape: 0.88,
    silhouette_stage: 0.42,
    closure_studio: 0.19,
    ready_seal: 0.12,
  });
  assert.equal(mapped.fabric, 0.88);
  assert.equal(mapped.volume, 0.42);
  assert.equal(mapped.views, 0.25);
  assert.equal(mapped.details, 0.19);
  assert.equal(mapped.send, 0.12);

  const blended = predictNextNodes(
    road,
    mainCard(road, "views"),
    { ...doneInitial, views: true },
    mapped,
  );
  assert.equal(blended.top3[0].kind, "fabric");
  assert.ok(blended.top3[0].probability >= 0.45 && blended.top3[0].probability <= 0.94);
});

test("rankSilhouettesForFeedback for SAMPLE_PRESETS[0] returns 3 genuine dress silhouettes with zero shirts/blouses", () => {
  const dress = SAMPLE_PRESETS[0].garment;
  const ranked = rankSilhouettesForFeedback(dress, "high", 3);
  assert.equal(ranked.length, 3);

  for (let i = 0; i < ranked.length; i++) {
    const item = ranked[i];
    assert.equal(
      item.style.group,
      "dresses",
      `expected dress silhouette in Top-3, got ${item.style.id} (${item.style.group})`,
    );
    assert.notEqual(item.style.group, "shirts");
    assert.notEqual(item.style.group, "tops");
    assert.ok(
      item.probability >= 0.45 && item.probability <= 0.94,
      `probability out of D1 range: ${item.probability}`,
    );
    assert.match(item.percentText, /^\d+%$/);
    if (i > 0) {
      assert.ok(
        ranked[i - 1].probability >= item.probability,
        "ranked probabilities must be monotonic",
      );
    }
  }
});

test("DAG helpers preserve lineage, satellites, volume branching, multi-input Try-On, and validRoad", () => {
  const base = SAMPLE_PRESETS[0].garment;
  let road = initialRoad(base);

  // 1. Custom branched photo + addLinkedNode lineage
  const addedPhoto = addLinkedNode(road, mainCard(road, "photo"), "photo", {
    dataPatch: {
      source: "custom-front-2",
      title: "Custom Front 2",
      image: "/samples/02/front.jpg",
    },
  });
  road = addedPhoto.road;
  assert.equal(validRoad(road, base.id), true);

  const customPhotoCard = road.cards.find((c) => c.id === addedPhoto.nodeId);
  assert.ok(customPhotoCard);

  const linkedFabric = addLinkedNode(road, customPhotoCard, "fabric", {
    dataPatch: { sloperPresetId: "02_satin_charmeuse", sloperTier: "none" },
  });
  road = linkedFabric.road;
  const fabricNode = road.cards.find((c) => c.id === linkedFabric.nodeId);
  assert.deepEqual(fabricNode.parentIds, [customPhotoCard.id]);
  assert.equal(fabricNode.targetImageId, customPhotoCard.id);
  assert.equal(resolveCardTargetImage(road, fabricNode).photoCardId, customPhotoCard.id);
  assert.equal(resolveCardTargetImage(road, fabricNode).source, "custom-front-2");
  assert.equal(validRoad(road, base.id), true);

  // 2. spawnVolumeDialNode creates focused volume node and deduplicates repeat spawns
  const volBranch = spawnVolumeDialNode(road, fabricNode, "maxi-dress");
  road = volBranch.road;
  const volNode = road.cards.find((c) => c.id === volBranch.nodeId);
  assert.ok(volNode && volNode.data.kind === "volume");
  assert.equal(volNode.data.focusStyleId, "maxi-dress");
  assert.equal(resolveCardTargetImage(road, volNode).photoCardId, customPhotoCard.id);
  const volDup = spawnVolumeDialNode(road, fabricNode, "maxi-dress");
  assert.equal(volDup.nodeId, volBranch.nodeId);
  assert.equal(validRoad(road, base.id), true);

  // 3. spawnCraftDetailNode & spawnPattern2dNode satellites preserve parentDetailsId, targetImageId, validRoad
  const linkedDetails = addLinkedNode(road, volNode, "details");
  road = linkedDetails.road;
  const detailsNode = road.cards.find((c) => c.id === linkedDetails.nodeId);
  assert.ok(detailsNode);

  const craftSat = spawnCraftDetailNode(road, detailsNode, "collar");
  road = craftSat.road;
  const craftCard = road.cards.find((c) => c.id === craftSat.nodeId);
  assert.ok(craftCard && craftCard.data.kind === "craft_detail");
  assert.equal(craftCard.data.parentDetailsId, detailsNode.id);
  assert.equal(craftCard.data.zone, "collar");
  assert.equal(resolveCardTargetImage(road, craftCard).photoCardId, customPhotoCard.id);

  // Re-spawning craft_detail updates zone in-place without duplicating
  const craftSatUpdated = spawnCraftDetailNode(road, detailsNode, "hem");
  road = craftSatUpdated.road;
  assert.equal(craftSatUpdated.nodeId, craftSat.nodeId);
  assert.equal(road.cards.find((c) => c.id === craftSat.nodeId).data.zone, "hem");

  const patternSat = spawnPattern2dNode(road, craftCard, detailsNode.id, {
    id: "boat-neck-facing",
    atlasRefId: "C04",
    label: "Boat Neck Facing",
    labelEn: "Boat Neck Facing",
  });
  road = patternSat.road;
  const patternCard = road.cards.find((c) => c.id === patternSat.nodeId);
  assert.ok(patternCard && patternCard.data.kind === "pattern_2d");
  assert.equal(patternCard.data.parentDetailsId, detailsNode.id);
  assert.equal(patternCard.data.atlasRefId, "C04");
  assert.equal(resolveCardTargetImage(road, patternCard).photoCardId, customPhotoCard.id);
  assert.equal(validRoad(road, base.id), true);

  // 4. Multi-input Try-On wiring: toggleTryOnInput + resolveTryOnInputs merge multiple upstream nodes
  const dialA = buildParametricDialReceipt(gradeGarmentStyle("maxi-dress", 180), "en", "confirmed");
  const dialB = buildParametricDialReceipt(gradeGarmentStyle("wrap-dress", 150), "en", "confirmed");
  road = editCard(road, "volume", {
    ...choices(road).volume,
    dials: [dialA],
    ratios: { "hem-drape": 1.6 },
  });
  road = editCard(road, volNode.id, {
    ...volNode.data,
    dials: [dialB],
    ratios: { "local-pleat": 2.1 },
  });

  road = toggleTryOnInput(road, "tryon", volNode.id);
  road = toggleTryOnInput(road, "tryon", fabricNode.id);
  const tryonCard = mainCard(road, "tryon");
  const resolved = resolveTryOnInputs(road, tryonCard);
  assert.ok(resolved.inputCards.some((c) => c.id === volNode.id));
  assert.ok(resolved.inputCards.some((c) => c.id === fabricNode.id));
  assert.equal(resolved.choices.volume.ratios["hem-drape"], 1.6);
  assert.equal(resolved.choices.volume.ratios["local-pleat"], 2.1);
  assert.equal(resolved.choices.volume.dials.length, 2);
  assert.equal(resolved.choices.fabric.sloperPresetId, "02_satin_charmeuse");

  // Un-toggling removes that input cleanly; cannot empty all inputs
  road = toggleTryOnInput(road, "tryon", volNode.id);
  assert.ok(!resolveTryOnInputs(road, mainCard(road, "tryon")).inputCards.some((c) => c.id === volNode.id));
  assert.equal(validRoad(road, base.id), true);
});

test("canvasDag i18n parity, zero banned terms, zero hardcoded CJK in logic/UI, >=13px CSS, and NO NEW WINDOW", async () => {
  const enKeys = Object.keys(canvasDagEn).sort();
  const zhKeys = Object.keys(canvasDagZh).sort();
  assert.ok(enKeys.length >= 40);
  assert.deepEqual(enKeys, zhKeys, "canvasDagEn and canvasDagZh must have identical keys");

  for (const key of enKeys) {
    const enVal = canvasDagEn[key];
    const zhVal = canvasDagZh[key];
    assert.ok(enVal.trim().length > 0, `empty en value for ${key}`);
    assert.ok(zhVal.trim().length > 0, `empty zh value for ${key}`);
    assert.ok(!CJK_RE.test(enVal), `en dictionary must not contain CJK: ${key}`);
    assert.deepEqual(
      extractPlaceholders(enVal),
      extractPlaceholders(zhVal),
      `placeholder mismatch for ${key}`,
    );
    for (const term of BANNED_VISIBLE_TERMS) {
      const re = new RegExp(`\\b${term}\\b`, "i");
      assert.ok(!re.test(enVal), `canvasDagEn.${key} leaked banned term ${term}`);
      assert.ok(!re.test(zhVal), `canvasDagZh.${key} leaked banned term ${term}`);
    }
  }

  assert.equal(
    translateCanvasDag(null, "en", "canvasDag.tryon.elapsed", { seconds: 4 }),
    "4s",
  );
  assert.equal(
    translateCanvasDag(null, "zh-CN", "canvasDag.tryon.elapsed", { seconds: 4 }),
    "4 秒",
  );

  // Zero hardcoded CJK in all owned TS/TSX logic & component files
  const ownedCodeFiles = [
    "../../../../src/lib/canvasDecisions.ts",
    "../../../../src/components/road/OptionPort.tsx",
    "../../../../src/components/elements/ParametricDialCard.tsx",
    "../../../../src/components/road/RoadVolume.tsx",
    "../../../../src/components/road/RoadResults.tsx",
  ];
  for (const rel of ownedCodeFiles) {
    const src = await readFile(new URL(rel, import.meta.url), "utf8");
    const cjkLines = src
      .split("\n")
      .map((line, i) => ({ line: line.trim(), num: i + 1 }))
      .filter(({ line }) => CJK_RE.test(line));
    assert.deepEqual(cjkLines, [], `${rel} must contain zero hardcoded CJK`);
  }

  // Zero <13px CSS font sizes in parametric-dial.css
  const cssSrc = await readFile(
    new URL("../../../../src/styles/parametric-dial.css", import.meta.url),
    "utf8",
  );
  const sub13 = [];
  cssSrc.split("\n").forEach((line, idx) => {
    for (const m of line.matchAll(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)px\b/gi)) {
      if (Number(m[1]) < 13) sub13.push(`parametric-dial.css:${idx + 1} (${m[1]}px)`);
    }
  });
  assert.deepEqual(sub13, [], `Sub-13px font sizes found: ${sub13.join(", ")}`);

  // NO NEW WINDOW & zero fake sweater in RoadResults / OptionPort / ParametricDialCard
  const roadResultsSrc = await readFile(
    new URL("../../../../src/components/road/RoadResults.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(!roadResultsSrc.includes("GarmentMeasureDrawing"), "RoadResults must not import or render GarmentMeasureDrawing");
  assert.ok(!roadResultsSrc.includes("window.open"), "RoadResults must not call window.open");
  assert.ok(!roadResultsSrc.includes("<dialog"), "RoadResults must not render <dialog>");
  assert.ok(!roadResultsSrc.includes("createPortal"), "RoadResults must not use createPortal");

  const optionPortSrc = await readFile(
    new URL("../../../../src/components/road/OptionPort.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(!optionPortSrc.includes("<dialog"), "OptionPort must not render <dialog>");
  assert.ok(!optionPortSrc.includes("createPortal"), "OptionPort must not use createPortal");
  assert.ok(!optionPortSrc.includes("window.open"), "OptionPort must not call window.open");

  const dialSrc = await readFile(
    new URL("../../../../src/components/elements/ParametricDialCard.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(!dialSrc.includes("<dialog"), "ParametricDialCard must not render <dialog>");
  assert.ok(!dialSrc.includes("createPortal"), "ParametricDialCard must not use createPortal");
  assert.ok(!dialSrc.includes("window.open"), "ParametricDialCard must not call window.open");
});

test("responsive viewport layout adapts cleanly between portrait (460x840) and wide desktop (1402x877)", async () => {
  const { isPortraitLayout, toolbarPosition } = await import(
    "../../../../src/components/road/useRoadCanvas.ts"
  );
  assert.equal(isPortraitLayout(375, 812), true);
  assert.equal(isPortraitLayout(460, 840), true);
  assert.equal(isPortraitLayout(1402, 877), false);

  for (const vw of [375, 460, 1402]) {
    const bar = toolbarPosition(vw + 300, 1, false, vw);
    assert.ok(bar.width <= vw - 24, `toolbar width ${bar.width} must stay within viewport ${vw}`);
    assert.ok(bar.center - bar.width / 2 >= 11.5, `toolbar left edge clipped at ${vw}`);
    assert.ok(bar.center + bar.width / 2 <= vw - 11.5, `toolbar right edge clipped at ${vw}`);
  }

  const floraCss = await readFile(
    new URL("../../../../src/styles/flora-canvas.css", import.meta.url),
    "utf8",
  );
  assert.match(floraCss, /\.fc-shell\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*width:\s*100%;/s);
});
