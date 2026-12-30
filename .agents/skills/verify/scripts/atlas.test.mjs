import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { patternReference, patternReferences } from "../../../../shared/pattern-reference.mjs";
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
  assert.doesNotMatch(page, /<script[^>]*\bsrc=/i);
});
