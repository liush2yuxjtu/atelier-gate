import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  BIAS_GRAIN_PAGES,
  createDrapeFixture,
  createEstimatedDrapeSimulation,
  createWasmDrapeSimulation,
  defaultDrapePresets,
  DRAPE_FORMS,
  DRAPE_PRESET_IDS,
  DRAPE_SETTLE_STEPS,
  estimateDrape,
  evaluateBookFabricRules,
  referencePresetFor,
  resolveDrapeMaterial,
  suggestDrapeForm,
} from "../../../../src/lib/multiFabricDrapeEngine.ts";
import { drapeCompareEn, drapeCompareZh } from "../../../../src/lib/i18n/slices/drapeCompare.ts";

const solver = await WebAssembly.compile(await readFile(new URL("../../../../public/data/cloth_solver.wasm", import.meta.url)));
const chiffon = resolveDrapeMaterial("01_chiffon_sheer");
const satin = resolveDrapeMaterial("02_satin_charmeuse");
const poplin = resolveDrapeMaterial("03_cotton_poplin_shirt");
const suiting = resolveDrapeMaterial("06_woven_twill_suiting");
const denim = resolveDrapeMaterial("07_denim_heavy");
const jersey = resolveDrapeMaterial("09_knit_jersey_tee");
const mesh = resolveDrapeMaterial("15_pu_lace_specialty");

async function nativeSlot(fixture, material, grain = 0) {
  return createWasmDrapeSimulation((await WebAssembly.instantiate(solver)).exports, fixture, material, grain);
}

function stepTogether(sims, count = DRAPE_SETTLE_STEPS) {
  for (let i = 0; i < count; i++) {
    for (const sim of sims) sim.step();
  }
  return sims.map((sim) => sim.measure());
}

function assertValidMetrics(metrics) {
  assert.ok(Number.isFinite(metrics.drapeRatio) && metrics.drapeRatio >= 0 && metrics.drapeRatio <= 1);
  assert.ok(Number.isFinite(metrics.hemWidthCm) && metrics.hemWidthCm > 0);
  assert.ok(Number.isInteger(metrics.foldCount) && metrics.foldCount >= 0);
  assert.ok(Number.isFinite(metrics.verticalDropCm) && metrics.verticalDropCm > 0);
  assert.ok(metrics.sheen >= 0 && metrics.sheen <= 1);
  assert.ok(metrics.alpha > 0 && metrics.alpha <= 1);
}

test("the seven designer options read their physical and optical properties from the presets", () => {
  assert.equal(DRAPE_PRESET_IDS.length, 7);
  assert.equal(chiffon.physics.weight, 80);
  assert.equal(chiffon.physics.bendingWarpRatio, 85);
  assert.equal(chiffon.optical.alpha, 0.78);
  assert.equal(satin.physics.weight, 115);
  assert.equal(satin.optical.sheen, 0.78);
  assert.equal(poplin.physics.bendingWarpRatio, 1650);
  assert.equal(suiting.physics.bendingWarpRatio, 3600);
  assert.equal(denim.physics.bendingWarpRatio, 7600);
  assert.equal(jersey.physics.stretchWeftRatio, 34000);
  assert.equal(mesh.optical.alpha, 0.84);
  assert.equal(mesh.optical.lace, 1);
});

test("default presets use the same garment form and include a recognized active material", () => {
  const garment = { sleeveCut: "bell_flare", silhouette: "skimming", garmentLength: "waist", fabric: "poplin" };
  assert.equal(suggestDrapeForm(garment), "lantern_sleeve");
  assert.equal(suggestDrapeForm({ ...garment, sleeveCut: "set_in", silhouette: "draped" }), "bias_drape");
  assert.equal(suggestDrapeForm({ ...garment, sleeveCut: "set_in", garmentLength: "midi" }), "flare_skirt");
  assert.equal(suggestDrapeForm({ ...garment, sleeveCut: "set_in" }), "bodice_hem");
  assert.deepEqual(defaultDrapePresets("flare_skirt"), [chiffon.id, poplin.id, jersey.id]);
  assert.deepEqual(defaultDrapePresets("lantern_sleeve", referencePresetFor(null, garment)), [
    poplin.id, chiffon.id, denim.id,
  ]);
  assert.equal(referencePresetFor({ company: { physicsPresetId: satin.id } }, garment), satin.id);
});

