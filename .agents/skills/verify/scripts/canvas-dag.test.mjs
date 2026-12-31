import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verifyGraphLineagePayload } from "../../../../shared/graph-lineage.mjs";
import {
  STEPS,
  addLinkedNode,
  adopt,
  adjustZone,
  buildGraphLineageSnapshot,
  canConnectNodes,
  choices,
  connectNodes,
  createHistory,
  disconnectNodes,
  duplicate,
  editCard,
  evaluateLiveGraph,
  initialRoad,
  mainCard,
  pushHistory,
  recordTryOnJob,
  redoHistory,
  removeOption,
  resolveCardSourcePhoto,
  resolveCardTargetImage,
  resolveLineageSet,
  resolveParentIds,
  resolveSendInputs,
  resolveSendSlotLedger,
  resolveTryOnInputs,
  retargetCardImage,
  satelliteParentId,
  selectConflictWinner,
  spawnControlNode,
  spawnCraftDetailNode,
  spawnPattern2dNode,
  spawnVolumeDialNode,
  tidyRoadLayout,
  toggleCardLock,
  toggleTryOnInput,
  undoHistory,
  validRoad,
  wireNodeToImageSet,
  wireNodeToInputSource,
  wouldCreateCycle,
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

  // 4. Multi-input Try-On wiring exposes conflicts between live cards of the same step.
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
  for (const [step, branch] of [["volume", volNode], ["fabric", fabricNode]]) {
    const mainId = mainCard(road, step).id;
    assert.deepEqual(resolved.conflicts.find((conflict) => conflict.step === step), {
      step,
      liveCardIds: [mainId, branch.id].sort(),
      winnerId: mainId,
      overriddenIds: [branch.id],
      reason: "mainline",
    });
  }
  assert.deepEqual(resolved.choices.volume.ratios, { "hem-drape": 1.6 });
  assert.deepEqual(resolved.choices.volume.dials, [dialA]);
  assert.deepEqual(resolved.choices.fabric, mainCard(road, "fabric").data);

  road = selectConflictWinner(road, tryonCard.id, "volume", volNode.id);
  const switchedVolume = resolveTryOnInputs(road, mainCard(road, "tryon"));
  assert.deepEqual(switchedVolume.choices.volume.ratios, { "local-pleat": 2.1 });
  assert.deepEqual(switchedVolume.choices.volume.dials, [dialB]);
  assert.deepEqual(switchedVolume.choices.fabric, resolved.choices.fabric);

  road = selectConflictWinner(road, tryonCard.id, "fabric", fabricNode.id);
  const switchedFabric = resolveTryOnInputs(road, mainCard(road, "tryon"));
  assert.equal(switchedFabric.choices.fabric.sloperPresetId, "02_satin_charmeuse");
  assert.deepEqual(switchedFabric.choices.volume, switchedVolume.choices.volume);
  for (const [step, branch] of [["volume", volNode], ["fabric", fabricNode]]) {
    const conflict = switchedFabric.conflicts.find((item) => item.step === step);
    assert.equal(conflict.winnerId, branch.id);
    assert.equal(conflict.reason, "explicit_override");
  }

  // Un-toggling removes that input cleanly; cannot empty all inputs
  road = toggleTryOnInput(road, "tryon", volNode.id);
  assert.ok(!resolveTryOnInputs(road, mainCard(road, "tryon")).inputCards.some((c) => c.id === volNode.id));
  assert.equal(validRoad(road, base.id), true);
});

