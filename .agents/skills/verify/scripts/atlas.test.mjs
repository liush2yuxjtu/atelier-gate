import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { isCountReference, patternReference, patternReferences } from "../../../../shared/pattern-reference.mjs";
import { hasLockedV2Measurements } from "../../../../shared/garment-spec.mjs";
import { buildWorkerBriefMarkdown, buildOfflineGalleryHtml } from "../../../../server/handoff.mjs";
import { CONFIRMED_GARMENT } from "./fixtures.mjs";

const ref = { id: "C10", label: "Stand <collar>", kind: "collar", status: "FAIL", fitVerified: false,
  values: { neck: 39, edge: 40, bodyNeck: 37, upper: 36 }, measurements: {} };

test("atlas records stay separate from local receipts and locked measurements", () => {
  assert.deepEqual(patternReference(ref), ref);
  for (const kind of ["family","tag","operation","category","fs-piece"]) {
    assert.equal(patternReference({ ...ref, kind, values: {} }).status, "UNVERIFIED");
  }
  assert.equal(patternReference({ ...ref, values: {}, status: "PASS" }).status, "UNVERIFIED");
  assert.equal(patternReference({ ...ref, fitVerified: true }), null);
  assert.equal(patternReference({ ...ref, values: { edge: -1 } }), null);
  const spec = { patternReferences: [ref, null, { ...ref, kind: "invalid" }] };
  assert.deepEqual(patternReferences(spec), [ref]);
  assert.equal(hasLockedV2Measurements(spec), false);
  const input = { garment: { ...CONFIRMED_GARMENT, garmentSpec:spec }, packId:"demo", imageEntries:[],
    locale:"en", createdAt:"2026-12-30T00:00:00Z" };
  const workerBriefMd = buildWorkerBriefMarkdown(input);
  const gallery = buildOfflineGalleryHtml({ ...input, workerBriefMd });
  for(const text of [workerBriefMd, gallery]) {
    assert.match(text,/Stand &lt;collar&gt;.*C10.*out of range.*neck=39/);
    assert.doesNotMatch(text,/<collar>/);
    assert.match(text,/Fit unverified/);
  }
});

test("offline atlas has qualified pieces, live engines and no remote script", async () => {
  const page = await readFile(new URL("../../../../public/data/check-garment.html", import.meta.url),"utf8");
  for(const s of ["fs:simon/simon.collarStand",'"axis":"V5"',"exp_slv_N02","window.__PATTERN_INDEX__","FreeSewingAtlas","PatternCAD","check-garment.reference.v1"])assert(page.includes(s));
  const raw = page.split("window.__PATTERN_INDEX__=")[1].split(";\n")[0];
  const { rows, axes } = JSON.parse(raw);
  assert.equal(Object.values(axes).reduce((sum, n) => sum + n, 0), 278);
  for (const row of rows) {
    assert.equal(isCountReference(row.id), row.rule === "count", row.id);
    const entry = patternReference({ ...row, values:{}, measurements:{}, fitVerified:false, status:"UNVERIFIED" });
    assert.equal(entry?.id, row.id);
  }
  assert.doesNotMatch(page, /<script[^>]*\bsrc=/i);
});


test("partial specifications retain their dimension in both handoff formats", () => {
  const spec = { patternReferences: [
    { ...ref, id:"P03-02", kind:"part", values:{ target:3.4 }, status:"UNVERIFIED" },
    { ...ref, id:"K08-06", kind:"craft", values:{ target:4, actual:5 } },
    { ...ref, id:"fs:simon", kind:"design", values:{}, measurements:{ neck:410, shoulderSlope:17 } },
  ] };
  const input = { garment: { ...CONFIRMED_GARMENT, garmentSpec:spec }, packId:"demo", imageEntries:[],
    locale:"en", createdAt:"2026-12-30T00:00:00Z" };
  const workerBriefMd = buildWorkerBriefMarkdown(input);
  for (const text of [workerBriefMd,buildOfflineGalleryHtml({ ...input, workerBriefMd })]){
    assert.match(text,/target=3.4 cm/);
    assert.match(text,/actual=5 pcs/);
    assert.match(text,/neck=410 mm shoulderSlope=17°/);
  }
});