test("separate native slots do not share memory and form different hems from identical starting meshes", async (t) => {
  const fixture = createDrapeFixture("flare_skirt");
  const sims = await Promise.all([chiffon, denim, jersey].map((material) => nativeSlot(fixture, material)));
  assert.equal(new Set(sims.map((sim) => sim.positions.buffer)).size, 3);
  assert.deepEqual(sims[0].positions, sims[1].positions);
  assert.deepEqual(sims[1].positions, sims[2].positions);
  const untouched = sims[1].positions.slice();
  sims[0].flick();
  sims[0].step();
  assert.notDeepEqual(sims[0].positions, untouched);
  assert.deepEqual(sims[1].positions, untouched);

  const matched = await Promise.all([chiffon, denim, jersey].map((material) => nativeSlot(fixture, material)));
  const [fine, rigid, stretch] = stepTogether(matched);
  [fine, rigid, stretch].forEach(assertValidMetrics);
  assert.ok(chiffon.physics.bendingWarpRatio < denim.physics.bendingWarpRatio);
  assert.ok(fine.foldCount > rigid.foldCount, `Expected more chiffon folds: ${fine.foldCount} vs ${rigid.foldCount}`);
  assert.ok(fine.drapeRatio - rigid.drapeRatio > 0.1);
  assert.ok(rigid.hemWidthCm - fine.hemWidthCm > 5);
  assert.ok(fine.verticalDropCm - rigid.verticalDropCm > 2);
  assert.ok(stretch.verticalDropCm > rigid.verticalDropCm);
  assert.ok(fine.alpha < rigid.alpha);
  t.diagnostic(`Native chiffon ${JSON.stringify(fine)}`);
  t.diagnostic(`Native denim ${JSON.stringify(rigid)}`);
});

test("native satin at 45 degrees drops farther and drapes inward on the same bias form", async (t) => {
  const fixture = createDrapeFixture("bias_drape");
  const [straight, bias] = await Promise.all([nativeSlot(fixture, satin), nativeSlot(fixture, satin, 45)]);
  assert.deepEqual(straight.positions, bias.positions);
  const [a, b] = stepTogether([straight, bias]);
  [a, b].forEach(assertValidMetrics);
  assert.ok(b.drapeRatio - a.drapeRatio > 0.035, `Native bias drape: ${b.drapeRatio} vs ${a.drapeRatio}`);
  assert.ok(b.verticalDropCm - a.verticalDropCm > 0.15, `Native bias drop: ${b.verticalDropCm} vs ${a.verticalDropCm}`);
  assert.ok(b.hemWidthCm < a.hemWidthCm);
  assert.equal(b.sheen, a.sheen);
  assert.equal(b.alpha, a.alpha);
  t.diagnostic(`Native straight satin ${JSON.stringify(a)}`);
  t.diagnostic(`Native bias satin ${JSON.stringify(b)}`);
});

test("all garment fixtures step in the native solver and keep their same pinned edges when disturbed", async () => {
  assert.deepEqual(Object.values(DRAPE_FORMS).map(({ rig }) => rig), [0, 4, 1, 2]);
  for (const form of Object.keys(DRAPE_FORMS)) {
    const fixture = createDrapeFixture(form);
    const control = await nativeSlot(fixture, poplin);
    const disturbed = await nativeSlot(fixture, poplin);
    stepTogether([control, disturbed], 50);
    assert.deepEqual(control.positions, disturbed.positions);
    disturbed.setWind(true);
    disturbed.flick();
    stepTogether([control, disturbed], 24);
    assert.notDeepEqual(control.positions, disturbed.positions, form);
    assert.ok(disturbed.normals.every(Number.isFinite), form);
    assertValidMetrics(disturbed.measure());
    for (let vertex = 0; vertex < fixture.pinned.length; vertex++) {
      if (fixture.pinned[vertex]) {
        const i = vertex * 3;
        assert.deepEqual(disturbed.positions.subarray(i, i + 3), fixture.initialPositions.subarray(i, i + 3), form);
      }
    }
  }
});

test("sleeve material changes preserve the underarm seam and bodice material changes alter the hem", async () => {
  const sleeve = createDrapeFixture("lantern_sleeve");
  const sleeves = await Promise.all([chiffon, denim].map((material) => nativeSlot(sleeve, material)));
  const [chiffonSleeve, denimSleeve] = stepTogether(sleeves);
  for (const { positions } of sleeves) {
    const first = sleeve.hem[0] * 3;
    const last = sleeve.hem.at(-1) * 3;
    assert.deepEqual(positions.subarray(first, first + 3), positions.subarray(last, last + 3));
  }
  assert.ok(chiffonSleeve.drapeRatio - denimSleeve.drapeRatio > 0.1);
  assert.ok(denimSleeve.hemWidthCm - chiffonSleeve.hemWidthCm > 0.5);

  const bodice = createDrapeFixture("bodice_hem");
  const hems = await Promise.all([chiffon, denim].map((material) => nativeSlot(bodice, material)));
  const [softHem, rigidHem] = stepTogether(hems);
  assert.ok(softHem.verticalDropCm > rigidHem.verticalDropCm + 1);
  assert.ok(softHem.drapeRatio > rigidHem.drapeRatio + 0.1);
});

