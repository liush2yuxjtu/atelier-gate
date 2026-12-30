import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ERP_STRETCH_TIERS } from "../../../../shared/fabric-stretch-tiers.mjs";
import {
  sloperFabric3dEn,
  sloperFabric3dZh,
  translateSloperFabric3d,
} from "../../../../src/lib/i18n/slices/sloperFabric3d.ts";
import { SAMPLE_PRESETS } from "../../../../src/lib/samples.ts";
import {
  buildProceduralMiaFallback,
  buildSloperBaseMesh,
  buildSloperReceipt,
  createSloperDynamicState,
  deformSloperForFabric,
  evaluateSloperBookAdvice,
  getFabricCatalogItem,
  getFabricsByTier,
  matchSloperForGarment,
  SLOPER_DEFINITIONS,
  SLOPER_FABRIC_CATALOG,
  SLOPER_IDS,
  SLOPER_PRESET_IDS,
  stepSloperDynamics,
  triggerSloperPoke,
  triggerSloperWind,
} from "../../../../src/lib/sloper3dFabricEngine.ts";

const CJK_RE = /\p{Script=Han}/u;
const BANNED_UI_TERMS = ["SPU", "ERP", "WASM", "kPa"];

function readRepoFile(relFromHere) {
  return readFileSync(new URL(relFromHere, import.meta.url), "utf8");
}

test("all 10 FreeSewing slopers generate valid non-empty 3D meshes with zero NaN", () => {
  assert.equal(SLOPER_IDS.length, 10);
  const chiffon = getFabricCatalogItem("01_chiffon_sheer");
  const signatures = new Set();

  for (const sloperId of SLOPER_IDS) {
    assert.ok(SLOPER_DEFINITIONS[sloperId], `Missing definition for ${sloperId}`);
    const base = buildSloperBaseMesh(sloperId);
    const nv = base.basePos.length / 3;
    assert.ok(nv > 100, `${sloperId} vertex count too small: ${nv}`);
    assert.ok(base.idx.length > 300 && base.idx.length % 3 === 0, `${sloperId} invalid index buffer`);
    assert.ok(base.hemIndices.length >= 16, `${sloperId} missing hem contour`);
    for (let i = 0; i < base.idx.length; i++) {
      assert.ok(base.idx[i] < nv, `${sloperId} triangle index out of bounds`);
    }

    const deformed = deformSloperForFabric(sloperId, chiffon, 0);
    assert.equal(deformed.pos.length, base.basePos.length);
    assert.equal(deformed.norm.length, base.basePos.length);
    assert.ok(deformed.pos.every(Number.isFinite), `${sloperId} produced non-finite position`);
    assert.ok(deformed.norm.every(Number.isFinite), `${sloperId} produced non-finite normal`);
    assert.ok(deformed.metrics.hemWidthCm > 10, `${sloperId} hemWidthCm invalid`);
    assert.ok(deformed.metrics.verticalDropCm > 10, `${sloperId} verticalDropCm invalid`);
    assert.ok(deformed.metrics.drapeRatio > 0 && deformed.metrics.drapeRatio <= 1, `${sloperId} drapeRatio out of range`);
    assert.ok(Number.isInteger(deformed.metrics.foldCount) && deformed.metrics.foldCount >= 2);

    signatures.add(`${nv}:${Math.round(base.anchorY * 100)}:${Math.round(base.restHemY * 100)}:${Math.round(base.flareGain * 1000)}`);
  }

  // Ensure every sloper has distinct geometry
  assert.equal(signatures.size, 10, "All 10 slopers should have distinct 3D geometry profiles");

  const fallbackMia = buildProceduralMiaFallback();
  assert.ok(fallbackMia.pos.length > 3000 && fallbackMia.pos.every(Number.isFinite));
  assert.ok(fallbackMia.norm.every(Number.isFinite));
});