test("control satellites deduplicate per parent and inherit live and excluded lineage on both sides", () => {
  const base = SAMPLE_PRESETS[0].garment;
  let road = initialRoad(base);
  const satellites = new Map();
  for (const [step, kind] of [
    ["views", "views_controls"],
    ["fabric", "fabric_controls"],
    ["volume", "volume_controls"],
    ["tryon", "tryon_controls"],
  ]) {
    const parent = mainCard(road, step);
    const spawned = spawnControlNode(road, parent);
    assert.ok(spawned, kind);
    road = spawned.road;
    const satellite = road.cards.find((card) => card.id === spawned.nodeId);
    assert.equal(satellite.data.kind, kind);
    assert.equal(satellite.data.parentNodeId, parent.id);
    assert.equal(satelliteParentId(satellite.data), parent.id);
    assert.deepEqual(resolveParentIds(road, satellite), [parent.id]);
    assert.equal(satellite.targetImageId, road.main.photo);
    const repeated = spawnControlNode(road, parent);
    assert.equal(repeated.nodeId, satellite.id);
    assert.equal(repeated.road, road);
    satellites.set(parent.id, satellite.id);
  }
  assert.equal(road.cards.length, STEPS.length + satellites.size);
  assert.equal(validRoad(road, base.id), true);

  const verifyLineage = (graph) => {
    const client = evaluateLiveGraph(graph, "send");
    const server = verifyGraphLineagePayload(buildGraphLineageSnapshot(graph, "send"));
    assert.equal(server.provided, true);
    assert.equal(server.valid, true);
    assert.equal(server.lineage.verifiedByServer, true);
    assert.deepEqual(server.lineage.liveNodeIds, client.liveNodeIds);
    assert.deepEqual(
      Object.fromEntries(server.lineage.excludedNodes.map(({ id, reason }) => [id, reason])),
      client.excludedReasons,
    );
    assert.equal(server.lineage.liveGraphHash, client.liveGraphHash);
    return client;
  };
  const live = verifyLineage(road);
  for (const [parent, satellite] of satellites) {
    assert.ok(live.liveNodeIds.includes(parent), parent);
    assert.ok(live.liveNodeIds.includes(satellite), satellite);
    assert.ok(live.liveEdges.includes(`${parent}->${satellite}`), satellite);
  }

  for (const step of ["views", "fabric", "volume"]) {
    road = disconnectNodes(road, "photo", step);
  }
  const disconnected = verifyLineage(road);
  for (const parent of ["views", "fabric", "volume"]) {
    assert.equal(disconnected.excludedReasons[parent], "no_input_source", parent);
    assert.equal(disconnected.excludedReasons[satellites.get(parent)], "no_input_source", parent);
  }

  road = disconnectNodes(road, "tryon", "send");
  const otherSink = verifyLineage(road);
  assert.equal(otherSink.excludedReasons.tryon, "other_image_set");
  assert.equal(otherSink.excludedReasons[satellites.get("tryon")], "other_image_set");
});

test("initial delivery slots map to the six direct producing branches", () => {
  const garment = SAMPLE_PRESETS[0].garment;
  const road = initialRoad(garment);
  const send = mainCard(road, "send");
  const ledger = resolveSendSlotLedger(road, send, garment);
  assert.deepEqual(ledger.map(({ slotId, sourceNodeIds }) => [slotId, sourceNodeIds]), [
    ["front", ["photo"]],
    ["back", ["views"]],
    ["fabric", ["fabric"]],
    ["tryon", ["tryon"]],
    ["detail", ["volume", "details"]],
  ]);
  assert.deepEqual(resolveParentIds(road, send), ["photo", "views", "fabric", "tryon", "volume", "details"]);
  assert.ok(ledger.every(({ wired }) => wired));
});

test("disconnecting Fabric from Send only unwires the fabric slot", () => {
  const garment = SAMPLE_PRESETS[0].garment;
  const road = initialRoad(garment);
  const initialLedger = resolveSendSlotLedger(road, mainCard(road, "send"), garment);
  const disconnected = disconnectNodes(road, "fabric", "send");
  const send = mainCard(disconnected, "send");
  const ledger = resolveSendSlotLedger(disconnected, send, garment);
  const fabric = ledger.find(({ slotId }) => slotId === "fabric");
  assert.deepEqual(fabric.sourceNodeIds, []);
  assert.equal(fabric.wired, false);
  assert.equal(fabric.status, "unwired");
  assert.ok(evaluateLiveGraph(disconnected, send.id).liveNodeIds.includes("fabric"));
  assert.deepEqual(
    ledger.filter(({ slotId }) => slotId !== "fabric"),
    initialLedger.filter(({ slotId }) => slotId !== "fabric"),
  );
});

