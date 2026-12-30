import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { constants } from "node:fs";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { inflateRawSync } from "node:zlib";
import mcpHttpHandler from "../../../../api/mcp.mjs";
import { buildZipBuffer } from "../../../../server/handoff.mjs";
import { identifyRasterImage } from "../../../../server/images.mjs";
import { validateLocalCheck } from "../../../../shared/garment-spec.mjs";
import { call, CONFIRMED_GARMENT } from "./fixtures.mjs";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const CLI = join(ROOT, "bin", "atelier-gate.mjs");
const TOOL = "atelier_gate_local_3d_check";
const exec = promisify(execFile);
const CHECK = {
  zone: "flare-sleeve",
  ratio: 2.2,
  finishedEdgeCm: 26.5,
  pairedEdgeCm: 26.2,
  status: "confirmed",
  mode: "quick",
  precisionMm: 15,
};
const READY_GARMENT = {
  ...CONFIRMED_GARMENT,
  closure: "invisible_zip",
  sleeveCut: "bell_flare",
  garmentSpec: {
    schemaVersion: 2,
    fabric: {
      skuId: "verification-swatch", availability: "in_stock", elasticityTier: "slight",
      prototypeRoute: "knit_negative_ease",
      physics: { gsm: 170, warpStretchPct: 10, weftStretchPct: 12, bending: null },
    },
    topology: {
      collar: "bound_collar", sleeve: "set_in", dart: "no_dart",
      splicing: "single_fabric", edgeFinish: "single_fold",
    },
    feel: {
      volumeTier: "fitted", fullnessRatio: 1, flareExpansionCm: 0,
      cuffElasticTier: "loose", cuffContractionRatio: 1,
      interlining: { collarFuse: false, placketFuse: false, cuffFuse: false },
    },
    measurements: {
      locked: true, category: "tshirt", baseSize: "M", source: "pattern_master_verified",
      pom: { chest: 97, waist: 75, hip: 94, shoulder: 40, armhole: 45, neckCirc: 41, cuff: 29, length: 62 },
    },
  },
};

let scratch;
let doctor;
let env;

before(async () => {
  scratch = await mkdtemp(join(tmpdir(), "atelier-gate-cli-"));
  env = { ...process.env, ATELIER_GATE_ISOLATED: "1", ATELIER_GATE_DATA_DIR: scratch };
  delete env.VERCEL;
  doctor = await cli(["doctor"]);
});