test("all 4 ERP stretch tiers map cleanly to all 15 physical fabrics (total = 15, stock = 3082)", () => {
  assert.equal(SLOPER_PRESET_IDS.length, 15);
  assert.equal(SLOPER_FABRIC_CATALOG.length, 15);

  const seen = new Set();
  let totalInTiers = 0;
  let totalStock = 0;
  for (const tierEntry of ERP_STRETCH_TIERS) {
    const items = getFabricsByTier(tierEntry.tier);
    assert.ok(items.length >= 3, `Expected >= 3 fabrics in tier ${tierEntry.tier}`);
    for (const item of items) {
      assert.equal(item.tier, tierEntry.tier);
      assert.equal(item.erpCode, tierEntry.erpCode);
      assert.ok(!seen.has(item.presetId), `Duplicate preset ${item.presetId}`);
      seen.add(item.presetId);
      totalInTiers++;
      totalStock += item.stockCount;
      assert.ok(item.physics.weight > 50, `${item.presetId} weight invalid`);
      assert.ok(item.physics.bendingWarpRatio > 20, `${item.presetId} bending invalid`);
      assert.match(item.swatchHex, /^#[0-9a-f]{6}$/);
    }
  }

  assert.equal(totalInTiers, 15);
  assert.equal(seen.size, 15);
  assert.equal(getFabricsByTier("all").length, 15);
  assert.equal(totalStock, 3082, "Real catalog stock counts across 15 presets should sum to 3,082");
});

test("physical differentiation: chiffon vs denim, 0° vs 45° satin, high-stretch knit vs non-stretch woven", () => {
  const chiffon = getFabricCatalogItem("01_chiffon_sheer");
  const satin = getFabricCatalogItem("02_satin_charmeuse");
  const poplin = getFabricCatalogItem("03_cotton_poplin_shirt");
  const denim = getFabricCatalogItem("07_denim_heavy");
  const spandex = getFabricCatalogItem("10_knit_nylon_spandex");

  // 1. Chiffon vs Heavy Denim on flared dress (sasha) & circle skirt (sandy)
  for (const sloper of ["sasha", "sandy"]) {
    const soft = deformSloperForFabric(sloper, chiffon, 0);
    const rigid = deformSloperForFabric(sloper, denim, 0);
    assert.ok(
      rigid.metrics.hemWidthCm - soft.metrics.hemWidthCm > 6,
      `${sloper}: expected denim hem (${rigid.metrics.hemWidthCm}) wider than chiffon (${soft.metrics.hemWidthCm})`,
    );
    assert.ok(
      soft.metrics.drapeRatio - rigid.metrics.drapeRatio > 0.18,
      `${sloper}: expected chiffon drape (${soft.metrics.drapeRatio}) > denim (${rigid.metrics.drapeRatio})`,
    );
    assert.ok(
      soft.metrics.foldCount > rigid.metrics.foldCount,
      `${sloper}: expected chiffon folds (${soft.metrics.foldCount}) > denim (${rigid.metrics.foldCount})`,
    );
    assert.ok(soft.metrics.alpha < 0.8 && rigid.metrics.alpha === 1.0, "Chiffon must be translucent vs opaque denim");
  }

  // 2. 0° Straight vs 45° Bias Satin on draped long dress (sophie)
  const straightSatin = deformSloperForFabric("sophie", satin, 0);
  const biasSatin = deformSloperForFabric("sophie", satin, 45);
  assert.ok(
    biasSatin.metrics.verticalDropCm > straightSatin.metrics.verticalDropCm + 2.5,
    `Expected 45° satin drop (${biasSatin.metrics.verticalDropCm}) > 0° satin (${straightSatin.metrics.verticalDropCm})`,
  );
  assert.ok(
    biasSatin.metrics.drapeRatio > straightSatin.metrics.drapeRatio,
    `Expected 45° satin drape (${biasSatin.metrics.drapeRatio}) > 0° satin`,
  );
  assert.ok(
    biasSatin.metrics.hemWidthCm < straightSatin.metrics.hemWidthCm,
    `Expected 45° satin hem (${biasSatin.metrics.hemWidthCm}) narrower than 0° satin (${straightSatin.metrics.hemWidthCm})`,
  );
  assert.ok(satin.optical.sheen >= 0.8, "Satin must preserve glossy sheen");

  // 3. High-stretch knit vs non-stretch woven on knit top (teagan)
  const knitTop = deformSloperForFabric("teagan", spandex, 0);
  const wovenTop = deformSloperForFabric("teagan", poplin, 0);
  assert.equal(spandex.prototypeRoute, "knit_negative_ease");
  assert.equal(poplin.prototypeRoute, "woven_positive_ease");
  assert.ok(spandex.physics.stretchWeftRatio < poplin.physics.stretchWeftRatio * 0.05);
  assert.ok(knitTop.metrics.drapeRatio > wovenTop.metrics.drapeRatio);
  assert.ok(knitTop.metrics.verticalDropCm > wovenTop.metrics.verticalDropCm);
});

test("interactive wind & poke dynamics disturb the 3D sloper and settle cleanly for idle WebGL hygiene", () => {
  const chiffon = getFabricCatalogItem("01_chiffon_sheer");
  const dyn = createSloperDynamicState();
  assert.equal(dyn.settled, true);

  const rest = deformSloperForFabric("sophie", chiffon, 0, dyn);
  triggerSloperWind(dyn, true);
  triggerSloperPoke(dyn, chiffon.physics);
  for (let i = 0; i < 18; i++) stepSloperDynamics(dyn, chiffon.physics, 1 / 60);
  assert.equal(dyn.settled, false);

  const blown = deformSloperForFabric("sophie", chiffon, 0, dyn);
  let maxDelta = 0;
  for (let i = 0; i < rest.pos.length; i++) {
    maxDelta = Math.max(maxDelta, Math.abs(blown.pos[i] - rest.pos[i]));
  }
  assert.ok(maxDelta > 0.015, `Expected visible wind/poke deformation > 1.5cm, got ${maxDelta}`);

  // Turn wind off and confirm spring-damper settles cleanly so RAF can halt
  triggerSloperWind(dyn, false);
  let stillRunning = true;
  for (let i = 0; i < 600 && stillRunning; i++) {
    stillRunning = stepSloperDynamics(dyn, chiffon.physics, 1 / 60);
  }
  assert.equal(stillRunning, false, "Dynamics must settle cleanly after wind stops");
  assert.equal(dyn.settled, true);
});

test("matchSloperForGarment accurately matches all 8 sample garments plus synthetic categories", () => {
  const expectedBySampleId = {
    "draped-maxi": "sophie",
    "clo-myz0571": "teagan",
    "charcoal-knit": "teagan",
    "ivory-corset": "bella",
    "clo-sya0942": "breanna",
    "pink-mermaid": "sasha",
    "honey-halter": "bella",
    "clo-fuz0473": "teagan",
  };

  for (const preset of SAMPLE_PRESETS) {
    const matched = matchSloperForGarment(preset.garment);
    assert.equal(
      matched,
      expectedBySampleId[preset.id],
      `Sample ${preset.id} (${preset.shortLabel}) expected ${expectedBySampleId[preset.id]}, got ${matched}`,
    );
  }

  // Additional synthetic garments covering simone, jaeger, sarah, sandy, titan
  assert.equal(
    matchSloperForGarment({ closure: "button_placket", fabric: "poplin", scopeTarget: "top_only", sleeveStyle: "wrist_long" }),
    "simone",
  );
  assert.equal(
    matchSloperForGarment({ silhouette: "architectural", fabric: "twill", sleeveStyle: "wrist_long", scopeTarget: "top_only" }),
    "jaeger",
  );
  assert.equal(
    matchSloperForGarment({ scopeTarget: "bottom_only", silhouette: "skimming" }),
    "sarah",
  );
  assert.equal(
    matchSloperForGarment({ scopeTarget: "bottom_only", silhouette: "architectural" }),
    "sandy",
  );
  assert.equal(
    matchSloperForGarment({ scopeTarget: "bottom_only", garmentSpec: { measurements: { category: "pants" } } }),
    "titan",
  );
});

test("receipt builder and textbook rules align with FabricDrapeCompareReceipt and Vol.2/3/4 pages", () => {
  const satin = getFabricCatalogItem("02_satin_charmeuse");
  const denim = getFabricCatalogItem("07_denim_heavy");
  const m1 = deformSloperForFabric("sophie", satin, 45).metrics;
  const m2 = deformSloperForFabric("sophie", denim, 45).metrics;
  const receipt = buildSloperReceipt({
    sloperId: "sophie",
    primaryPresetId: satin.presetId,
    primaryLabel: "Silk satin",
    primaryMetrics: m1,
    comparePresetId: denim.presetId,
    compareLabel: "Heavy denim",
    compareMetrics: m2,
    grainDeg: 45,
  });

  assert.equal(receipt.form, "bias_drape");
  assert.equal(receipt.selectedPresetId, "02_satin_charmeuse");
  assert.equal(receipt.grainDeg, 45);
  assert.equal(receipt.entries.length, 2);
  assert.ok(receipt.bookAdviceIds.includes("bias_or_zipper_for_non_stretch"));
  assert.ok(receipt.bookAdviceIds.includes("flare_requires_fluid_fabric"));

  const sleeveAdvice = evaluateSloperBookAdvice("simone", [denim]);
  assert.ok(sleeveAdvice.some((a) => a.id === "sleeve_cap_ease_by_thickness" && a.pages[0].volume === 2 && a.pages[0].page === 166));
});

test("zero hardcoded CJK in .ts/.tsx, zero <13px fonts in CSS/TSX, single capsule, and zero banned terms", () => {
  const engineSrc = readRepoFile("../../../../src/lib/sloper3dFabricEngine.ts");
  const nodeSrc = readRepoFile("../../../../src/components/elements/SloperFabric3DNode.tsx");
  const cssSrc = readRepoFile("../../../../src/styles/sloper-fabric-3d.css");

  assert.doesNotMatch(engineSrc, CJK_RE, "sloper3dFabricEngine.ts must contain zero hardcoded CJK");
  assert.doesNotMatch(nodeSrc, CJK_RE, "SloperFabric3DNode.tsx must contain zero hardcoded CJK");

  // Check >= 13px floor across CSS and TSX
  for (const [name, src] of [
    ["sloper-fabric-3d.css", cssSrc],
    ["SloperFabric3DNode.tsx", nodeSrc],
  ]) {
    for (const m of src.matchAll(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)px\b/gi)) {
      assert.ok(Number(m[1]) >= 13, `${name} contains sub-13px font-size: ${m[0]}`);
    }
    for (const m of src.matchAll(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)rem\b/gi)) {
      assert.ok(Number(m[1]) * 16 + 1e-6 >= 13, `${name} contains sub-13px rem font-size: ${m[0]}`);
    }
    assert.doesNotMatch(src, /\btext-xs\b/, `${name} must not use text-xs (12px)`);
  }

  // Single frosted floating capsule check
  const capsuleMatches = nodeSrc.match(/data-sloper-capsule="true"/g) ?? [];
  assert.equal(capsuleMatches.length, 1, "Must render exactly ONE floating glass capsule");

  // Zero banned terms in visible UI JSX
  const returnIdx = nodeSrc.indexOf("return (");
  assert.ok(returnIdx > 0);
  const jsxOnly = nodeSrc.slice(returnIdx).replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  for (const term of BANNED_UI_TERMS) {
    assert.doesNotMatch(jsxOnly, new RegExp(`\\b${term}\\b`, "i"), `Visible JSX leaked banned term ${term}`);
  }
});

