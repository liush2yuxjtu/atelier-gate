import test from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_PRESETS } from "../../../../src/lib/samples.ts";
import {
  STEPS, initialRoad, choices, compose, mainCard, adjustZone, duplicate, editCard, adopt, resolveParentIds,
  removeOption, currentViews, validRoad, forCard, variantLetter, applyReference, fabricTier, sameLook,
} from "../../../../src/components/road/roadState.ts";

const base = SAMPLE_PRESETS[0].garment;
const start = () => initialRoad(base);
const fresh = (r, kind) => duplicate(r, mainCard(r, kind));
const look = r => compose(base, choices(r));
const option = r => r.cards.at(-1);

test("initialRoad fans out four parallel branches and wires all six upstream branches 1-to-1 into Send slots", () => {
  const road = start();
  const inputs = ["photo", "views", "fabric", "volume", "details"];
  const sendParents = ["photo", "views", "fabric", "tryon", "volume", "details"];
  const expectedParents = {
    photo: [],
    views: ["photo"],
    fabric: ["photo"],
    volume: ["photo"],
    details: ["photo"],
    tryon: inputs,
    send: sendParents,
  };
  assert.deepEqual(Object.fromEntries(road.cards.map((card) => [card.id, card.parentIds])), expectedParents);
  assert.deepEqual(Object.fromEntries(road.cards.map((card) => [card.id, resolveParentIds(road, card)])), expectedParents);
  assert.deepEqual(mainCard(road, "tryon").data.inputIds, inputs);
});

test("visual review follows a saved look without promoting a draft or a different look", () => {
  let road = start();
  assert.equal(sameLook(road.reviewed, choices(road)), false);
  road = fresh({ ...road, reviewed: choices(road) }, "tryon");
  road = structuredClone(road);
  assert.ok(sameLook(road.reviewed, choices(road)));
  road = editCard(road, "fabric", { ...choices(road).fabric, mode: "single", view: "side" });
  assert.ok(sameLook(road.reviewed, choices(road)));
  road = fresh(road, "details");
  road = editCard(road, "details-1", { ...option(road).data, sized: true, size: "L" });
  assert.ok(sameLook(road.reviewed, choices(road)));
  road = adopt(road, "details-1");
  assert.ok(!sameLook(road.reviewed, choices(road)));
  road = adopt(road, "tryon-1");
  assert.ok(sameLook(road.reviewed, choices(road)));
  assert.equal(look(road).humanApproved, false);
});

test("comparing a material keeps its reference separate from a chosen inventory swatch", () => {
  const seeded = SAMPLE_PRESETS.find(s => s.id === "clo-myz0571").garment;
  let road = fresh(initialRoad(seeded), "fabric");
  const stock = choices(road).fabric.swatch;
  assert.ok(stock?.skuId);
  road = editCard(road, "fabric-1", applyReference(choices(road).fabric, "none", "heavy"));
  assert.equal(choices(road).fabric.swatch, stock);
  const selected = choices(adopt(road, "fabric-1"));
  assert.equal(fabricTier(selected.fabric), "none");
  const spec = compose(seeded, selected).garmentSpec;
  assert.equal(spec.fabricReference, "heavy");
  assert.equal(spec.fabric, null);
  assert.equal(spec.fabricDrapeCompare, null);
  for (const tier of ["none", "slight", "medium", "high"]) {
    assert.equal(fabricTier(applyReference(selected.fabric, tier)), tier);
  }
  for (const [fabric, tier] of [["lace_mesh", "slight"], ["heavy_knit", "medium"], ["jersey", "high"]]) {
    assert.equal(fabricTier(choices(initialRoad({ ...base, fabric })).fabric), tier);
  }
});

test("all seven stages accept unbounded options but expose one selected input or live output", () => {
  let road = start();
  const initial = look(road);
  for (const kind of STEPS) {
    for (let i = 0; i < 3; ++i) road = fresh(road, kind);
    const copy = option(road);
    assert.equal(variantLetter(copy.index), "D");
    assert.deepEqual(look(road), initial);
    assert.equal(removeOption(road, road.main[kind]), road);
    assert.notDeepEqual([copy.x, copy.y], [mainCard(road, kind).x, mainCard(road, kind).y]);
    road = adopt(road, copy.id);
    assert.equal(road.main[kind], copy.id);
    assert.equal(validRoad(road, base.id), true);
  }
  assert.equal(road.cards.length, 28);
  assert.equal(new Set(Object.values(road.main)).size, 7);
  assert.equal(variantLetter(26), "AA");
  assert.equal(validRoad(road, "wrong-sample"), false);
  assert.equal(validRoad({...road, cards: road.cards.filter(c => c.id !== road.main.photo)}, base.id), false);
  assert.equal(validRoad({...road, cards: road.cards.concat(option(road))}, base.id), false);
});