test("the offline estimate is deterministic and preserves material and grain differences", () => {
  const skirt = createDrapeFixture("flare_skirt");
  const fine = estimateDrape(skirt, chiffon, 0);
  const rigid = estimateDrape(skirt, denim, 0);
  assert.deepEqual(fine, estimateDrape(skirt, chiffon, 0));
  assert.ok(fine.foldCount > rigid.foldCount);
  assert.ok(fine.drapeRatio > rigid.drapeRatio);
  assert.ok(fine.hemWidthCm < rigid.hemWidthCm);
  assert.ok(fine.verticalDropCm > rigid.verticalDropCm);
  const biasForm = createDrapeFixture("bias_drape");
  const straight = estimateDrape(biasForm, satin, 0);
  const bias = estimateDrape(biasForm, satin, 45);
  assert.ok(bias.drapeRatio > straight.drapeRatio);
  assert.ok(bias.verticalDropCm > straight.verticalDropCm);

  for (const form of Object.keys(DRAPE_FORMS)) {
    const fixture = createDrapeFixture(form);
    for (const id of DRAPE_PRESET_IDS) {
      for (const grain of [0, 45]) {
        const sim = createEstimatedDrapeSimulation(fixture, resolveDrapeMaterial(id), grain);
        assert.equal(sim.source, "estimated");
        assert.ok(sim.positions.every(Number.isFinite), `${form}/${id}/${grain}`);
        assertValidMetrics(sim.measure());
      }
    }
  }
  const animated = createEstimatedDrapeSimulation(skirt, chiffon, 0);
  const initial = animated.positions.slice();
  animated.setWind(true);
  animated.flick();
  stepTogether([animated], 30);
  assert.notDeepEqual(animated.positions, initial);
  assertValidMetrics(animated.measure());
});

test("the slip rules use Vol. 4 pp. 472, 478 and 484 for woven and elastic constructions", () => {
  for (const form of ["bias_drape", "bodice_hem"]) {
    const advice = evaluateBookFabricRules(form, [satin, jersey, mesh]);
    assert.deepEqual(advice.map(({ id, presetId, pages }) => [id, presetId, pages]), [
      ["bias_or_zipper_for_non_stretch", satin.id, [{ volume: 4, page: 472 }, { volume: 4, page: 478 }]],
      ["elastic_drops_waist_dart", jersey.id, [{ volume: 4, page: 484 }]],
    ]);
  }
  assert.deepEqual(BIAS_GRAIN_PAGES, [{ volume: 1, page: 100 }, { volume: 4, page: 478 }]);
});

test("the flare rule uses Vol. 3 p. 38 and triggers at the firmness boundary on wide forms", () => {
  const atThreshold = { ...poplin, physics: { ...poplin.physics, bendingWarpRatio: 2500 } };
  const belowThreshold = { ...poplin, physics: { ...poplin.physics, bendingWarpRatio: 2499 } };
  for (const form of ["flare_skirt", "bias_drape"]) {
    const advice = evaluateBookFabricRules(form, [chiffon, belowThreshold, atThreshold, suiting, denim]);
    const flare = advice.filter(({ id }) => id === "flare_requires_fluid_fabric");
    assert.deepEqual(flare.map(({ presetId }) => presetId), [poplin.id, suiting.id, denim.id]);
    assert.ok(flare.every(({ pages }) => pages.length === 1 && pages[0].volume === 3 && pages[0].page === 38));
  }
  assert.ok(evaluateBookFabricRules("bodice_hem", [suiting]).every(({ id }) => id !== "flare_requires_fluid_fabric"));
});

test("the sleeve rule uses Vol. 2 p. 166 and maps light, medium, and coating fabrics to the specified ease ranges", () => {
  const withWeight = (weight, thickness) => ({ ...poplin, physics: { ...poplin.physics, weight, thickness } });
  const advice = evaluateBookFabricRules("lantern_sleeve", [
    chiffon, withWeight(139, 0.25), withWeight(140, 0.32), withWeight(240, 0.62),
    withWeight(245, 0.36), withWeight(245, 0.61), withWeight(250, 0.40), suiting, denim,
  ]);
  assert.deepEqual(advice.map(({ easeCm }) => easeCm), [
    [0, 2], [0, 2], [2, 3], [2, 3], [2, 3], [4, 5], [4, 5], [4, 5], [4, 5],
  ]);
  assert.ok(advice.every(({ id, pages }) =>
    id === "sleeve_cap_ease_by_thickness" && pages.length === 1 && pages[0].volume === 2 && pages[0].page === 166,
  ));
});

test("Chinese and English provide identical keys and placeholder multisets", () => {
  assert.deepEqual(Object.keys(drapeCompareZh).sort(), Object.keys(drapeCompareEn).sort());
  const placeholders = (text) => [...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((match) => match[1]).sort();
  for (const key of Object.keys(drapeCompareEn)) {
    assert.deepEqual(placeholders(drapeCompareZh[key]), placeholders(drapeCompareEn[key]), key);
  }
});

test("the component and engine contain no hardcoded Han text", async () => {
  for (const file of [
    "../../../../src/components/elements/MultiFabricDrapeStage.tsx",
    "../../../../src/lib/multiFabricDrapeEngine.ts",
  ]) {
    assert.doesNotMatch(await readFile(new URL(file, import.meta.url), "utf8"), /\p{Script=Han}/u, file);
  }
});