test("adopting fabric-1 retargets the fabric slot and direct parent", () => {
  const garment = SAMPLE_PRESETS[0].garment;
  const road = initialRoad(garment);
  const options = duplicate(road, mainCard(road, "fabric"));
  const adopted = adopt(options, "fabric-1");
  const send = mainCard(adopted, "send");
  assert.equal(adopted.main.fabric, "fabric-1");
  assert.deepEqual(send.data.slotInputs, {
    ...mainCard(road, "send").data.slotInputs,
    fabric: ["fabric-1"],
  });
  assert.deepEqual(resolveParentIds(adopted, send), ["photo", "views", "fabric-1", "tryon", "volume", "details"]);
  const fabric = resolveSendSlotLedger(adopted, send, garment).find(({ slotId }) => slotId === "fabric");
  assert.deepEqual(fabric.sourceNodeIds, ["fabric-1"]);
  assert.equal(fabric.status, "ready");
});

test("tidyRoadLayout preserves parallel wiring, restores branch positions, and leaves locked nodes pinned", () => {
  const initial = initialRoad(SAMPLE_PRESETS[0].garment);
  const position = (road, step) => {
    const { x, y } = mainCard(road, step);
    return [x, y];
  };
  const moved = {
    ...initial,
    cards: initial.cards.map((card) => ["views", "fabric", "volume", "details"].includes(card.id)
      ? { ...card, x: card.x + 200, y: card.y + 350 }
      : card),
  };
  const locked = toggleCardLock(moved, "views");
  const tidied = tidyRoadLayout(locked);
  assert.equal(mainCard(tidied, "views").locked, true);
  assert.deepEqual(position(tidied, "views"), position(moved, "views"));
  for (const step of ["fabric", "volume", "details"]) {
    assert.deepEqual(position(tidied, step), position(initial, step));
  }
  const { liveEdges } = evaluateLiveGraph(tidied, "send");
  assert.deepEqual(liveEdges, evaluateLiveGraph(initial, "send").liveEdges);
  for (const step of ["views", "fabric", "volume", "details"]) {
    assert.ok(liveEdges.includes(`photo->${step}`), step);
    assert.ok(liveEdges.includes(`${step}->tryon`), step);
  }
  assert.deepEqual(liveEdges.filter((edge) => edge.endsWith("->send")), [
    "details->send", "fabric->send", "photo->send", "tryon->send", "views->send", "volume->send",
  ]);
  assert.equal(validRoad(tidied, initial.preset), true);
});