test("sloperFabric3dZh and sloperFabric3dEn have 100% key, placeholder parity, and clean designer copy", () => {
  const enKeys = Object.keys(sloperFabric3dEn).sort();
  const zhKeys = Object.keys(sloperFabric3dZh).sort();
  assert.deepEqual(zhKeys, enKeys, "sloperFabric3dZh and sloperFabric3dEn keys must match 100%");

  const placeholders = (text) => [...String(text).matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]).sort();
  for (const key of enKeys) {
    const enVal = sloperFabric3dEn[key];
    const zhVal = sloperFabric3dZh[key];
    assert.ok(enVal.trim().length > 0, `Empty en key: ${key}`);
    assert.ok(zhVal.trim().length > 0, `Empty zh key: ${key}`);
    assert.doesNotMatch(enVal, CJK_RE, `en key ${key} must not contain CJK`);
    assert.deepEqual(placeholders(zhVal), placeholders(enVal), `Placeholder mismatch on ${key}`);
    for (const term of BANNED_UI_TERMS) {
      const re = new RegExp(`\\b${term}\\b`, "i");
      assert.doesNotMatch(enVal, re, `en key ${key} leaked banned term ${term}`);
      assert.doesNotMatch(zhVal, re, `zh key ${key} leaked banned term ${term}`);
    }
  }

  assert.equal(translateSloperFabric3d("zh-CN", "sf3d.applyCta"), "选用此料");
  assert.equal(translateSloperFabric3d("en", "sf3d.applyCta"), "Apply fabric");
  assert.equal(translateSloperFabric3d("zh-CN", "sf3d.stockCount", { count: 352 }), "352 款现货");
});
