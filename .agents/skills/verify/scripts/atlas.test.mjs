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
  for (const text of [workerBriefMd, gallery]) {
    assert.doesNotMatch(text, /<collar>/);
    assert.doesNotMatch(text, /Pattern atlas|Fit unverified|纸样图谱/);
    assert.match(text, /Visual Design Gate Image Pack/);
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


test("pattern-expert atlas records stay excluded from designer and sample-maker handoffs", () => {
  const spec = { patternReferences: [
    { ...ref, id:"P03-02", kind:"part", values:{ target:3.4 }, status:"UNVERIFIED" },
    { ...ref, id:"K08-06", kind:"craft", values:{ target:4, actual:5 } },
    { ...ref, id:"fs:simon", kind:"design", values:{}, measurements:{ neck:410, shoulderSlope:17 } },
  ] };
  assert.equal(patternReferences(spec).length, 3);
  const input = { garment: { ...CONFIRMED_GARMENT, garmentSpec:spec }, packId:"demo", imageEntries:[],
    locale:"en", createdAt:"2026-12-30T00:00:00Z" };
  const workerBriefMd = buildWorkerBriefMarkdown(input);
  for (const text of [workerBriefMd, buildOfflineGalleryHtml({ ...input, workerBriefMd })]) {
    assert.doesNotMatch(text, /Pattern atlas|shoulderSlope=17°|target=3\.4 cm/);
    assert.match(text, /Designer &amp; Sample-Maker Handoff|Designer Handoff · Sample Maker Handoff/);
  }
});

test("saved samples and inspection records use the embedded definitions", async () => {
  const { inspections, componentIds } = await import("../../../../shared/atlas-inspections.mjs");
  const page = await readFile(new URL("../../../../public/data/check-garment.html", import.meta.url), "utf8");
  const { rows } = JSON.parse(page.split("window.__PATTERN_INDEX__=")[1].split(";\n")[0]);
  assert.equal(inspections.size, 47);
  assert.equal(componentIds.size, 80);
  assert.deepEqual([...componentIds], rows.filter(r => r.kind === "sample").map(r => r.parent));
  for (const { id, inspection } of rows.filter(r => r.inspection)) {
    assert.deepEqual(inspections.get(id).inspection, inspection);
  }
  const study = { ...ref, kind:"sample", id:"sample:P05-03", values:{}, status:"PASS", measurements:{width:145,height:180} };
  assert.equal(patternReference(study).status, "UNVERIFIED");
  assert.equal(patternReference({ ...study, id:"sample:unknown" }), null);
  assert.equal(patternReference({ ...study, measurements:{width:0} }), null);
  const values = { required:24, checked:24, limit:1.2, testSize:1.2, startTest:true, endTest:true, unresolved:1 };
  const needle = { ...ref, kind:"craft", id:"K11-10", status:"PASS", values };
  assert.equal(patternReference(needle).status, "FAIL");
  assert.equal(patternReference({ ...needle, values:{checked:24} }).status, "UNVERIFIED");
  assert.equal(patternReference({ ...needle, values:{...values,unresolved:0} }).status, "PASS");
  for (const change of [{checked:.5}, {unexpected:0}, {startTest:0}])
    assert.equal(patternReference({ ...needle, values:{...values,...change} }), null);
  const pull = { ...ref, kind:"craft", id:"K11-07", values:{force:46,seconds:10} };
  assert.ok(patternReference(pull));
  const input = { garment:{ ...CONFIRMED_GARMENT,garmentSpec:{patternReferences:[study,needle,pull]} }, packId:"sample",
    imageEntries:[],locale:"en",createdAt:"2026-12-30T00:00:00Z" };
  const workerBriefMd = buildWorkerBriefMarkdown(input);
  for (const text of [workerBriefMd, buildOfflineGalleryHtml({ ...input, workerBriefMd })]) {
    assert.doesNotMatch(text, /width=145 mm height=180 mm|K11-10|Pattern atlas/);
  }
});