test("strict branch lineage: Reach+(photo) ∩ Reach-(tryon|send), zero silent fallback, diamond conflict switcher, and 20-mutation excluded-node non-interference", () => {
  const initial = initialRoad(SAMPLE_PRESETS[0].garment);
  let road = initial;
  const { photo, views, fabric, volume, details, tryon, send } = road.main;
  const card = (id) => road.cards.find((item) => item.id === id);
  const add = (parentId, kind, dataPatch) => {
    const added = addLinkedNode(road, card(parentId), kind, { dataPatch });
    road = added.road;
    return added.nodeId;
  };
  const resolveTryOn = () => resolveTryOnInputs(road, card(tryon));
  const resolveSend = () => resolveSendInputs(road, card(send));

  const danglingViews = add(photo, "views", { note: "Dangling views" });
  const danglingFabric = add(danglingViews, "fabric", { sloperPresetId: "dangling-fabric" });
  const orphanFabric = add(photo, "fabric", { sloperPresetId: "orphan-fabric" });
  const draftDetails = add(orphanFabric, "details");
  road = disconnectNodes(road, photo, orphanFabric);
  road = wireNodeToImageSet(road, orphanFabric, tryon);
  const sendVolume = add(photo, "volume", { ratios: { "local-pleat": 1.5 } });
  road = wireNodeToImageSet(road, sendVolume, send);
  const liveFabric = add(views, "fabric", { sloperPresetId: "02_satin_charmeuse" });
  road = wireNodeToImageSet(road, liveFabric, tryon);

  const diamond = resolveTryOn();
  const expectedTryOnIds = [photo, views, fabric, volume, details, tryon, liveFabric].sort();
  assert.deepEqual(diamond.evaluation.liveNodeIds, expectedTryOnIds);
  assert.deepEqual(resolveSend().evaluation.liveNodeIds, [...expectedTryOnIds, sendVolume, send].sort());
  assert.deepEqual(diamond.evaluation.excludedReasons, {
    [send]: "other_image_set",
    [danglingViews]: "no_image_set_target",
    [danglingFabric]: "no_image_set_target",
    [orphanFabric]: "no_input_source",
    [draftDetails]: "both_unwired",
    [sendVolume]: "other_image_set",
  });
  assert.deepEqual(card(orphanFabric).parentIds, []);
  assert.ok(card(tryon).data.inputIds.includes(orphanFabric));
  assert.ok(!diamond.inputCards.some((item) => item.id === orphanFabric));
  assert.equal(diamond.choices.fabric, card(fabric).data);
  assert.equal(selectConflictWinner(road, tryon, "fabric", orphanFabric), road);

  assert.equal(card(draftDetails).targetImageId, photo);
  for (const id of [orphanFabric, draftDetails]) {
    assert.equal(resolveCardSourcePhoto(road, card(id)), null);
    assert.equal(resolveCardTargetImage(road, card(id)).grounded, false);
  }

  const switched = selectConflictWinner(road, tryon, "fabric", liveFabric);
  const preferred = resolveTryOnInputs(switched, mainCard(switched, "tryon"));
  assert.equal(diamond.conflicts.find((item) => item.step === "fabric").winnerId, fabric);
  assert.equal(preferred.conflicts.find((item) => item.step === "fabric").winnerId, liveFabric);
  assert.equal(preferred.choices.fabric.sloperPresetId, "02_satin_charmeuse");
  assert.notEqual(preferred.evaluation.liveGraphHash, diamond.evaluation.liveGraphHash);

  const emptyPhoto = editCard(road, photo, { ...card(photo).data, image: "" });
  for (const sink of [tryon, send]) {
    assert.deepEqual(evaluateLiveGraph(emptyPhoto, sink).liveNodeIds, []);
  }
  const emptyTryOnInputs = {
    ...initial,
    cards: initial.cards.map((item) => item.id === tryon
      ? { ...item, parentIds: [], data: { ...item.data, inputIds: [] } }
      : item),
  };
  assert.deepEqual(evaluateLiveGraph(emptyTryOnInputs, tryon).liveNodeIds, []);

  // Keep the photo path live while excluding the mainline fabric, volume, and details.
  road = disconnectNodes(road, liveFabric, tryon);
  for (const id of [fabric, volume, details]) {
    road = disconnectNodes(road, photo, id);
  }
  const baselineTryOn = resolveTryOn();
  const baselineSend = resolveSend();
  for (const id of [fabric, volume, details]) {
    assert.equal(baselineTryOn.evaluation.excludedReasons[id], "no_input_source");
    assert.equal(baselineSend.evaluation.excludedReasons[id], "no_input_source");
  }
  const assertUnchanged = (mutation) => {
    for (const [current, baseline] of [[resolveTryOn(), baselineTryOn], [resolveSend(), baselineSend]]) {
      assert.equal(current.evaluation.liveGraphHash, baseline.evaluation.liveGraphHash, mutation);
      assert.deepEqual(current.choices, baseline.choices, mutation);
      assert.deepEqual(current.inputCards, baseline.inputCards, mutation);
    }
  };
  for (let i = 1; i <= 20; i++) {
    for (const [id, patch] of [
      [fabric, { sloperPresetId: "excluded-main-" + i }],
      [orphanFabric, { sloperPresetId: "excluded-orphan-" + i }],
      [danglingFabric, { sloperPresetId: "excluded-dangling-" + i }],
      [volume, { ratios: { "hem-drape": 1 + i / 10 } }],
      [details, { sized: true, size: i % 2 === 0 ? "L" : "S" }],
      [danglingViews, { note: "Draft note " + i, avoidNote: "Draft constraint " + i }],
    ]) {
      road = editCard(road, id, { ...card(id).data, ...patch });
    }
    road = {
      ...road,
      cards: road.cards.map((item) =>
        item.id === orphanFabric ? { ...item, x: item.x + 10, y: item.y - 10 } : item,
      ),
    };
    const temporary = add(draftDetails, "volume", { ratios: { "local-pleat": i } });
    road = disconnectNodes(road, draftDetails, temporary);
    assert.equal(resolveTryOn().evaluation.excludedReasons[temporary], "both_unwired");
    assertUnchanged("Mutation " + i + " with an unwired draft");
    road = removeOption(road, temporary);
    assertUnchanged("Mutation " + i + " after removing the draft");
  }

  road = wireNodeToInputSource(road, draftDetails);
  assert.equal(resolveCardTargetImage(road, card(draftDetails)).grounded, true);
  assert.equal(resolveTryOn().evaluation.excludedReasons[draftDetails], "no_image_set_target");
  road = wireNodeToImageSet(road, draftDetails, tryon);
  assert.ok(resolveTryOn().inputCards.some((item) => item.id === draftDetails));
  assert.notEqual(resolveTryOn().evaluation.liveGraphHash, baselineTryOn.evaluation.liveGraphHash);
  road = wireNodeToInputSource(road, orphanFabric);
  assert.ok(resolveTryOn().inputCards.some((item) => item.id === orphanFabric));
  assert.ok(resolveSend().inputCards.some((item) => item.id === orphanFabric));
  assert.equal(validRoad(road, road.preset), true);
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

test("controllability graph primitives: acyclic connect/disconnect, retarget, lineage, undo/redo, and Try-On version history", async () => {
  const base = SAMPLE_PRESETS[0].garment;
  let road = initialRoad(base);

  // 1. Acyclic drag-to-connect + cycle rejection + Try-On multi-input wiring
  assert.equal(canConnectNodes(road, "fabric", "fabric"), false, "self-loop must be rejected");
  assert.equal(canConnectNodes(road, "tryon", "photo"), false, "cycle into photo must be rejected");
  assert.equal(wouldCreateCycle(road, "send", "views"), true, "reverse mainline edge must detect cycle");

  const dupFab = duplicate(road, mainCard(road, "fabric"));
  const fab2Id = dupFab.cards[dupFab.cards.length - 1].id;
  assert.equal(canConnectNodes(dupFab, fab2Id, "tryon"), true);
  let wired = connectNodes(dupFab, fab2Id, "tryon");
  const tryonWired = wired.cards.find((c) => c.id === "tryon");
  assert.ok(tryonWired.data.inputIds.includes(fab2Id), "connectNodes into tryon wires inputIds");
  assert.equal(canConnectNodes(wired, fab2Id, "tryon"), false, "duplicate edge rejected");

  // 2. Lineage focus resolves exact upstream ancestors + downstream descendants + edges
  const lineage = resolveLineageSet(wired, fab2Id);
  assert.ok(lineage.nodes.has(fab2Id));
  assert.ok(lineage.descendants.has("tryon"));
  assert.ok(lineage.descendants.has("send"));
  assert.ok(lineage.edges.has(`${fab2Id}->tryon`));

  // 3. Disconnecting one branch leaves Send's other direct inputs intact.
  const unwired = disconnectNodes(wired, fab2Id, "tryon");
  assert.ok(!unwired.cards.find((c) => c.id === "tryon").data.inputIds.includes(fab2Id));
  const detachedViews = disconnectNodes(unwired, "photo", "views");
  assert.deepEqual(resolveParentIds(detachedViews, mainCard(detachedViews, "views")), []);
  assert.equal(evaluateLiveGraph(detachedViews, "send").excludedReasons.views, "no_input_source");
  assert.deepEqual(resolveParentIds(detachedViews, mainCard(detachedViews, "fabric")), ["photo"]);
  const detachedTryOn = disconnectNodes(detachedViews, "tryon", "send");
  assert.deepEqual(resolveParentIds(detachedTryOn, mainCard(detachedTryOn, "send")), [
    "photo", "views", "fabric", "volume", "details",
  ]);

  // 4. Multi-photo retargetCardImage
  let withPhoto2 = duplicate(unwired, mainCard(unwired, "photo"));
  const photo2Id = withPhoto2.cards[withPhoto2.cards.length - 1].id;
  withPhoto2 = editCard(withPhoto2, photo2Id, {
    kind: "photo",
    source: "custom-photo-2",
    title: "Custom Photo B",
    image: "/samples/01/back.jpg",
  });
  const retargeted = retargetCardImage(withPhoto2, fab2Id, photo2Id);
  const resolvedImg = resolveCardTargetImage(
    retargeted,
    retargeted.cards.find((c) => c.id === fab2Id),
  );
  assert.equal(resolvedImg.photoCardId, photo2Id);
  assert.equal(resolvedImg.title, "Custom Photo B");

  // 5. 40-step coalesced Undo / Redo history stack
  let hist = createHistory(road);
  const move1 = { ...road, cards: road.cards.map((c) => (c.id === "views" ? { ...c, x: 610 } : c)) };
  const move2 = { ...road, cards: road.cards.map((c) => (c.id === "views" ? { ...c, x: 640 } : c)) };
  hist = pushHistory(hist, move1, "move:views", 1000);
  hist = pushHistory(hist, move2, "move:views", 1200);
  assert.equal(hist.past.length, 1, "rapid same-key moves within coalesce window collapse to 1 undo step");
  assert.equal(hist.present.cards.find((c) => c.id === "views").x, 640);
  hist = undoHistory(hist);
  assert.equal(hist.present.cards.find((c) => c.id === "views").x, road.cards.find((c) => c.id === "views").x);
  hist = redoHistory(hist);
  assert.equal(hist.present.cards.find((c) => c.id === "views").x, 640);

  // 6. Non-destructive Try-On version history (cap 6, deduplicated, preserved across running jobs)
  let tryonOut = { kind: "tryon" };
  for (let i = 1; i <= 7; i++) {
    tryonOut = recordTryOnJob(tryonOut, {
      jobId: `job-${i}`,
      stage: "ready",
      progressPct: 100,
      engineTier: "fast_3d_only",
      inputHash: `h${i}`,
      inputCardIds: ["photo", "fabric"],
      sloperId: "sophie",
      fabricPresetId: "01_chiffon_sheer",
      startedAt: i * 1000,
      updatedAt: i * 1000 + 400,
    });
  }
  assert.equal(tryonOut.jobHistory.length, 6, "jobHistory caps at 6 versions");
  assert.equal(tryonOut.jobHistory[0].jobId, "job-7");
  // Starting a new queued job must not erase previous ready versions
  const runningOut = recordTryOnJob(tryonOut, {
    ...tryonOut.job,
    jobId: "job-8",
    stage: "solving_3d",
    progressPct: 45,
  });
  assert.equal(runningOut.job.stage, "solving_3d");
  assert.equal(runningOut.jobHistory.length, 6);
  assert.equal(runningOut.jobHistory[0].jobId, "job-7");

  // 7. Zero createPortal / <dialog> / window.open across ALL road files
  for (const rel of [
    "../../../../src/components/road/FloraCanvasApp.tsx",
    "../../../../src/components/road/OptionPort.tsx",
    "../../../../src/components/road/RoadMedia.tsx",
    "../../../../src/components/road/RoadDesign.tsx",
    "../../../../src/components/road/RoadVolume.tsx",
    "../../../../src/components/road/RoadResults.tsx",
  ]) {
    const src = await readFile(new URL(rel, import.meta.url), "utf8");
    assert.ok(!src.includes("createPortal"), `${rel} must not use createPortal`);
    assert.ok(!src.includes("<dialog"), `${rel} must not render <dialog>`);
    assert.ok(!src.includes("window.open"), `${rel} must not call window.open`);
  }
});
