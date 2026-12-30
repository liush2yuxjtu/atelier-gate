import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { after, test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { call, clearLiveConfig, CONFIRMED_GARMENT, PIXEL_PNG, PNG_URL } from "./fixtures.mjs";

const TRYON_JOBS_ROOT = "/tmp/atelier-tryon-jobs";
const PNG_MAGIC = Buffer.from("89504e470d0a1a0a", "hex");
const createdJobIds = new Set();
const realFetch = globalThis.fetch;

clearLiveConfig();

const { default: tryonJobsHandler, artifactHandler, buildTryOnControlDirectives } = await import("../../../../api/tryon-jobs.mjs");
const { default: approvalImageHandler, buildViewControlDirectives } = await import("../../../../api/generate-approval-image.mjs");
const { TMP_GENERATED_DIR, TMP_HANDOFFS_DIR } = await import("../../../../server/core.mjs");

after(async () => {
  await Promise.all(
    Array.from(createdJobIds).map((id) =>
      rm(join(TRYON_JOBS_ROOT, id), { recursive: true, force: true }).catch(() => {}),
    ),
  );
});

const RICH_GARMENT = {
  ...CONFIRMED_GARMENT,
  id: "sasha-satin-dress",
  title: "Bias Satin Skater Dress",
  scopeTarget: "dress_only",
  fabric: "satin",
  lining: "full_lined",
  silhouette: "draped",
  garmentLength: "midi",
  neckline: "boat",
  edgeFinish: "clean_faced",
  sleeveStyle: "short_cap",
  sleeveCut: "bell_flare",
  cuffFinish: "straight_hem",
  closure: "invisible_zip",
  closureLocation: "center_back",
  hardwareFinish: "dyed_to_match",
  hemFinish: "blind_rolled",
  sizeBase: "M",
  garmentSpec: {
    schemaVersion: 2,
    fabric: {
      skuId: "FAB-SATIN-02",
      availability: "in_stock",
      name: { "zh-CN": "真丝素绉缎", en: "Charmeuse Satin" },
      elasticityTier: "none",
      prototypeRoute: "woven_positive_ease",
      physics: { warpStretchPct: 1, weftStretchPct: 2, gsm: 115, bending: null },
      company: {
        spu: "SPU-02",
        colorCard: "Ivory",
        composition: "100% Silk",
        gsm: 115,
        elasticityTier: "none",
        k: 1,
        drapeHint: "fluid",
        physicsPresetId: "02_satin_charmeuse",
        risk: [],
      },
    },
    feel: {
      volumeTier: "full_flare",
      cuffElasticTier: "loose",
      interlining: { collar: true, cuff: false, placket: false, hem: false },
      flareExpansionCm: 28,
      fullnessRatio: 2.2,
      cuffContractionRatio: 1.0,
    },
    parametricDials: [
      {
        styleId: "flare-hem",
        group: "skirt",
        label: "Hem Sweep",
        measureKey: "hemSweep",
        valueCm: 148,
        baselineCm: 120,
        minCm: 90,
        maxCm: 220,
        status: "confirmed",
        updatedAt: "2026-12-30T08:00:00.000Z",
      },
    ],
    localCrafts: [
      {
        id: "craft-cb-zip",
        familyId: "closures_edges_linings",
        tier: "tier_c_spec",
        label: "Center-Back Concealed Zipper",
        status: "confirmed",
        notes: "45cm dyed-to-match",
        selectedAt: "2026-12-30T08:00:00.000Z",
      },
    ],
    measurements: {
      baseSize: "M",
      source: "standard",
      locked: true,
      pom: { chest: 93, waist: 75, hip: 99, length: 108 },
    },
  },
};

function graphSnapshot(sinkId) {
  return {
    sinkIds: [sinkId],
    nodes: [
      { id: "photo", kind: "photo", hasInputImage: true, fingerprint: "front" },
      { id: "fabric", kind: "fabric", isMain: true, fingerprint: "satin" },
      { id: "alt-fabric", kind: "fabric", fingerprint: "twill" },
      { id: "dangling", kind: "fabric", fingerprint: "draft fabric" },
      { id: "orphan", kind: "volume", fingerprint: "draft volume" },
      { id: sinkId, kind: sinkId },
    ],
    edges: [
      { from: "photo", to: "fabric" },
      { from: "photo", to: "alt-fabric" },
      { from: "fabric", to: sinkId },
      { from: "alt-fabric", to: sinkId },
      { from: "photo", to: "dangling" },
      { from: "orphan", to: sinkId },
    ],
    liveNodeIds: ["dangling", "orphan"],
    liveGraphHash: "client-summary",
  };
}

function readZipJson(zip, filename) {
  let offset = 0;
  while (offset + 30 <= zip.length && zip.readUInt32LE(offset) === 0x04034b50) {
    const nameStart = offset + 30;
    const nameEnd = nameStart + zip.readUInt16LE(offset + 26);
    const dataStart = nameEnd + zip.readUInt16LE(offset + 28);
    const dataEnd = dataStart + zip.readUInt32LE(offset + 18);
    if (zip.toString("utf8", nameStart, nameEnd) === filename) {
      assert.equal(zip.readUInt16LE(offset + 8), 8);
      return JSON.parse(inflateRawSync(zip.subarray(dataStart, dataEnd)).toString("utf8"));
    }
    offset = dataEnd;
  }
  assert.fail("Missing ZIP entry " + filename);
}

test("buildViewControlDirectives defaults to all five locks and cleans an explicit subset", () => {
  const defaults = buildViewControlDirectives();
  assert.deepEqual(defaults.controlLocks, ["silhouette", "color", "neckline_sleeve", "fabric", "length"]);
  assert.equal(defaults.avoidNote, "");
  for (const constraint of ["silhouette and proportions", "base color and finish", "neckline opening", "fabric drape", "garment hem level"]) {
    assert.ok(defaults.directiveText.includes(constraint), constraint);
  }

  const subset = buildViewControlDirectives({
    controlLocks: ["color", "__proto__", 17, null, "length", "color"],
    avoidNote: "   glare and jewelry. \n",
  });
  assert.deepEqual(subset.controlLocks, ["color", "length"]);
  assert.equal(subset.avoidNote, "glare and jewelry.");
  assert.match(subset.directiveText, /Strictly avoid: glare and jewelry\.$/);
  assert.doesNotMatch(subset.directiveText, /silhouette|neckline|fabric drape/);
  assert.deepEqual(buildViewControlDirectives({ controlLocks: ["constructor"], avoidNote: {} }), {
    controlLocks: [], avoidNote: "", directiveText: "",
  });
  const capped = buildViewControlDirectives({ controlLocks: [], avoidNote: `  ${"x".repeat(240)}extra  ` });
  assert.equal(capped.avoidNote, "x".repeat(240));
  assert.equal(capped.directiveText, `Strictly avoid: ${capped.avoidNote}.`);
});

test("buildTryOnControlDirectives applies the selected locks and caps both notes", () => {
  const defaults = buildTryOnControlDirectives();
  assert.deepEqual(defaults.controlLocks, ["silhouette", "fabric_drape", "craft_details", "color", "fit_ease"]);
  for (const constraint of ["silhouette and proportions", "fabric drape", "construction finishes", "base color", "approved fit"]) {
    assert.ok(defaults.directiveText.includes(constraint), constraint);
  }

  const subset = buildTryOnControlDirectives({
    controlLocks: ["fit_ease", "fabric", null, "constructor", "craft_details", "fit_ease"],
    controlNote: "  Show the side seam.  ",
    avoidNote: "\n props and jewelry \t",
  });
  assert.deepEqual(subset.controlLocks, ["fit_ease", "craft_details"]);
  assert.equal(subset.controlNote, "Show the side seam.");
  assert.equal(subset.avoidNote, "props and jewelry");
  assert.match(subset.directiveText, /Director note: Show the side seam\. Strictly avoid: props and jewelry\.$/);
  assert.match(subset.directiveText, /approved fit/);
  assert.match(subset.directiveText, /construction finishes/);
  assert.doesNotMatch(subset.directiveText, /silhouette|fabric drape|base color/);
  assert.deepEqual(buildTryOnControlDirectives({ controlLocks: ["unknown"], controlNote: 123, avoidNote: [] }), {
    controlLocks: [], controlNote: "", avoidNote: "", directiveText: "",
  });
  const capped = buildTryOnControlDirectives({
    controlLocks: [], controlNote: `  ${"a".repeat(320)}extra`, avoidNote: ` ${"b".repeat(240)}extra`,
  });
  assert.equal(capped.controlNote, "a".repeat(320));
  assert.equal(capped.avoidNote, "b".repeat(240));
});

test("approval generation applies reference anchors, candidate counts, and controls to the renderer", async (t) => {
  const generatedFiles = [];
  t.after(async () => {
    clearLiveConfig();
    await Promise.all(generatedFiles.map((path) => rm(path, { force: true })));
  });
  process.env.PI_CODEX_OAUTH_JSON = JSON.stringify({
    access: "fixture-approval-access",
    expires: 4_000_000_000_000,
    accountId: "fixture-account",
  });
  const [front, back] = await Promise.all(["front", "back"].map(async (view) => {
    const bytes = await readFile(`public/samples/01/${view}.jpg`);
    return `data:image/jpeg;base64,${bytes.toString("base64")}`;
  }));
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(new URL(url).pathname, "/backend-api/codex/responses");
    const [prompt, ...images] = JSON.parse(request.body).input[0].content;
    requests.push({ prompt: prompt.text, references: images.map((image) => image.image_url) });
    return new Response(
      `data: ${JSON.stringify({
        type: "response.output_item.done",
        item: { type: "image_generation_call", result: PIXEL_PNG, output_format: "png" },
      })}\n\n`,
    );
  });

  const generate = async (options) => {
    const res = await call(approvalImageHandler, { body: { garment: CONFIRMED_GARMENT, locale: "en", ...options } });
    assert.equal(res.code, 200, JSON.stringify(res.body));
    for (const candidate of res.body.candidates) {
      generatedFiles.push(join(TMP_GENERATED_DIR, `${candidate.id}.png`));
      assert.deepEqual(candidate.appliedControls, res.body.appliedControls);
    }
    return res.body;
  };

  const four = await generate({
    presetId: "back_closure_macro", refAnchor: "front_back", candidateCount: "4",
    controlLocks: ["color", "bogus"], avoidNote: "  high contrast  ", revisionNote: "Show the zipper tape",
  });
  assert.deepEqual(four.appliedControls, {
    controlLocks: ["color"], avoidNote: "high contrast", refAnchor: "front_back", candidateCount: 4,
  });
  assert.deepEqual(four.candidates.map(({ variantLabel }) => variantLabel), ["A", "B", "C", "D"]);
  const fourRequests = requests.splice(0);
  assert.equal(new Set(fourRequests.map(({ prompt }) => prompt)).size, 4);
  for (const { prompt, references } of fourRequests) {
    assert.deepEqual(references, [front, back]);
    assert.match(prompt, /Show the zipper tape/);
    assert.match(prompt, /Preserve the exact base color and finish/);
    assert.match(prompt, /Strictly avoid: high contrast\./);
    assert.doesNotMatch(prompt, /Preserve the exact garment hem level/);
  }

  const two = await generate({ refAnchor: "front", candidateCount: 2, controlLocks: [] });
  assert.equal(two.candidates.length, 2);
  assert.equal(two.appliedControls.refAnchor, "front");
  assert.deepEqual(requests.splice(0).map(({ references }) => references), [[front], [front]]);

  const backOnly = await generate({ presetId: "back_closure_macro", refAnchor: "front", candidateCount: 3 });
  assert.equal(backOnly.candidates.length, 1);
  assert.equal(backOnly.appliedControls.candidateCount, 1);
  assert.deepEqual(requests.pop().references, [back]);

  const frontOnly = await generate({ refAnchor: "front_back", garment: { ...CONFIRMED_GARMENT, backImage: null } });
  assert.equal(frontOnly.appliedControls.refAnchor, "front");
  assert.deepEqual(requests.pop().references, [front]);

  const defaults = await generate({});
  assert.equal(defaults.candidates.length, 1);
  assert.equal(defaults.appliedControls.controlLocks.length, 5);
  assert.equal(defaults.appliedControls.refAnchor, "front_back");
  assert.deepEqual(requests.pop().references, [front, back]);
});

