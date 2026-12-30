import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { after, test } from "node:test";
import { call, clearLiveConfig, CONFIRMED_GARMENT, PIXEL_PNG } from "./fixtures.mjs";

const TRYON_JOBS_ROOT = "/tmp/atelier-tryon-jobs";
const PNG_MAGIC = Buffer.from("89504e470d0a1a0a", "hex");
const createdJobIds = new Set();
const realFetch = globalThis.fetch;

clearLiveConfig();

const { default: tryonJobsHandler, artifactHandler } = await import("../../../../api/tryon-jobs.mjs");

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
      upstreamNotes: "Preserve boat neckline and concealed center-back zip.",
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
  const postRes = await realFetch(`${origin}/api/tryon-jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      garment: RICH_GARMENT,
      sloperId: "sasha",
      fabricPresetId: "02_satin_charmeuse",
      grainDeg: 0,
      stretchTier: "none",
      engineTier: "fast_3d_only",
    }),
  });
  assert.equal(postRes.status, 202);
  const started = await postRes.json();
  assert.equal(started.ok, true);
  const { jobId } = started.job;
  createdJobIds.add(jobId);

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