after(async () => {
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

async function cli(args, exitCode, extraEnv = {}) {
  const result = await exec(process.execPath, [CLI, ...args, "--json"], {
    cwd: scratch, env: { ...env, ...extraEnv }, timeout: 70_000, maxBuffer: 5 * 1024 * 1024,
  }).catch((error) => {
    if (typeof error.code !== "number") throw error;
    return error;
  });
  const code = result.code ?? 0;
  if (exitCode !== undefined) assert.equal(code, exitCode, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  return { code, data: JSON.parse(result.stdout) };
}

function requiresChecker(t) {
  if (doctor.data.checkGarment.error !== "check_garment_unavailable") return true;
  t.skip("check-garment is unavailable on this host.");
  return false;
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

async function assertPngReceipt(result) {
  const png = await readFile(result.receiptPath);
  assert.equal(identifyRasterImage(png)?.mime, "image/png");
  assert.equal(result.receiptBytes, png.length);
  assert.equal(result.receiptSha256, sha256(png));
  return png;
}

async function fixture(name, document = READY_GARMENT) {
  await writeFile(join(scratch, name), JSON.stringify(document));
  return name;
}

function unzipEntries(zip) {
  const files = new Map();
  let offset = 0;
  while (zip.readUInt32LE(offset) === 0x04034b50) {
    const nameLength = zip.readUInt16LE(offset + 26);
    const dataOffset = offset + 30 + nameLength + zip.readUInt16LE(offset + 28);
    const end = dataOffset + zip.readUInt32LE(offset + 18);
    const name = zip.toString("utf8", offset + 30, offset + 30 + nameLength);
    const data = zip.subarray(dataOffset, end);
    files.set(name, zip.readUInt16LE(offset + 8) === 8 ? inflateRawSync(data) : data);
    offset = end;
  }
  assert.equal(zip.readUInt32LE(offset), 0x02014b50, "The ZIP has a central directory.");
  return files;
}

function mcpCall(args, id = 1) {
  return { jsonrpc: "2.0", id, method: "tools/call", params: { name: TOOL, arguments: args } };
}

async function stdio(frames, extraEnv = {}) {
  const child = spawn(process.execPath, [CLI, "mcp", "--isolated"], {
    cwd: scratch, env: { ...env, ...extraEnv }, stdio: ["pipe", "pipe", "pipe"],
  });
  const timeout = setTimeout(() => child.kill(), 35_000);
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.stdin.end(frames.map((frame) => JSON.stringify(frame)).join("\n") + "\n");
  try {
    const [code] = await once(child, "close");
    assert.equal(code, 0, stderr);
    assert.equal(stderr, "");
    return Object.fromEntries(stdout.trim().split("\n").map((line) => {
      const reply = JSON.parse(line);
      return [reply.id, reply];
    }));
  } finally {
    clearTimeout(timeout);
  }
}

for (const [label, changes, ok, reason, delta] of [
  ["accepts a confirmed flare sleeve", {}, true, "ok", 0.3],
  ["preserves a continuous 1.7x ratio", { ratio: 1.7 }, true, "ok", 0.3],
  ["rejects a 26.5 / 27.8 cm seam pairing", { pairedEdgeCm: 27.8 }, false, "seam_length_mismatch", 1.3],
  ["rejects quick-mode elastic confirmation", { zone: "elastic-cuff" }, false, "elastic_requires_5mm", 0.3],
  ["accepts a 5mm elastic confirmation", { zone: "elastic-cuff", mode: "gpu-5mm", precisionMm: 5 }, true, "ok", 0.3],
  ["rejects an unresolved conflict", { status: "conflict" }, false, "unresolved_conflict", 0.3],
]) {
  test(`validateLocalCheck ${label}`, () => {
    assert.deepEqual(validateLocalCheck({ ...CHECK, ...changes }), { ok, reason, seamDeltaCm: delta });
  });
}

test("doctor verifies the executable, seven MCP handlers, and available 5mm backends", async () => {
  await access(CLI, constants.X_OK);
  assert.equal(doctor.data.node, process.version);
  assert.equal(doctor.data.health.ok, true);
  assert.equal(doctor.data.handlers.length, 7);
  assert.ok(doctor.data.handlers.includes(TOOL));
  if (doctor.data.checkGarment.error === "check_garment_unavailable") {
    assert.equal(doctor.code, 3);
    return;
  }
  assert.equal(doctor.code, 0, JSON.stringify(doctor.data.checkGarment));
  assert.ok(doctor.data.checkGarment.available_5mm_backends.length);
  assert.ok(doctor.data.checkGarment.structures.some(({ slug }) => slug === "flare-sleeve"));
});

test("health and presets reuse the local handlers and validate CLI options", async () => {
  const { data: health } = await cli(["health"], 0);
  assert.equal(health.ok, true);
  assert.equal(health.gatewayConfigured, false);
  const { data: presets } = await cli(["presets", "--group", "macro"], 0);
  assert.ok(presets.presets.length > 0);
  assert.ok(presets.presets.every(({ group }) => group === "macro"));
  assert.equal(presets.localCheckZonePresets["elastic-cuff"].requires5mm, true);
  await cli(["presets", "--group", "missing"], 2);
  await cli(["health", "--url", "file:///tmp"], 2);
});

test("inspect evaluates eight gates using local image files and recommends relevant sweeps", async () => {
  const garment = structuredClone(READY_GARMENT);
  delete garment.frontImage;
  delete garment.backImage;
  garment.cuffFinish = "elastic_gather";
  const spec = await fixture("inspect.json", { garment });
  const { data } = await cli([
    "inspect", spec, "--front", join(ROOT, "public/samples/01/front.jpg"),
    "--back", join(ROOT, "public/samples/01/back.jpg"), "--message", "Compare elastic cuff fullness.",
  ], 0);
  assert.equal(data.visionAttachedCount, 2);
  assert.equal(data.model, "atelier-deterministic-fallback");
  assert.equal(Object.keys(data.gates).length, 8);
  assert.ok(Array.isArray(data.blindSpots));
  assert.deepEqual(data.conflicts, []);
  assert.match(data.recommendedSweeps.find(({ zone }) => zone === "elastic-cuff").command, /gpu-5mm/);
  const blocked = await cli(["inspect", spec], 2);
  assert.ok(blocked.data.blockers.some(({ gate }) => gate === "views"));
});

test("real flare-sleeve sweep produces a PNG and its SHA-256", async (t) => {
  if (!requiresChecker(t)) return;
  const { data } = await cli(["sweep", "--zone", "flare-sleeve", "--args", "1.5,2.0,2.5,3.0", "--mode", "quick"], 0);
  t.after(() => rm(dirname(data.receiptPath), { recursive: true, force: true }));
  assert.equal(data.precision_mode, "quick");
  assert.equal(data.candidates.length, 4);
  assert.deepEqual(data.args, [1.5, 2, 2.5, 3]);
  await assertPngReceipt(data);
});

test("real elastic-cuff sweep reports a 5mm simulation and auto-escalates quick mode", async (t) => {
  if (!requiresChecker(t)) return;
  const { data } = await cli(["sweep", "--zone", "elastic-cuff", "--args", "2.0", "--mode", "gpu-5mm", "--out", "elastic.png"], 0);
  assert.equal(data.verdict, "SIMULATED_5MM_OK");
  assert.equal(data.precision_mode, "gpu-5mm");
  assert.ok(data.precisionMm > 0 && data.precisionMm <= 5);
  assert.ok(doctor.data.checkGarment.available_5mm_backends.includes(data.backend));
  await assertPngReceipt(data);

  const quick = await cli(["sweep", "--zone", "elastic-cuff", "--args", "2.0", "--out", "quick-cuff.png"], 2);
  assert.equal(quick.data.verdict, "ESCALATE_5MM_PHYSICS");
  await assertPngReceipt(quick.data);
  const escalated = await cli(["sweep", "--zone", "elastic-cuff", "--args", "2.0", "--auto-escalate", "--out", "auto.png"], 0);
  assert.equal(escalated.data.escalated, true);
  assert.equal(escalated.data.precision_mode, "gpu-5mm");
  await assertPngReceipt(escalated.data);
});

test("lock upserts a continuous ratio and blocks invalid changes without rewriting the file", async () => {
  const input = await fixture("lock.json", { garment: READY_GARMENT, locale: "en" });
  const options = ["lock", input, "--zone", "flare-sleeve", "--ratio", "1.7", "--finished-cm", "26.5"];
  const original = await readFile(join(scratch, input), "utf8");
  const { data } = await cli([...options, "--paired-cm", "26.0", "--out", "locked.json"], 0);
  assert.equal(data.validation.seamDeltaCm, 0.5);
  assert.equal(await readFile(join(scratch, input), "utf8"), original);
  const updated = JSON.parse(await readFile(data.outPath));
  assert.equal(updated.locale, "en");
  assert.equal(updated.garment.garmentSpec.feel.fullnessRatio, 1.7);
  assert.equal(updated.garment.garmentSpec.feel.volumeTier, "balloon");
  assert.equal(updated.garment.garmentSpec.feel.customFullnessVerified, true);
  const { data: upsert } = await cli(["lock", "locked.json", "--zone", "flare-sleeve", "--ratio", "1.9"], 0);
  assert.equal(upsert.check.id, data.check.id);
  const locked = await readFile(data.outPath, "utf8");
  assert.equal(JSON.parse(locked).garment.garmentSpec.localChecks.length, 1);

  for (const [extra, reason] of [
    [["--zone", "flare-sleeve", "--ratio", "1.7", "--finished-cm", "26.5", "--paired-cm", "27.8"], "seam_length_mismatch"],
    [["--zone", "flare-sleeve", "--ratio", "99"], "invalid_ratio"],
    [["--zone", "flare-sleeve", "--ratio", "1.7", "--status", "conflict"], "unresolved_conflict"],
    [["--zone", "elastic-cuff", "--ratio", "2.0"], "elastic_requires_5mm"],
  ]) {
    const failed = await cli(["lock", "locked.json", ...extra], 2);
    assert.equal(failed.data.error, reason);
    assert.equal(await readFile(data.outPath, "utf8"), locked);
  }
  const cuff = await cli(["lock", "locked.json", "--zone", "elastic-cuff", "--ratio", "2.0", "--mode", "gpu-5mm", "--backend", "cpu"], 0);
  assert.equal(cuff.data.feel.cuffContractionRatio, 0.5);
  assert.equal(cuff.data.feel.customCuffVerified, true);
});

test("gate-check reports per-check fixes and requires v2 fabric and locked POMs", async () => {
  const readyGarment = structuredClone(READY_GARMENT);
  readyGarment.garmentSpec.localChecks = [CHECK];
  const input = await fixture("gate.json", readyGarment);
  const ready = await cli(["gate-check", input], 0);
  assert.equal(ready.data.readyToSeal, true);
  assert.equal(Object.keys(ready.data.gates).length, 8);
  assert.deepEqual(ready.data.localChecks.map(({ reason }) => reason), ["ok"]);
  readyGarment.garmentSpec.localChecks = [{ ...CHECK, pairedEdgeCm: 27.8 }];
  readyGarment.garmentSpec.measurements.locked = false;
  const blocked = await cli(["gate-check", await fixture("blocked.json", readyGarment)], 2);
  assert.equal(blocked.data.localChecksValid, false);
  assert.equal(blocked.data.fabricReady, false);
  assert.equal(blocked.data.measurementsLocked, false);
  assert.equal(blocked.data.localChecks[0].seamDeltaCm, 1.3);
  assert.match(blocked.data.blockers.find(({ reason }) => reason === "seam_length_mismatch").hint, /0\.5 cm/);
});

test("draft handoff preserves real path and inline PNG receipts in the ZIP, HTML, and brief", async (t) => {
  if (!requiresChecker(t)) return;
  const { data: sweep } = await cli(["sweep", "--zone", "flare-sleeve", "--args", "1.7", "--out", "flare.png", "--fabric-tier", "2"], 0);
  assert.equal(sweep.stretch, "mid_stretch");
  const png = await assertPngReceipt(sweep);
  const spec = await fixture("handoff.json", { garment: READY_GARMENT, locale: "en" });
  const { data: locked } = await cli(["lock", spec, "--zone", "flare-sleeve", "--ratio", "1.7",
    "--finished-cm", "26.5", "--paired-cm", "26.2", "--receipt", "flare.png"], 0);
  assert.equal(locked.check.receiptSha256, sweep.receiptSha256);
  const document = JSON.parse(await readFile(locked.outPath));
  const [receipt] = document.garment.garmentSpec.localChecks;
  delete receipt.receiptImageDataUrl;
  receipt.receiptPath = "flare.png";
  document.garment.garmentSpec.localChecks.push({
    ...receipt, zone: "hem-drape", receiptPath: undefined, receiptImageDataUrl: `data:image/png;base64,${png.toString("base64")}`,
  });
  await fixture(spec, document);

  const { data: pack } = await cli(["handoff", spec, "--mode", "draft", "--out", "draft.zip"], 0);
  assert.equal(pack.mode, "draft");
  const zip = await readFile(pack.outPath);
  assert.equal(zip.length, pack.zipBytes);
  const entries = unzipEntries(zip);
  const paths = ["images/local_check_0_flare-sleeve.png", "images/local_check_1_hem-drape.png"];
  for (const path of paths) {
    assert.deepEqual(entries.get(path), png);
    assert.equal(pack.files.find((file) => file.path === path).sha256, sweep.receiptSha256);
  }
  const html = entries.get("gallery.html").toString("utf8");
  const brief = entries.get("WORKER_BRIEF.md").toString("utf8");
  assert.match(html, /<table aria-label="局部 3D 参数核验 \/ Local 3D Checks">/);
  assert.match(html, /<tr data-zone="flare-sleeve">/);
  assert.ok(html.includes(`<img src="data:image/png;base64,${png.toString("base64")}"`));
  assert.match(brief, /\| flare-sleeve \| 1\.7 \| 26\.5 \| 26\.2 \| 15 \| cpu \| confirmed \|/);
  assert.ok(brief.includes(sweep.receiptSha256));
  assert.ok(html.includes(sweep.receiptSha256));

  await cli(["handoff", spec, "--mode", "final"], 2);
  document.garment.humanApproved = true;
  await fixture(spec, document);
  const final = await cli(["handoff", spec, "--mode", "final"], 0);
  assert.equal(final.data.mode, "final");
  assert.deepEqual(unzipEntries(await readFile(final.data.zipPath)).get(paths[0]), png);

  receipt.receiptSha256 = "0".repeat(64);
  await fixture(spec, document);
  const failed = await cli(["handoff", spec, "--mode", "draft"], 2);
  assert.match(failed.data.message, /SHA-256 mismatch/);
});

test("CLI stdio MCP runs a real custom-piece sweep with ERP stretch mapping", async (t) => {
  if (!requiresChecker(t)) return;
  const input = join(scratch, "pattern piece.json");
  const out = join(scratch, "custom.png");
  await writeFile(input, JSON.stringify({ name: "Verification Sleeve", points_cm: [[0, 0], [26, 0], [25, 32], [1, 32]] }));
  const replies = await stdio([
    { jsonrpc: "2.0", id: 1, method: "tools/list" },
    mcpCall({ input, piece: "Verification Sleeve", op: "tube", args: [1.7], fabricTier: 3, out }, 2),
  ]);
  assert.ok(replies[1].result.tools.some(({ name }) => name === TOOL));
  const response = replies[2].result;
  assert.equal(response.isError, false, JSON.stringify(response.structuredContent));
  const sweep = response.structuredContent;
  assert.equal(sweep.mode, "custom_single");
  assert.equal(sweep.op, "tube");
  assert.equal(sweep.stretch, "low_stretch");
  assert.equal(sweep.receiptPath, out);
  await assertPngReceipt(sweep);
});

test("MCP returns structured unavailability on Vercel and HTTP rejects host paths", async () => {
  const replies = await stdio([mcpCall({ zone: "flare-sleeve", args: "1.7" })], { VERCEL: "1" });
  assert.equal(replies[1].result.isError, true);
  assert.equal(replies[1].result.structuredContent.error, "check_garment_unavailable");
  assert.equal(replies[1].result.structuredContent.ok, false);
  assert.equal((await cli(["doctor"], 3, { VERCEL: "1" })).data.checkGarment.error, "check_garment_unavailable");

  const response = await call(mcpHttpHandler, { body: mcpCall({ input: join(scratch, "pattern.json"), args: "1.7" }) });
  assert.equal(response.code, 200);
  assert.equal(response.body.result.structuredContent.error, "local_paths_require_cli");
});

test("remote health, inspect, and handoff use developer headers and download a non-inline ZIP", async (t) => {
  const path = await fixture("remote.json", { garment: READY_GARMENT });
  const zip = buildZipBuffer([{ name: "gallery.html", data: Buffer.from("<h1>Fixture</h1>") }]);
  const requests = [];
  const server = createServer(async (request, response) => {
    requests.push({ url: request.url, dev: request.headers["x-atelier-dev"] });
    if (request.url === "/api/handoff/remote-pack/download.zip") {
      response.end(zip);
      return;
    }
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/api/health") response.end(JSON.stringify({ ok: true, runtime: "loopback-fixture" }));
    else if (request.url === "/api/evaluate") {
      const gates = Object.fromEntries(["views", "color", "fabric", "trim", "sleeve", "silhouette", "closure", "pattern"].map((gate) => [gate, 0.99]));
      response.end(JSON.stringify({ gates }));
    } else if (request.url === "/api/export-handoff-pack") {
      response.end(JSON.stringify({ packId: "remote-pack", mode: "draft", zipBytes: zip.length }));
    } else {
      response.statusCode = 404;
      response.end("{}");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await cli(["health", "--url", origin], 0)).data.runtime, "loopback-fixture");
  await cli(["inspect", path, "--url", origin], 0);
  const { data: pack } = await cli(["handoff", path, "--mode", "draft", "--url", origin, "--out", "remote.zip"], 0);
  assert.deepEqual(await readFile(pack.outPath), zip);
  assert.deepEqual(requests, ["/api/health", "/api/evaluate", "/api/export-handoff-pack", "/api/handoff/remote-pack/download.zip"]
    .map((url) => ({ url, dev: "1" })));
});