async function pollUntilTerminal(jobId, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  let lastJob = null;
  while (Date.now() < deadline) {
    const res = await call(tryonJobsHandler, {
      method: "GET",
      url: `/api/tryon-jobs?id=${encodeURIComponent(jobId)}`,
      query: { id: jobId },
    });
    assert.equal(res.code, 200, JSON.stringify(res.body));
    assert.equal(res.body.ok, true);
    lastJob = res.body.job;
    if (["ready", "failed", "cancelled"].includes(lastJob.stage)) {
      return lastJob;
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for job ${jobId}; last stage=${lastJob?.stage}`);
}

let completedJobId = null;

test("POST /api/tryon-jobs returns 202 immediately and completes fast_3d_only with real check-garment sloper-3d outputs", async () => {
  const started = await call(tryonJobsHandler, {
    method: "POST",
    url: "/api/tryon-jobs",
    body: {
      garment: RICH_GARMENT,
      sloperId: "sasha",
      fabricPresetId: "02_satin_charmeuse",
      grainDeg: 0,
      stretchTier: "none",
      inputCardIds: ["photo", "views", "fabric", "volume", "details"],
      inputHash: "hash-sasha-satin-01",
      engineTier: "fast_3d_only",
      locale: "en",
      upstreamNotes: "Verify full flared satin hem sweep.",
    },
  });

  assert.equal(started.code, 202, JSON.stringify(started.body));
  assert.equal(started.body.ok, true);
  const initialJob = started.body.job;
  assert.match(initialJob.jobId, /^[a-zA-Z0-9_-]{4,64}$/);
  assert.ok(["queued", "assembling_inputs"].includes(initialJob.stage), `Unexpected initial stage: ${initialJob.stage}`);
  assert.equal(initialJob.progressPct, 5);
  assert.equal(initialJob.engineTier, "fast_3d_only");
  assert.equal(initialJob.sloperId, "sasha");
  assert.equal(initialJob.fabricPresetId, "02_satin_charmeuse");
  assert.equal(initialJob.inputHash, "hash-sasha-satin-01");
  assert.deepEqual(initialJob.inputCardIds, ["photo", "views", "fabric", "volume", "details"]);
  assert.deepEqual(initialJob.appliedControls, {
    controlLocks: ["silhouette", "fabric_drape", "craft_details", "color", "fit_ease"],
    controlNote: "Verify full flared satin hem sweep.",
    avoidNote: "",
  });

  createdJobIds.add(initialJob.jobId);
  completedJobId = initialJob.jobId;

  const done = await pollUntilTerminal(initialJob.jobId);
  assert.equal(done.stage, "ready", JSON.stringify(done));
  assert.equal(done.progressPct, 100);
  assert.equal(typeof done.elapsedMs, "number");
  assert.ok(done.elapsedMs >= 0);
  assert.equal(done.sloperPngUrl, `/api/tryon-artifact?id=${initialJob.jobId}&file=sloper.png`);
  assert.equal(done.sloperGlbUrl, `/api/tryon-artifact?id=${initialJob.jobId}&file=sloper.glb`);
  assert.equal(done.tryonPhotoUrl, undefined);

  assert.ok(done.metrics, "Expected real numeric metrics from check-garment sloper-3d");
  assert.ok(typeof done.metrics.hemWidthCm === "number" && done.metrics.hemWidthCm > 10, `hemWidthCm=${done.metrics.hemWidthCm}`);
  assert.ok(typeof done.metrics.verticalDropCm === "number" && done.metrics.verticalDropCm > 10, `verticalDropCm=${done.metrics.verticalDropCm}`);
  assert.ok(typeof done.metrics.drapeRatio === "number" && done.metrics.drapeRatio > 0, `drapeRatio=${done.metrics.drapeRatio}`);
  assert.ok(typeof done.metrics.foldCount === "number" && done.metrics.foldCount > 0, `foldCount=${done.metrics.foldCount}`);
  assert.ok(typeof done.metrics.clearanceCm === "number" && done.metrics.clearanceCm > 0, `clearanceCm=${done.metrics.clearanceCm}`);
  assert.equal(done.metrics.intersections, 0);

  const jobDir = join(TRYON_JOBS_ROOT, initialJob.jobId);
  const [pngBytes, glbBytes, metricsRaw, jobRaw] = await Promise.all([
    readFile(join(jobDir, "sloper.png")),
    readFile(join(jobDir, "sloper.glb")),
    readFile(join(jobDir, "metrics.json"), "utf8"),
    readFile(join(jobDir, "job.json"), "utf8"),
  ]);
  assert.ok(pngBytes.length > 10_000, `Expected sloper.png > 10KB, got ${pngBytes.length} bytes`);
  assert.ok(pngBytes.subarray(0, 8).equals(PNG_MAGIC), "sloper.png must have valid PNG magic bytes");
  assert.equal(glbBytes.subarray(0, 4).toString("ascii"), "glTF", "sloper.glb must have glTF magic bytes");
  assert.equal(JSON.parse(metricsRaw).metrics.intersections, 0);
  assert.equal(JSON.parse(jobRaw).stage, "ready");
});

test("artifactHandler serves sloper.png, sloper.glb, and metrics.json with 200 and blocks traversal with 400", async () => {
  assert.ok(completedJobId, "Requires completed job from previous test");

  const pngRes = await call(artifactHandler, {
    method: "GET",
    url: `/api/tryon-artifact?id=${completedJobId}&file=sloper.png`,
    query: { id: completedJobId, file: "sloper.png" },
  });
  assert.equal(pngRes.code, 200);
  assert.equal(pngRes.headers["content-type"], "image/png");
  assert.ok(Buffer.isBuffer(pngRes.body) && pngRes.body.length > 10_000);
  assert.ok(pngRes.body.subarray(0, 8).equals(PNG_MAGIC));

  const glbRes = await call(artifactHandler, {
    method: "GET",
    url: `/api/tryon-artifact?id=${completedJobId}&file=sloper.glb`,
    query: { id: completedJobId, file: "sloper.glb" },
  });
  assert.equal(glbRes.code, 200);
  assert.equal(glbRes.headers["content-type"], "model/gltf-binary");
  assert.ok(Buffer.isBuffer(glbRes.body) && glbRes.body.subarray(0, 4).toString("ascii") === "glTF");

  const metricsRes = await call(artifactHandler, {
    method: "GET",
    url: `/api/tryon-artifact?id=${completedJobId}&file=metrics.json`,
    query: { id: completedJobId, file: "metrics.json" },
  });
  assert.equal(metricsRes.code, 200);
  assert.equal(metricsRes.headers["content-type"], "application/json");
  const parsedMetrics = JSON.parse(metricsRes.body.toString("utf8"));
  assert.ok(parsedMetrics.metrics.hemWidthCm > 10);

  for (const badQuery of [
    { id: "../etc", file: "sloper.png" },
    { id: "../../tmp", file: "sloper.png" },
    { id: completedJobId, file: "../job.json" },
    { id: completedJobId, file: "../../etc/passwd" },
    { id: completedJobId, file: "job.json" },
    { id: completedJobId, file: "sloper.png\0" },
    { id: "bad", file: "sloper.png" },
  ]) {
    const blocked = await call(artifactHandler, {
      method: "GET",
      query: badQuery,
    });
    assert.equal(blocked.code, 400, `Expected 400 for ${JSON.stringify(badQuery)}, got ${blocked.code}`);
  }

  const missingArtifact = await call(artifactHandler, {
    method: "GET",
    query: { id: completedJobId, file: "tryon-front.jpg" },
  });
  assert.equal(missingArtifact.code, 404);

  const missingJob = await call(tryonJobsHandler, {
    method: "GET",
    query: { id: "nonexistent_job_404" },
  });
  assert.equal(missingJob.code, 404);
});

test("cancellation aborts running job and persists cancelled stage cleanly", async () => {
  const started = await call(tryonJobsHandler, {
    method: "POST",
    url: "/api/tryon-jobs",
    body: {
      garment: RICH_GARMENT,
      sloperId: "sasha",
      fabricPresetId: "02_satin_charmeuse",
      grainDeg: 45,
      stretchTier: "slight",
      engineTier: "fast_3d_only",
    },
  });
  assert.equal(started.code, 202);
  const { jobId } = started.body.job;
  createdJobIds.add(jobId);

  // Brief wait so background worker enters Stage 1/2 before cancel kills child cleanly
  await new Promise((r) => setTimeout(r, 40));

  const cancelled = await call(tryonJobsHandler, {
    method: "POST",
    url: "/api/tryon-jobs",
    body: { action: "cancel", jobId },
  });
  assert.equal(cancelled.code, 200, JSON.stringify(cancelled.body));
  assert.equal(cancelled.body.ok, true);
  assert.equal(cancelled.body.job.stage, "cancelled");

  // Confirm background worker does not overwrite cancelled stage after settling
  await new Promise((r) => setTimeout(r, 300));
  const afterPoll = await call(tryonJobsHandler, {
    method: "GET",
    query: { id: jobId },
  });
  assert.equal(afterPoll.code, 200);
  assert.equal(afterPoll.body.job.stage, "cancelled");

  const persisted = JSON.parse(await readFile(join(TRYON_JOBS_ROOT, jobId, "job.json"), "utf8"));
  assert.equal(persisted.stage, "cancelled");
});

test("fast_3d_plus_photo falls back cleanly without OAuth and saves generated photo when OAuth succeeds", async (t) => {
  // Part A: isolated mode -> no OAuth, job still completes ready with real 3D sloper + photoNote
  t.after(() => clearLiveConfig());
  process.env.ATELIER_GATE_ISOLATED = "1";

  const isolatedStart = await call(tryonJobsHandler, {
    method: "POST",
    body: {
      garment: RICH_GARMENT,
      sloperId: "sophie",
      fabricPresetId: "02_satin_charmeuse",
      grainDeg: 45,
      stretchTier: "none",
      engineTier: "fast_3d_plus_photo",
      locale: "en",
    },
  });
  assert.equal(isolatedStart.code, 202);
  createdJobIds.add(isolatedStart.body.job.jobId);

  const isolatedDone = await pollUntilTerminal(isolatedStart.body.job.jobId);
  assert.equal(isolatedDone.stage, "ready", JSON.stringify(isolatedDone));
  assert.equal(isolatedDone.tryonPhotoUrl, undefined);
  assert.ok(isolatedDone.photoNote && isolatedDone.photoNote.length > 0, "Expected photoNote explaining fallback");
  assert.ok(isolatedDone.sloperPngUrl && isolatedDone.sloperGlbUrl);
  assert.ok(isolatedDone.metrics && isolatedDone.metrics.hemWidthCm > 10 && isolatedDone.metrics.intersections === 0);

  // Part B: valid OAuth + mocked Codex image generation -> saves tryon-front.png and serves it via artifactHandler
  delete process.env.ATELIER_GATE_ISOLATED;
  process.env.PI_CODEX_OAUTH_JSON = JSON.stringify({
    access: "fixture-tryon-access",
    expires: 4_000_000_000_000,
    accountId: "fixture-account",
  });
  let capturedPrompt = "";
  let attachedImageCount = 0;
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(new URL(url).pathname, "/backend-api/codex/responses");
    const parsed = JSON.parse(request.body);
    const items = parsed.input[0].content;
    capturedPrompt = items.find((i) => i.type === "input_text")?.text || "";
    attachedImageCount = items.filter((i) => i.type === "input_image").length;
    return new Response(
      `data: ${JSON.stringify({
        type: "response.output_item.done",
        item: { type: "image_generation_call", result: PIXEL_PNG, output_format: "png" },
      })}\n\n`,
    );
  });

  const photoStart = await call(tryonJobsHandler, {
    method: "POST",
    body: {
      garment: RICH_GARMENT,
      sloperId: "sasha",
      fabricPresetId: "02_satin_charmeuse",
      grainDeg: 0,
      stretchTier: "none",
      engineTier: "fast_3d_plus_photo",
      locale: "en",
      controlLocks: ["silhouette", "craft_details", "fit_ease"],
      controlNote: "  Preserve boat neckline and concealed center-back zip. ",
      avoidNote: "  metallic hardware and wind  ",
    },
  });
  assert.equal(photoStart.code, 202);
  const photoJobId = photoStart.body.job.jobId;
  createdJobIds.add(photoJobId);

  const photoDone = await pollUntilTerminal(photoJobId);
  assert.equal(photoDone.stage, "ready", JSON.stringify(photoDone));
  assert.equal(photoDone.tryonPhotoUrl, `/api/tryon-artifact?id=${photoJobId}&file=tryon-front.png`);
  assert.ok(attachedImageCount >= 1, "Expected upstream reference image(s) attached to Codex request");
  assert.match(capturedPrompt, /02_satin_charmeuse/);
  assert.match(capturedPrompt, /Hem Sweep=148cm/);
  assert.match(capturedPrompt, /Center-Back Concealed Zipper/);
  assert.match(capturedPrompt, /full_lined/);
  assert.match(capturedPrompt, /Preserve the exact garment silhouette and proportions/);
  assert.match(capturedPrompt, /Preserve the exact neckline, sleeves, seams, closures, and construction finishes/);
  assert.match(capturedPrompt, /Preserve the approved fit/);
  assert.match(capturedPrompt, /Director note: Preserve boat neckline and concealed center-back zip\./);
  assert.match(capturedPrompt, /Strictly avoid: metallic hardware and wind\./);
  assert.doesNotMatch(capturedPrompt, /Preserve the exact fabric drape|Preserve the exact base color/);

  const servedPhoto = await call(artifactHandler, {
    method: "GET",
    query: { id: photoJobId, file: "tryon-front.png" },
  });
  assert.equal(servedPhoto.code, 200);
  assert.equal(servedPhoto.headers["content-type"], "image/png");
  assert.ok(Buffer.isBuffer(servedPhoto.body) && servedPhoto.body.subarray(0, 8).equals(PNG_MAGIC));
});

test("server/local-studio.mjs routes /api/tryon-jobs and /api/tryon-artifact over loopback HTTP", async (t) => {
  const child = spawn(process.execPath, ["server/local-studio.mjs", "--host", "127.0.0.1", "--port", "0", "--isolated"], {
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  t.after(() => {
    if (!child.killed) child.kill("SIGTERM");
  });

  const port = await new Promise((resolvePort, rejectPort) => {
    const timer = setTimeout(() => rejectPort(new Error("local-studio did not report port in time")), 10_000);
    child.once("message", (msg) => {
      if (typeof msg?.port === "number") {
        clearTimeout(timer);
        resolvePort(msg.port);
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      rejectPort(new Error(`local-studio exited prematurely with code ${code}`));
    });
  });

  const origin = `http://127.0.0.1:${port}`;
  const postJson = (path, body) => realFetch(origin + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Atelier-Dev": "1" },
    body: JSON.stringify(body),
  });
  const postRes = await postJson("/api/tryon-jobs", {
    garment: RICH_GARMENT,
    sloperId: "sasha",
    fabricPresetId: "02_satin_charmeuse",
    grainDeg: 0,
    stretchTier: "none",
    engineTier: "fast_3d_only",
    inputCardIds: ["photo", "views", ""],
    controlLocks: ["fabric_drape", "fabric", "fit_ease"],
    controlNote: "  Show the hem at rest.  ",
    avoidNote: "  shadows  ",
  });
  assert.equal(postRes.status, 202);
  const started = await postRes.json();
  assert.equal(started.ok, true);
  const { jobId } = started.job;
  createdJobIds.add(jobId);
  const controls = {
    controlLocks: ["fabric_drape", "fit_ease"], controlNote: "Show the hem at rest.", avoidNote: "shadows",
  };
  const manifest = {
    sloperId: "sasha", fabricPresetId: "02_satin_charmeuse", erpStretchTier: "4", grainDeg: 0,
    inputCardCount: 2, lockedConstraintsCount: 2, hasFront: true, hasBack: true,
  };
  assert.deepEqual(started.job.appliedControls, controls);
  assert.deepEqual(started.job.controlManifest, manifest);
  assert.ok(!Object.hasOwn(started.job, "graphLineage"));

  let readyJob = null;
  for (let i = 0; i < 100; i++) {
    const pollRes = await realFetch(`${origin}/api/tryon-jobs?id=${encodeURIComponent(jobId)}`);
    assert.equal(pollRes.status, 200);
    const payload = await pollRes.json();
    if (payload.job.stage === "ready") {
      readyJob = payload.job;
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(readyJob, "Expected loopback Try-On job to reach ready");
  assert.equal(readyJob.metrics.intersections, 0);
  assert.deepEqual(readyJob.appliedControls, controls);
  assert.deepEqual(readyJob.controlManifest, manifest);

  const pngRes = await realFetch(`${origin}${readyJob.sloperPngUrl}`);
  assert.equal(pngRes.status, 200);
  assert.equal(pngRes.headers.get("content-type"), "image/png");
  const pngBuf = Buffer.from(await pngRes.arrayBuffer());
  assert.ok(pngBuf.length > 10_000);
  assert.ok(pngBuf.subarray(0, 8).equals(PNG_MAGIC));

  const traversalRes = await realFetch(
    `${origin}/api/tryon-artifact?id=${encodeURIComponent(jobId)}&file=${encodeURIComponent("../job.json")}`,
  );
  assert.equal(traversalRes.status, 400);

  await t.test("POST /api/tryon-jobs verifies graph lineage and persists only live input IDs", async () => {
    const snapshot = graphSnapshot("tryon");
    const submit = async (graphLineage) => {
      const res = await postJson("/api/tryon-jobs", {
        garment: RICH_GARMENT,
        engineTier: "fast_3d_only",
        graphLineage,
        inputCardIds: [...Array(64).fill("orphan"), "photo", "dangling", "fabric", "alt-fabric", "unknown"],
      });
      assert.equal(res.status, 202);
      const { job } = await res.json();
      createdJobIds.add(job.jobId);
      const cancelled = await realFetch(origin + "/api/tryon-jobs?id=" + job.jobId, { method: "DELETE" });
      assert.equal(cancelled.status, 200);
      await cancelled.json();
      return job;
    };

    const first = await submit(snapshot);
    const { graphLineage, controlManifest } = first;
    assert.deepEqual(first.inputCardIds, ["photo", "fabric", "alt-fabric"]);
    assert.equal(graphLineage.verifiedByServer, true);
    assert.deepEqual(graphLineage.liveNodeIds, ["alt-fabric", "fabric", "photo", "tryon"]);
    assert.deepEqual(graphLineage.excludedNodes, [
      { id: "dangling", reason: "no_image_set_target" },
      { id: "orphan", reason: "no_input_source" },
    ]);
    assert.equal(graphLineage.winningByStep.fabric, "fabric");
    assert.match(graphLineage.liveGraphHash, /^[a-f0-9]{8}$/);
    assert.notEqual(graphLineage.liveGraphHash, snapshot.liveGraphHash);
    assert.equal(controlManifest.inputCardCount, 3);
    assert.equal(controlManifest.liveNodeCount, 4);
    assert.equal(controlManifest.excludedNodeCount, 2);
    assert.equal(controlManifest.conflictCount, 1);
    assert.equal(controlManifest.liveGraphHash, graphLineage.liveGraphHash);

    const queried = await realFetch(origin + "/api/tryon-jobs?id=" + first.jobId);
    assert.equal(queried.status, 200);
    const { job: queriedJob } = await queried.json();
    const persistedJob = JSON.parse(await readFile(join(TRYON_JOBS_ROOT, first.jobId, "job.json"), "utf8"));
    for (const receipt of [queriedJob, persistedJob]) {
      assert.deepEqual(receipt.graphLineage, graphLineage);
      assert.deepEqual(receipt.controlManifest, controlManifest);
      assert.deepEqual(receipt.inputCardIds, first.inputCardIds);
      assert.equal(receipt.inputHash, first.inputHash);
    }

    const changePayload = (ids) => ({
      ...snapshot,
      nodes: snapshot.nodes.map((node) =>
        ids.includes(node.id) ? { ...node, fingerprint: "updated " + node.fingerprint } : node,
      ),
    });
    const excludedEdit = await submit(changePayload(["dangling", "orphan"]));
    assert.equal(excludedEdit.graphLineage.liveGraphHash, graphLineage.liveGraphHash);
    assert.equal(excludedEdit.inputHash, first.inputHash);
    const liveEdit = await submit(changePayload(["fabric"]));
    assert.notEqual(liveEdit.graphLineage.liveGraphHash, graphLineage.liveGraphHash);
    assert.notEqual(liveEdit.inputHash, first.inputHash);
  });

  await t.test("POST /api/tryon-jobs returns 409 for a disconnected Try-On image-set", async () => {
    const graphLineage = {
      ...graphSnapshot("tryon"),
      edges: [{ from: "photo", to: "dangling" }, { from: "orphan", to: "tryon" }],
    };
    for (const [locale, error] of [
      ["en", "Target Try-On image-set has no directed path from a valid input photo."],
      ["zh-CN", "当前试穿图集未连接有效的输入图源头，无法启动试穿。"],
    ]) {
      const res = await postJson("/api/tryon-jobs", { garment: RICH_GARMENT, locale, graphLineage });
      assert.equal(res.status, 409);
      const failure = await res.json();
      assert.equal(failure.ok, false);
      assert.equal(failure.error, error);
      assert.equal(failure.graphLineage.verifiedByServer, true);
      assert.deepEqual(failure.graphLineage.liveNodeIds, []);
    }
  });

  await t.test("POST /api/export-handoff-pack persists verified Send lineage in the exported ZIP", async (t) => {
    const snapshot = graphSnapshot("send");
    const graphLineage = { ...snapshot, edges: [{ from: "photo", to: "send" }] };
    const res = await postJson("/api/export-handoff-pack", { garment: RICH_GARMENT, mode: "draft", graphLineage });
    assert.equal(res.status, 200);
    const pack = await res.json();
    t.after(() => rm(join(TMP_HANDOFFS_DIR, pack.packId), { recursive: true, force: true }));
    assert.equal(pack.graphLineage.verifiedByServer, true);
    assert.deepEqual(pack.graphLineage.liveNodeIds, ["photo", "send"]);
    assert.deepEqual(pack.graphLineage.excludedNodeIds, ["alt-fabric", "dangling", "fabric", "orphan"]);

    const zipRes = await realFetch(origin + pack.zipUrl);
    assert.equal(zipRes.status, 200);
    const zip = Buffer.from(await zipRes.arrayBuffer());
    const manifest = readZipJson(zip, "manifest.json");
    assert.equal(manifest.packId, pack.packId);
    assert.deepEqual(manifest.files, pack.files);
    assert.deepEqual(manifest.graphLineage, pack.graphLineage);
  });

  await t.test("POST /api/export-handoff-pack returns 409 for a disconnected Send image-set", async () => {
    const graphLineage = { ...graphSnapshot("send"), edges: [] };
    for (const [locale, error] of [
      ["en", "Export requires at least one valid input photo wired to the image-set."],
      ["zh-CN", "导出前需要将至少一张有效输入图连接到图集。"],
    ]) {
      const res = await postJson("/api/export-handoff-pack", {
        garment: RICH_GARMENT, mode: "draft", locale, graphLineage,
      });
      assert.equal(res.status, 409);
      const failure = await res.json();
      assert.equal(failure.error, error);
      assert.deepEqual(failure.graphLineage.liveNodeIds, []);
    }
  });
});

test("gracefully falls back without crashing when check-garment is unavailable (serverless)", async (t) => {
  t.after(() => {
    delete process.env.VERCEL;
    clearLiveConfig();
  });
  process.env.VERCEL = "1";

  const started = await call(tryonJobsHandler, {
    method: "POST",
    body: {
      garment: RICH_GARMENT,
      sloperId: "sasha",
      fabricPresetId: "02_satin_charmeuse",
      engineTier: "fast_3d_only",
      locale: "en",
    },
  });
  assert.equal(started.code, 202);
  const { jobId } = started.body.job;
  createdJobIds.add(jobId);

  const done = await pollUntilTerminal(jobId);
  assert.equal(done.stage, "ready", JSON.stringify(done));
  assert.equal(done.progressPct, 100);
  assert.equal(done.sloperPngUrl, undefined);
  assert.equal(done.sloperGlbUrl, undefined);
  assert.match(done.photoNote || "", /unavailable/i);
});

test("fallback inputHash tracks applied controls and the persisted manifest records the legacy front reference", async (t) => {
  const previousVercel = process.env.VERCEL;
  process.env.VERCEL = "1";
  t.after(() => {
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  });
  const body = {
    garment: { ...RICH_GARMENT, frontImage: null, backImage: null },
    referenceImageDataUrl: PNG_URL,
    engineTier: "fast_3d_only",
    grainDeg: 45,
    controlLocks: ["color"],
    controlNote: "Show the seam.",
    avoidNote: "glare",
  };
  const submit = async (overrides) => {
    const res = await call(tryonJobsHandler, { body: { ...body, ...overrides } });
    assert.equal(res.code, 202);
    const { job } = res.body;
    createdJobIds.add(job.jobId);
    const cancelled = await call(tryonJobsHandler, { method: "DELETE", query: { id: job.jobId } });
    assert.equal(cancelled.code, 200);
    return job;
  };

  const baseline = await submit({});
  assert.match(baseline.inputHash, /^[a-f0-9]{16}$/);
  assert.equal(baseline.controlManifest.hasFront, true);
  assert.equal(baseline.controlManifest.hasBack, false);
  assert.equal(baseline.controlManifest.grainDeg, 45);
  const persisted = JSON.parse(await readFile(join(TRYON_JOBS_ROOT, baseline.jobId, "job.json"), "utf8"));
  assert.deepEqual(persisted.appliedControls, baseline.appliedControls);
  assert.deepEqual(persisted.controlManifest, baseline.controlManifest);

  const equivalent = await submit({ controlLocks: ["invalid", {}, "color", "color"], controlNote: "  Show the seam. " });
  assert.deepEqual(equivalent.appliedControls, baseline.appliedControls);
  assert.equal(equivalent.inputHash, baseline.inputHash);
  for (const overrides of [
    { controlLocks: [] }, { controlLocks: ["fit_ease"] }, { controlNote: "Change the angle." }, { avoidNote: "jewelry" },
  ]) {
    assert.notEqual((await submit(overrides)).inputHash, baseline.inputHash, JSON.stringify(overrides));
  }
});