test("clicking, duplicating or editing an alternative cannot change the main garment", () => {
  let road = fresh(start(), "fabric");
  const fabric = option(road);
  road = editCard(road, fabric.id, {...fabric.data, lining:"full_lined", fabric:"poplin"});
  assert.equal(look(road).lining, base.lining);
  road = fresh(road, "details");
  const detail = option(road);
  road = editCard(road, detail.id, {...detail.data, sized:true, fit:"relaxed", size:"L", closure:"open_tie"});
  road = adopt(road, detail.id);
  road = adopt(road, fabric.id);
  assert.equal(look(road).lining, "full_lined");
  assert.equal(look(road).garmentSpec.measurements.pom.chest, 114);
  assert.equal(look(road).closure, "open_tie");
  road = adopt(road, "fabric");
  assert.equal(look(road).lining, base.lining);
  assert.equal(look(road).closure, "open_tie");
  road = removeOption(road, fabric.id);
  assert.equal(editCard(road, fabric.id, fabric.data), road);
});

test("back and detail images stay with their front; changing sample cannot export a stale image", () => {
  let r = fresh(start(), "views");
  const v = option(r);
  const set = {...currentViews(choices(r)), back: "back-B", plates:[{id:"close-B", status:"approved"}]};
  r = editCard(r, v.id, {...v.data, byPhoto:{[base.id]:set}});
  assert.equal(look(r).backImage, base.backImage);
  r = adopt(r, v.id);
  assert.equal(look(r).approvalGallery[0].id, "close-B");
  r = fresh(r, "photo");
  const p = option(r);
  r = adopt(editCard(r, p.id, {...p.data, image:"custom-img", source:"custom-front"}), p.id);
  assert.equal(look(r).technicalSvg, null);
  assert.deepEqual(look(r).pins, []);
  assert.equal(look(r).subtitle, "");
  assert.equal(look(r).backImage, null);
  assert.deepEqual(look(r).approvalGallery, []);
  assert.equal(look(adopt(r, "photo")).backImage, "back-B");
});

test("a snapshot recalls the selected letter even for untouched, identical siblings", () => {
  let road = adopt(fresh(start(), "fabric"), "fabric-1");
  road = fresh(road, "tryon");
  road = adopt(road, "fabric");
  road = adopt(structuredClone(road), "tryon-1");
  assert.equal(road.main.fabric, "fabric-1");
  assert.equal(adopt(road, "tryon").main.fabric, "fabric");
});

test("a comparison copy uses the real canvas position and leaves other cards untouched", () => {
  const road = fresh(start(), "views");
  const source = option(road);
  const next = duplicate(road, { ...source, x: 0, y: 0 });
  assert.deepEqual(next.cards.slice(0, -1), road.cards);
  assert.equal(option(next).x, source.x);
  assert.ok(option(next).y > source.y + 470);
});

test("ignore damaged saved looks and missing inputs during browser restore", () => {
  const road = fresh(start(), "send");
  const damaged = structuredClone(road);
  delete option(damaged).data.saved.details;
  assert.equal(validRoad(damaged, base.id), false);
  const missing = structuredClone(road);
  delete mainCard(missing, "views").data.byPhoto;
  assert.equal(validRoad(missing, base.id), false);
  assert.equal(validRoad(road, base.id), true);
});

test("each volume keeps multiple parts, including independent ratios for the same part", () => {
  let r = start();
  r = editCard(r, "volume", adjustZone(choices(r).volume, "pleated-collar", 2.4));
  r = fresh(r, "volume");
  const b = option(r);
  r = editCard(r, b.id, adjustZone(b.data, "hem-drape", 1.5));
  assert.deepEqual(choices(r).volume.ratios, {"pleated-collar": 2.4});
  const r2 = adopt(r, b.id);
  assert.deepEqual(choices(r2).volume.ratios, {"pleated-collar": 2.4, "hem-drape": 1.5});
  const r3 = editCard(r2, b.id, adjustZone(choices(r2).volume, "pleated-collar", 1.7));
  assert.equal(look(r3).garmentSpec.feel.fullnessRatio, 1.7);
  assert.equal(look(adopt(r3, "volume")).garmentSpec.feel.fullnessRatio, 2.4);
});

for (const kind of ["tryon", "send"]) test(kind + " restores the entire pinned look without erasing newer edits", () => {
  let r = fresh(start(), "fabric");
  const b = option(r);
  r = adopt(editCard(r, b.id, {...b.data, fabric:"satin"}), b.id);
  r = fresh(r, kind);
  const saved = option(r);
  const before = look(r);
  r = adopt(r, "fabric");
  r = removeOption(r, b.id);
  r = editCard(r, "views", {...choices(r).views, note:"changed"});
  r = editCard(r, "details", {...choices(r).details, closure:"invisible_zip"});
  const after = look(r);
  assert.notDeepEqual(before, after);
  r = structuredClone(r);
  assert.deepEqual(compose(base, forCard(choices(r), option(r).data)), before);
  r = adopt(r, saved.id);
  assert.deepEqual(look(r), before);
  assert.equal(validRoad(r, base.id), true);
  const len = r.cards.length;
  r = adopt(r, kind);
  assert.deepEqual(look(r), after);
  assert.equal(choices(r).views.note, "changed");
  assert.equal(r.cards.length, len);
  assert.equal(validRoad(r, base.id), true);
});
