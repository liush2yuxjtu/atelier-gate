import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { call, clearLiveConfig, CONFIRMED_GARMENT, PASSING_GATES, PIXEL_PNG, PNG_URL } from "./fixtures.mjs";

clearLiveConfig();
const scratch = await mkdtemp(join(tmpdir(), "atelier-gate-api-"));
process.env.ATELIER_GATE_DATA_DIR = scratch;
after(() => rm(scratch, { recursive: true, force: true }));

const { default: evaluate } = await import("../../../../api/evaluate.mjs");
const { default: exportHandoff } = await import("../../../../api/export-handoff-pack.mjs");
const { default: handoffAsset } = await import("../../../../api/handoff-asset.mjs");
const { default: mcp } = await import("../../../../api/mcp.mjs");
const { default: funnel } = await import("../../../../api/telemetry/funnel.mjs");
const { default: ingest } = await import("../../../../api/telemetry/ingest.mjs");
const { resolveLocalImageBuffer } = await import("../../../../server/core.mjs");
const { buildOfflineGalleryHtml } = await import("../../../../server/handoff.mjs");

const ping = { jsonrpc: "2.0", id: 7, method: "ping" };
const base64Text = (value) => Buffer.from(value).toString("base64");
const asJpeg = async (path) => "data:image/jpeg;base64," + (await readFile("public" + path)).toString("base64");

test("image evidence accepts raster bytes with a matching MIME and rejects other sources", async () => {
  assert.equal((await resolveLocalImageBuffer(PNG_URL)).ext, ".png");
  assert.equal((await resolveLocalImageBuffer(CONFIRMED_GARMENT.frontImage)).mime, "image/jpeg");
  assert.equal((await resolveLocalImageBuffer("/samples/04/front.jpg")).mime, "image/webp");
  for (const rejected of [
    "data:text/plain;base64," + base64Text("plain text"),
    "data:image/svg+xml;base64," + base64Text('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    "data:image/jpeg;base64," + PIXEL_PNG,
    "data:image/png;base64," + base64Text("not a PNG"),
    "data:image/png;base64,%%%%",
    "data:image/png;base64,iVBORw0KGgo=",
    "/samples/01/technical.svg",
    "/samples/01/missing.png",
  ]) assert.equal(await resolveLocalImageBuffer(rejected), null, rejected.slice(0, 55));
});

test("gallery drops unsupported image entries and protects HTML attributes", () => {
  const html = buildOfflineGalleryHtml({
    garment: { title: "<Fitting & review>" },
    createdAt: 0,
    locale: "en",
    workerBriefMd: "<notes>",
    imageEntries: [
      { mime: "text/plain", buffer: Buffer.from("plain text"), label: "Unsupported file" },
      { mime: "image/png", buffer: Buffer.from(PIXEL_PNG, "base64"), label: 'Front "detail" & lining' },
    ],
  });
  assert.match(html, /<meta http-equiv="Content-Security-Policy"/);
  assert.match(html, /&lt;Fitting &amp; review&gt;/);
  assert.match(html, /alt="Front &quot;detail&quot; &amp; lining"/);
  assert.match(html, /data:image\/png;base64,/);
  assert.doesNotMatch(html, /Unsupported file|data:text\/plain/);
});

test("offline evaluator requires real distinct confirmed views and all eight gates", async () => {
  const garment = { ...CONFIRMED_GARMENT, frontImage: "/samples/01/missing.jpg", backImage: "/samples/01/no-back.jpg" };
  const missing = await call(evaluate, { body: { garment } });
  assert.equal(missing.code, 200);
  assert.equal(missing.body.gates.views, 0.02);
  assert.equal(missing.body.visionAttachedCount, 0);
  assert.equal(missing.body.nextElement, "view_pair");

  const validBack = await asJpeg(CONFIRMED_GARMENT.backImage);
  const duplicated = await call(evaluate, { body: { garment, frontImageDataUrl: PNG_URL, backImageDataUrl: PNG_URL } });
  assert.equal(duplicated.body.visionAttachedCount, 1);
  assert.equal(duplicated.body.nextElement, "view_pair");
  assert.ok(duplicated.body.gates.views < 0.72);

  const input = { garment, frontImageDataUrl: PNG_URL, backImageDataUrl: validBack };
  const passed = await call(evaluate, { body: input });
  assert.equal(passed.body.visionAttachedCount, 2);
  assert.deepEqual(passed.body.gates, PASSING_GATES);
  assert.equal(passed.body.nextElement, "ready_seal");
  assert.equal(passed.body.gateRoutingPhase, "all_gates_ready");
  const seven = await call(evaluate, { body: { ...input, garment: { ...garment, colorConfirmed: false } } });
  assert.equal(seven.body.nextElement, "color_sampling");
  assert.equal(seven.body.gateRoutingPhase, "collecting_gates");
});

test("model evaluator constrains enums and probabilities and derives sealing from evidence", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(new URL(url).hostname, "ai-gateway.vercel.sh");
    const body = JSON.parse(request.body);
    const questions = body.questions.map(({ name }) => name);
    if (questions.includes("intent_area")) {
      return Response.json({ answers: [
        { name: "intent_area", choice: "fabric", confidence: 0.95 },
        { name: "fabric_value", choice: "unlisted-fabric", confidence: 0.97 },
        { name: "closure_value", choice: "open_tie", confidence: 2 },
        { name: "silhouette_value", choice: "draped", confidence: 0.99 },
      ] });
    }
    const prompt = body.input[0].content[0].text;
    assert.match(prompt, /"has_front_photo": true/);
    assert.match(prompt, /"has_back_photo": true/);
    return Response.json({ answers: [
      ...Object.keys(PASSING_GATES).map((key) => ({ name: "gate_" + key, probability: key === "color" ? 1.3 : 0.95 })),
      { name: "next_element", choice: "ready_seal", confidence: 0.99, probabilities: { ready_seal: 0.99, color_sampling: 0.1 } },
      { name: "visual_hem_occluded", probability: "NaN" },
      { name: "overall_ready", probability: 1 },
    ] });
  });
  t.after(() => { delete process.env.AI_GATEWAY_API_KEY; });
  process.env.AI_GATEWAY_API_KEY = "fixture-only";
  const result = await call(evaluate, { body: { garment: CONFIRMED_GARMENT, message: "Try a draped silhouette", includeOptionHints: false } });
  assert.equal(result.code, 200, JSON.stringify(result.body));
  assert.deepEqual(result.body.intentPatch, { silhouette: "draped", silhouetteConfirmed: true });
  assert.equal(result.body.gates.color, 0);
  assert.equal(result.body.visualSignals.hemOccluded, 0);
  assert.equal(result.body.nextElement, "color_sampling");
  assert.ok(result.body.overallReady < 0.72);
  assert.equal(result.body.nextElementProbs.ready_seal, undefined);
});

test("HTTP MCP denies unlisted browser origins before dispatching or answering preflights", async () => {
  for (const method of ["POST", "OPTIONS"]) {
    const result = await call(mcp, { method, body: ping, headers: { origin: "https://untrusted.invalid" } });
    assert.equal(result.code, 403);
    assert.equal(result.headers["access-control-allow-origin"], undefined);
  }
  const trusted = "https://atelier-gate.vercel.app";
  const preflight = await call(mcp, { method: "OPTIONS", headers: { origin: trusted } });
  assert.equal(preflight.code, 204);
  assert.equal(preflight.headers["access-control-allow-origin"], trusted);
  assert.equal(preflight.headers.vary, "Origin");
  const loopback = "http://127.0.0.1:5178";
  assert.equal((await call(mcp, { body: ping, headers: { origin: loopback } })).code, 403);
  assert.equal((await call(mcp, { body: ping, headers: { origin: loopback }, context: { allowLoopback: true } })).code, 200);
  const machine = await call(mcp, { body: ping });
  assert.equal(machine.code, 200);
  assert.equal(machine.headers["access-control-allow-origin"], undefined);
  const config = JSON.parse(await readFile("vercel.json", "utf8"));
  assert.deepEqual(config.rewrites.find(({ source }) => source === "/mcp"), { source: "/mcp", destination: "/api/mcp" });
});

test("HTTP MCP responds to scalar JSON with invalid request and keeps serving valid requests", async () => {
  for (const frame of [true, 42, "plain", null, []]) {
    const result = await call(mcp, { raw: JSON.stringify(frame) });
    assert.equal(result.code, 400);
    assert.equal(result.body.error.code, -32600);
    assert.equal(result.body.id, null);
  }
  assert.equal((await call(mcp, { raw: "{" })).body.error.code, -32700);
  assert.deepEqual((await call(mcp, { body: ping })).body, { jsonrpc: "2.0", id: 7, result: {} });
});

test("stdio MCP keeps the process alive after invalid frames", () => {
  const messages = [true, 42, "plain", null, [], ping].map((item) => JSON.stringify(item)).join("\n") + "\n";
  const result = spawnSync(process.execPath, ["mcp/server.mjs", "--isolated"], { input: messages, encoding: "utf8", timeout: 4_000 });
  assert.equal(result.status, 0, result.stderr);
  const replies = result.stdout.trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(replies.length, 6);
  assert.deepEqual(replies.slice(0, -1).map((reply) => reply.error.code), Array(5).fill(-32600));
  assert.deepEqual(replies[5], { jsonrpc: "2.0", id: 7, result: {} });
});

test("MCP publishes the real approval image handler and surfaces its isolated provider status", async (t) => {
  t.after(() => { delete process.env.ATELIER_GATE_ISOLATED; });
  process.env.ATELIER_GATE_ISOLATED = "1";
  const name = "atelier_gate_generate_approval_image";
  const list = await call(mcp, { body: { ...ping, method: "tools/list" } });
  assert.ok(list.body.result.tools.some((tool) => tool.name === name));
  const render = await call(mcp, { body: {
    ...ping, method: "tools/call", params: { name, arguments: { garment: CONFIRMED_GARMENT, locale: "en" } },
  } });
  assert.equal(render.code, 200);
  assert.equal(render.body.result.isError, true);
  assert.match(render.body.result.content[0].text, /credential unavailable/);
});

test("telemetry funnel requires a bearer token and never grants browser CORS", async (t) => {
  t.after(() => { delete process.env.TELEMETRY_ADMIN_TOKEN; });
  process.env.TELEMETRY_ADMIN_TOKEN = "offline-funnel-token";
  const requests = [
    { "x-atelier-dev": "1", origin: "https://untrusted.invalid" },
    { authorization: "Bearer wrong-token" },
    { cookie: "ag_dev=1", "user-agent": "curl/8.7.1", "x-forwarded-host": "localhost" },
    { host: undefined, authorization: "Bearer offline-funnel-token" },
  ];
  for (const headers of requests) {
    const result = await call(funnel, { method: "GET", headers });
    assert.equal(result.code, 404);
    assert.equal(result.headers["access-control-allow-origin"], undefined);
  }
  const authorized = await call(funnel, {
    method: "GET", headers: { authorization: "Bearer offline-funnel-token", origin: "https://untrusted.invalid" },
  });
  assert.equal(authorized.code, 200);
  assert.equal(authorized.headers["access-control-allow-origin"], undefined);
  assert.equal(authorized.body.meta.storageMode, "unconfigured");
  delete process.env.TELEMETRY_ADMIN_TOKEN;
  assert.equal((await call(funnel, { method: "GET", headers: { authorization: "Bearer offline-funnel-token" } })).code, 404);
});

test("telemetry enforces its byte limit for pre-parsed request bodies", async () => {
  const input = { events: [{ page: "界".repeat(24_000) }] };
  assert.equal((await call(ingest, { body: input })).code, 413);
  assert.equal((await call(ingest, { raw: JSON.stringify(input) })).code, 413);
});

function zipFiles(archive) {
  const files = new Map();
  let offset = 0;
  while (archive.readUInt32LE(offset) === 0x04034b50) {
    const method = archive.readUInt16LE(offset + 8);
    const length = archive.readUInt32LE(offset + 18);
    const nameEnd = offset + 30 + archive.readUInt16LE(offset + 26);
    const name = archive.toString("utf8", offset + 30, nameEnd);
    const start = nameEnd + archive.readUInt16LE(offset + 28);
    offset = start + length;
    const bytes = archive.subarray(start, offset);
    assert.ok(!files.has(name), `Duplicate ZIP entry: ${name}`);
    files.set(name, method === 8 ? inflateRawSync(bytes) : bytes);
  }
  assert.equal(archive.readUInt32LE(offset), 0x02014b50);
  return files;
}

test("final handoff rejects missing gates and duplicate views while explicit drafts remain available", async () => {
  const garment = { ...CONFIRMED_GARMENT, humanApproved: true };
  assert.equal((await call(exportHandoff, { body: { garment } })).code, 409);
  const evaluation = { gates: PASSING_GATES };
  assert.equal((await call(exportHandoff, { body: { garment: { ...garment, backImage: garment.frontImage }, evaluation } })).code, 409);
  const draft = await call(exportHandoff, { body: { garment, mode: "draft", locale: "en" } });
  assert.equal(draft.code, 200);
  assert.equal(draft.body.mode, "draft");
  assert.match(draft.body.galleryHtml, /Designer Draft Pack/);
});

test("concurrent final archives remain distinct and contain only approved candidate plates", async (t) => {
  t.mock.method(Date, "now", () => 1_735_000_000_000);
  const approvalGallery = [
    { presetId: "collar_shoulder_zoom", status: "approved", imageUrl: PNG_URL, storyCode: "APPROVED", optionTitleEn: "Selected plate" },
    { presetId: "collar_shoulder_zoom", status: "pending", imageUrl: "/samples/04/front.jpg", storyCode: "WAITING", optionTitleEn: "Pending plate" },
    { presetId: "uncut", status: "rejected", imageUrl: "/samples/04/back.jpg", storyCode: "REJECTED", optionTitleEn: "Rejected plate" },
  ];
  const exportWithTitle = (title) => call(exportHandoff, { body: {
    garment: { ...CONFIRMED_GARMENT, title, humanApproved: true, technicalSvg: "/samples/01/technical.svg", approvalGallery },
    evaluation: { gates: PASSING_GATES }, locale: "en",
  } });
  const [first, second] = await Promise.all([exportWithTitle("Collar A"), exportWithTitle("Collar B")]);
  assert.equal(first.code, 200, JSON.stringify(first.body).slice(0, 600));
  assert.equal(second.code, 200);
  assert.notEqual(first.body.packId, second.body.packId);
  for (const [receipt, title] of [[first.body, "Collar A"], [second.body, "Collar B"]]) {
    const served = await call(handoffAsset, { method: "GET", query: { packId: receipt.packId } });
    assert.equal(served.code, 200);
    assert.equal(served.headers["x-content-type-options"], "nosniff");
    assert.match(served.headers["content-security-policy"], /default-src 'none'.*sandbox/);
    assert.ok(served.body.toString().includes(title));
    const paths = zipFiles(await readFile(join(scratch, "atelier-handoffs", receipt.packId, "handoff.zip")));
    assert.deepEqual([...paths.keys()].sort(), [
      "WORKER_BRIEF.md", "gallery.html", "images/01_reference_front.jpg", "images/02_reference_back.jpg",
      "images/03_design_detail.svg", "images/zoom_01_APPROVED.png",
    ]);
    assert.ok(paths.get("WORKER_BRIEF.md").toString().includes(title));
    assert.doesNotMatch(paths.get("gallery.html").toString(), /Candidate Preview|Pending plate|Rejected plate|href="data:image\/svg/);
  }
});

test("delivery ledger and ZIP images match after server verification of the graph", async (t) => {
  const sources = {
    front: ["photo"], back: ["views"], fabric: ["fabric"], tryon: ["tryon"], detail: ["volume", "details"],
  };
  const tryonInputs = ["photo", "views", "fabric", "volume", "details"];
  const graphLineage = {
    sinkIds: ["send"],
    nodes: [...tryonInputs, "tryon", "send"].map((id) => ({ id, kind: id, hasInputImage: id === "photo" })),
    edges: [
      ...tryonInputs.slice(1).map((to) => ({ from: "photo", to })),
      ...tryonInputs.map((from) => ({ from, to: "tryon" })),
      ...Object.values(sources).flat().map((from) => ({ from, to: "send" })),
    ],
    liveNodeIds: ["fabric", "unused-fabric"],
  };
  const deliveryLedger = Object.entries(sources).map(([slotId, ids]) => ({
    slotId,
    sourceNodeIds: slotId === "fabric" ? [...ids, "unused-fabric"] : ids,
    wired: true,
    zipPath: "images/client-provided-path.png",
  })).reverse();
  const body = {
    mode: "draft",
    garment: {
      ...CONFIRMED_GARMENT,
      technicalSvg: "/samples/01/technical.svg",
      approvalGallery: [{ status: "approved", imageUrl: "/samples/04/front.jpg", storyCode: "OTHER" }],
      garmentSpec: { localChecks: [{ zone: "flare-sleeve", receiptImageDataUrl: PNG_URL }] },
    },
    graphLineage,
    deliveryLedger,
    slotAssets: { fabricImageUrl: "/data/fabric-compare/woven/front.webp", tryonImageUrl: PNG_URL },
  };
  assert.equal((await call(exportHandoff, { body: { ...body, deliveryLedger: {} } })).code, 400);

  async function exportAndRead(overrides = {}) {
    const response = await call(exportHandoff, { body: { ...body, ...overrides } });
    assert.equal(response.code, 200, response.body.error);
    const receipt = response.body;
    const served = await call(handoffAsset, {
      method: "GET", query: { packId: receipt.packId, asset: "download.zip" },
    });
    assert.equal(served.code, 200);
    const archive = zipFiles(served.body);
    const manifest = JSON.parse(archive.get("manifest.json"));
    assert.deepEqual(manifest.deliveryLedger, receipt.deliveryLedger);
    assert.deepEqual(manifest.files, receipt.files);
    assert.deepEqual(manifest.deliveryLedger.map(({ slotId }) => slotId), Object.keys(sources));
    const included = manifest.deliveryLedger.filter(({ includedInZip }) => includedInZip);
    assert.deepEqual(
      included.map(({ zipPath }) => zipPath).sort(),
      [...archive.keys()].filter((path) => path.startsWith("images/")).sort(),
    );
    assert.equal(receipt.imageCount, included.length);
    for (const slot of manifest.deliveryLedger) {
      if (slot.includedInZip) {
        const image = archive.get(slot.zipPath);
        const file = manifest.files.find(({ path }) => path === slot.zipPath);
        assert.equal(slot.status, "ready");
        assert.equal(slot.bytes, image.length);
        assert.equal(slot.sha256, createHash("sha256").update(image).digest("hex"));
        assert.equal(file.sha256, slot.sha256);
        assert.equal(file.bytes, slot.bytes);
      } else {
        assert.deepEqual([slot.zipPath, slot.sha256, slot.bytes], [null, null, 0]);
      }
    }
    return {
      archive, manifest,
      ledger: Object.fromEntries(manifest.deliveryLedger.map((entry) => [entry.slotId, entry])),
    };
  }

  await t.test("all five wired slots name the exact packed images", async () => {
    const { archive, ledger, manifest } = await exportAndRead();
    assert.equal(manifest.graphLineage.verifiedByServer, true);
    assert.deepEqual(ledger.fabric.sourceNodeIds, ["fabric"]);
    assert.deepEqual(Object.values(ledger).map(({ zipPath }) => zipPath), [
      "images/01_reference_front.jpg", "images/02_reference_back.jpg", "images/03_fabric_drape.webp",
      "images/05_tryon_look.png", "images/04_design_detail.svg",
    ]);
    assert.deepEqual(manifest.files.map(({ role, specRole }) => [role, specRole]), [
      ["front_reference", "reference"], ["back_reference", "reference"], ["fabric_drape", "reference"],
      ["tryon_look", "different_angle"], ["design_detail", "reference"],
    ]);
    assert.deepEqual(manifest.handoffAudience, ["designer", "sample_maker"]);
    assert.deepEqual(archive.get(ledger.fabric.zipPath), await readFile("public/data/fabric-compare/woven/front.webp"));
    assert.deepEqual(archive.get(ledger.tryon.zipPath), Buffer.from(PIXEL_PNG, "base64"));
  });

  await t.test("unwiring excludes back, fabric and all detail candidates", async () => {
    const { archive, ledger, manifest } = await exportAndRead({
      graphLineage: { ...graphLineage, edges: graphLineage.edges.filter(({ from }) => from !== "fabric") },
      deliveryLedger: deliveryLedger.map((entry) => ["back", "detail"].includes(entry.slotId)
        ? { ...entry, wired: false }
        : entry),
    });
    assert.ok(manifest.graphLineage.liveNodeIds.includes("views"));
    assert.ok(!manifest.graphLineage.liveNodeIds.includes("fabric"));
    assert.deepEqual(ledger.fabric.sourceNodeIds, []);
    for (const id of ["back", "fabric", "detail"]) {
      assert.deepEqual([ledger[id].wired, ledger[id].includedInZip, ledger[id].status], [false, false, "unwired"], id);
    }
    assert.deepEqual([...archive.keys()].filter((path) => path.startsWith("images/")), [
      "images/01_reference_front.jpg", "images/05_tryon_look.png",
    ]);
  });

  await t.test("fabric can use the ledger URL and detail can use a local receipt", async () => {
    const { ledger, manifest } = await exportAndRead({
      graphLineage: undefined,
      garment: { ...body.garment, technicalSvg: undefined, approvalGallery: [] },
      slotAssets: undefined,
      deliveryLedger: deliveryLedger.map((entry) => entry.slotId === "fabric"
        ? { ...entry, assetUrl: "data/fabric-compare/woven/front.webp" }
        : entry),
    });
    assert.equal(manifest.graphLineage, undefined);
    assert.equal(ledger.fabric.zipPath, "images/03_fabric_drape.webp");
    assert.equal(ledger.detail.zipPath, "images/local_check_0_flare-sleeve.png");
    assert.deepEqual([ledger.tryon.wired, ledger.tryon.includedInZip, ledger.tryon.status], [true, false, "missing_asset"]);
  });

  await t.test("the selected approval image takes the single detail slot", async () => {
    const detailUrl = body.garment.approvalGallery[0].imageUrl;
    const { archive, ledger } = await exportAndRead({
      deliveryLedger: deliveryLedger.map((entry) => entry.slotId === "detail"
        ? { ...entry, assetUrl: detailUrl }
        : entry),
    });
    assert.deepEqual(archive.get(ledger.detail.zipPath), await readFile("public" + detailUrl));
  });

  await t.test("local Try-On resolves a job image and rejects paths outside the job", async (local) => {
    const root = "/tmp/atelier-tryon-jobs";
    await mkdir(root, { recursive: true });
    const job = await mkdtemp(join(root, "ledger-test-"));
    local.after(() => rm(job, { recursive: true, force: true }));
    const originalVercel = process.env.VERCEL;
    local.after(() => {
      if (originalVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = originalVercel;
    });
    delete process.env.VERCEL;
    const png = Buffer.from(PIXEL_PNG, "base64");
    await writeFile(join(job, "tryon-front.png"), png);
    const artifact = `/api/tryon-artifact?id=${basename(job)}&file=`;
    const slotAssets = { ...body.slotAssets, tryonImageUrl: artifact + "tryon-front.png" };
    const { archive, ledger } = await exportAndRead({ slotAssets });
    assert.equal(ledger.tryon.zipPath, "images/05_tryon_look.png");
    assert.deepEqual(archive.get(ledger.tryon.zipPath), png);

    const outsideImage = join(scratch, "outside.png");
    await writeFile(outsideImage, png);
    await symlink(outsideImage, join(job, "other.png"));
    const assertTryOnMissing = async (tryonImageUrl) => {
      const missing = await exportAndRead({ slotAssets: { ...slotAssets, tryonImageUrl } });
      assert.deepEqual(
        [missing.ledger.tryon.wired, missing.ledger.tryon.includedInZip, missing.ledger.tryon.status],
        [true, false, "missing_asset"],
      );
    };
    await assertTryOnMissing(artifact + "other.png");
    await assertTryOnMissing(artifact + "%2e%2e%2ftryon-front.png");
    process.env.VERCEL = "1";
    await assertTryOnMissing(slotAssets.tryonImageUrl);
  });
});

test("module 01 clarifier detects cross-field conflicts, prioritizes by rework cost, and emits 3-axis doubts", async () => {
  const conflictingGarment = {
    ...CONFIRMED_GARMENT,
    fabric: "poplin",
    closure: "pull_on",
    closureConfirmed: false,
    strapStyle: "strapless_grip",
    corsetBoning: "none",
    sleeveStyle: "sleeveless",
    cuffFinish: "button_cuff",
    hemOcclusion: "tucked_estimate",
    silhouetteConfirmed: false,
    colorConfirmed: false,
    trimConfirmed: false,
  };
  const evaluated = await call(evaluate, { body: { garment: conflictingGarment, locale: "zh-CN" } });
  assert.equal(evaluated.code, 200);
  const { clarification } = evaluated.body;
  assert.ok(clarification, "evaluate response must include clarification");
  assert.equal(clarification.status, "HOLD_KEY_ZONES");
  const ids = new Set(clarification.contradictions.map((item) => item.id));
  assert.ok(ids.has("woven_pull_on_conflict"));
  assert.ok(ids.has("strapless_support_conflict"));
  assert.ok(ids.has("sleeveless_cuff_conflict"));
  assert.ok(ids.has("tucked_hem_trigger"));
  const queueKeys = clarification.reworkQueue.map((item) => item.key);
  assert.ok(queueKeys.indexOf("closure") < queueKeys.indexOf("color"), "P1 closure conflict must outrank P4 color");
  assert.ok(queueKeys.indexOf("silhouette") < queueKeys.indexOf("trim"), "P1 silhouette must outrank P3 trim");
  assert.ok(clarification.visualDoubts.length >= 2);
  for (const doubt of clarification.visualDoubts) {
    assert.ok(doubt.options.length >= 2 && doubt.options.length <= 4);
    for (const option of doubt.options) {
      assert.ok(option.impact.appearance && option.impact.pattern && option.impact.seam);
    }
  }
});

test("module 01 work order persists hold reason, provisional items, follow-ups, and measurement methods in bilingual handoffs", async () => {
  const garmentWithWorkOrder = {
    ...CONFIRMED_GARMENT,
    title: "Silk Bias Top",
    humanApproved: true,
    draftHoldReason: "Waiting for physical back sample verification",
    doubtResolutions: {
      doubt_collar_join: {
        optionId: "separate_collar",
        optionTitle: "Separate collar piece + facing",
        decidedAt: 1_735_000_000_000,
      },
    },
    provisionalDecisions: {
      doubt_hem_length: {
        optionId: "hem_hip_level",
        optionTitle: "Hip-skimming clean straight hem",
        zone: "Occluded hem length",
        verifyInSample: "Verify hem does not ride up when arms lift",
        card: "hem_occlusion",
        markedAt: 1_735_000_000_000,
      },
    },
  };

  const draftEn = await call(exportHandoff, {
    body: { garment: garmentWithWorkOrder, evaluation: { gates: PASSING_GATES }, mode: "draft", locale: "en" },
  });
  assert.equal(draftEn.code, 200);
  assert.equal(draftEn.body.workOrder.status, "HOLD_KEY_ZONES");
  assert.equal(draftEn.body.workOrder.heldZones.length, 1);
  assert.equal(draftEn.body.workOrder.provisionalItems.length, 1);
  assert.equal(draftEn.body.workOrder.followUpQuestions.length, 1);
  assert.equal(draftEn.body.workOrder.measurementMethods.length, 8);
  const enFiles = zipFiles(await readFile(join(scratch, "atelier-handoffs", draftEn.body.packId, "handoff.zip")));
  const enBrief = enFiles.get("WORKER_BRIEF.md").toString("utf8");
  assert.match(enBrief, /# Visual Design Gate Image Pack/);
  assert.match(enBrief, /Designer Handoff · Sample Maker Handoff/);
  assert.match(enBrief, /## 4\. Visual Gate Lock & Sample-Maker Handoff Notes/);
  assert.match(enBrief, /Waiting for physical back sample verification/);
  assert.match(enBrief, /Hip-skimming clean straight hem/);
  assert.match(enBrief, /Reference Measurements & Methods/);
  assert.doesNotMatch(enBrief, /Pattern Work Order|Pattern atlas/, "EN brief must not contain pattern-expert artifacts");
  assert.doesNotMatch(enBrief, /[\u4e00-\u9fff]/, "EN WORKER_BRIEF.md must remain free of CJK");

  const draftZh = await call(exportHandoff, {
    body: {
      garment: { ...garmentWithWorkOrder, draftHoldReason: null },
      evaluation: { gates: PASSING_GATES },
      mode: "draft",
      locale: "zh-CN",
    },
  });
  assert.equal(draftZh.code, 200);
  assert.equal(draftZh.body.workOrder.status, "PROVISIONAL_DRAFT");
  const zhFiles = zipFiles(await readFile(join(scratch, "atelier-handoffs", draftZh.body.packId, "handoff.zip")));
  const zhBrief = zhFiles.get("WORKER_BRIEF.md").toString("utf8");
  assert.match(zhBrief, /# 视觉设计锁版图包/);
  assert.match(zhBrief, /设计师交接 · 车版师交接/);
  assert.match(zhBrief, /## 4\. 视觉锁版与车版师试样核对/);
  assert.match(zhBrief, /暂定做法与车版师试样待验效果/);
  assert.match(zhBrief, /关联追问/);
  assert.match(zhBrief, /核心部位参考尺寸与量法口径/);
  assert.doesNotMatch(zhBrief, /打版规格图集|起版工单|纸样图谱/, "ZH brief must not contain pattern-expert artifacts");
});

test("clo3d official cloth-test rules enforce F04/F05 boundaries and persist receipt in bilingual handoffs", async () => {
  const {
    evaluateTensileBranch,
    evaluateDrapeValidation,
    evaluateL4CornerHeights,
    resolveSameSloperType,
    evaluateSameSloperTryOn,
  } = await import("../../../../shared/clo3d-cloth-test.mjs");
  // F04 tensile branching
  assert.equal(evaluateTensileBranch(0).branch, "step_10mm");
  assert.equal(evaluateTensileBranch("0.005").branch, "step_10mm");
  assert.equal(evaluateTensileBranch(0.01).status, "review");
  assert.equal(evaluateTensileBranch(0.01).branch, "boundary_0_01");
  assert.equal(evaluateTensileBranch(0.02).branch, "step_1mm");
  assert.equal(evaluateTensileBranch("").status, "review");
  assert.equal(evaluateTensileBranch(-0.1).status, "review");

  // F05 50x50cm drape validation boundary table
  assert.equal(evaluateDrapeValidation({ cornerDiffCm: 1.0, realFolds: 7, digitalFolds: 7 }).status, "pass");
  assert.equal(evaluateDrapeValidation({ cornerDiffCm: 1.0, realFolds: 7, digitalFolds: 8 }).status, "fail");
  assert.equal(evaluateDrapeValidation({ cornerDiffCm: 1.0, realFolds: 8, digitalFolds: 7 }).status, "pass");
  assert.equal(evaluateDrapeValidation({ cornerDiffCm: 1.0, realFolds: 8, digitalFolds: 10 }).status, "fail");
  assert.equal(evaluateDrapeValidation({ cornerDiffCm: 1.01, realFolds: 8, digitalFolds: 8 }).status, "fail");
  assert.equal(evaluateDrapeValidation({ cornerDiffCm: "", realFolds: 8, digitalFolds: 8 }).status, "review");

  // Live 4-corner height + fold check
  const l4Pass = evaluateL4CornerHeights({
    digitalCornersCm: [11.1, 11.4, 10.6, 11.0],
    realCornerCm: 11.0,
    realFolds: 4,
    digitalFolds: 4,
  });
  assert.equal(l4Pass.status, "pass");
  assert.equal(l4Pass.maxCornerDiffCm, 0.4);
  const l4FailHeight = evaluateL4CornerHeights({
    digitalCornersCm: [22.4, 21.0, 20.9, 21.2],
    realCornerCm: 11.0,
    realFolds: 4,
    digitalFolds: 4,
  });
  assert.equal(l4FailHeight.status, "fail");
  assert.equal(l4FailHeight.heightOk, false);
  const l4FailFold = evaluateL4CornerHeights({
    digitalCornersCm: [11.1, 11.2, 10.9, 11.0],
    realCornerCm: 11.0,
    realFolds: 7,
    digitalFolds: 8,
  });
  assert.equal(l4FailFold.status, "fail");
  assert.equal(l4FailFold.foldsOk, false);

  // Same-sloper try-on test: contrasting fabrics on identical knit tee sloper
  const sloper = resolveSameSloperType("tshirt", "jersey", "knit_negative_ease");
  assert.equal(sloper, "tshirt");
  const modalOnTee = evaluateSameSloperTryOn({
    sloperType: sloper,
    fabric: {
      elasticityTier: "high",
      prototypeRoute: "knit_negative_ease",
      physics: { weftStretchPct: 18, warpStretchPct: 8, gsm: 220 },
    },
    chestCm: 92.5,
  });
  const denimOnSameTee = evaluateSameSloperTryOn({
    sloperType: sloper,
    fabric: {
      elasticityTier: "none",
      prototypeRoute: "woven_darted",
      physics: { weftStretchPct: 1, warpStretchPct: 1, gsm: 360 },
      company: { physicsPresetId: "07_denim_heavy", drapeHint: "firm" },
    },
    chestCm: 92.5,
  });
  assert.equal(modalOnTee.status, "pass");
  assert.equal(denimOnSameTee.status, "cant_wear");
  assert.ok(denimOnSameTee.stressKpa > modalOnTee.stressKpa * 3);
  assert.ok(modalOnTee.strainPct > denimOnSameTee.strainPct);

  const garmentWithClothTest = {
    ...CONFIRMED_GARMENT,
    garmentSpec: {
      fabric: {
        skuId: "S00009829",
        availability: "in_stock",
        name: { "zh-CN": "8093-C加厚莫代尔1*罗纹", en: "8093-C Modal Rib Knit" },
        elasticityTier: "high",
        prototypeRoute: "knit_negative_ease",
        physics: { warpStretchPct: 5, weftStretchPct: 15, gsm: 260, bending: null },
        clothTestReceipt: {
          forceAt1mmKgf: 0.005,
          tensileBranch: "step_10mm",
          inspectedRigs: ["悬臂", "悬垂", "tryon"],
          inspectedViews: ["strain", "fabric"],
          inspectedGrains: ["45°"],
          weftStretchPct: 15,
          warpStretchPct: 5,
          l4Drape: {
            cornerHeightsCm: [11.1, 11.05, 10.53, 10.5],
            realCornerCm: 11.0,
            maxCornerDiffCm: 0.5,
            realFolds: 4,
            digitalFolds: 4,
            status: "pass",
          },
          sloperTryOn: {
            sloperType: "tshirt",
            strainPct: modalOnTee.strainPct,
            stressKpa: modalOnTee.stressKpa,
            tightPct: modalOnTee.tightPct,
            cantWearPct: modalOnTee.cantWearPct,
            status: modalOnTee.status,
          },
          verifiedAt: "2026-12-28T09:50:00.000Z",
        },
      },
      topology: {
        collar: "separate_collar",
        sleeve: "set_in",
        dart: "bust_waist_dart",
        splicing: "spliced_panels",
        edgeFinish: "facing_rib",
      },
      measurements: {
        category: "shirt",
        baseSize: "M",
        source: "designer_initial",
        locked: true,
        pom: { chest: 92, waist: 74, hip: 96, shoulder: 38, armhole: 22, neckCirc: 38, cuff: 20, length: 56 },
      },
    },
  };

  const zhDraft = await call(exportHandoff, {
    body: { garment: garmentWithClothTest, evaluation: { gates: PASSING_GATES }, mode: "draft", locale: "zh-CN" },
  });
  assert.equal(zhDraft.code, 200);
  const zhFiles = zipFiles(await readFile(join(scratch, "atelier-handoffs", zhDraft.body.packId, "handoff.zip")));
  const zhBrief = zhFiles.get("WORKER_BRIEF.md").toString("utf8");
  assert.match(zhBrief, /测布与弹力核验/);
  assert.match(zhBrief, /1 mm 测力 0\.005 kgf → 10 mm 步长（高弹分流）/);
  assert.match(zhBrief, /应变图/);

  const enDraft = await call(exportHandoff, {
    body: {
      garment: {
        ...garmentWithClothTest,
        garmentSpec: {
          ...garmentWithClothTest.garmentSpec,
          fabric: {
            ...garmentWithClothTest.garmentSpec.fabric,
            clothTestReceipt: {
              ...garmentWithClothTest.garmentSpec.fabric.clothTestReceipt,
              inspectedRigs: ["Stiffness", "Drape"],
            },
          },
        },
      },
      evaluation: { gates: PASSING_GATES },
      mode: "draft",
      locale: "en",
    },
  });
  assert.equal(enDraft.code, 200);
  const enFiles = zipFiles(await readFile(join(scratch, "atelier-handoffs", enDraft.body.packId, "handoff.zip")));
  const enBrief = enFiles.get("WORKER_BRIEF.md").toString("utf8");
  assert.match(enBrief, /Cloth & Stretch Audit/);
  assert.match(enBrief, /1 mm force 0\.005 kgf → 10 mm step \(high-stretch branch\)/);
  assert.doesNotMatch(enBrief, /[\u4e00-\u9fff]/, "EN cloth test audit must stay free of CJK");
});

test("evaluate wires feel_volume into luna-decisions with fast local-first fallback", async (t) => {
  // Offline fallback includes deterministic feel_volume hint when visual views exist
  const offline = await call(evaluate, {
    body: {
      garment: { ...CONFIRMED_GARMENT, silhouette: "draped", ruchingStyle: "side_gather", ruchingDensity: 65 },
    },
  });
  assert.equal(offline.code, 200);
  assert.ok(offline.body.optionHints?.feel_volume, "offline fallback should provide feel_volume hint");
  assert.ok(["primary", "split"].includes(offline.body.optionHints.feel_volume.status));

  // Live luna-decisions request sends feel_volume question and respects returned probabilities
  let sawFeelVolumeQuestion = false;
  t.mock.method(globalThis, "fetch", async (_url, request) => {
    const body = JSON.parse(request.body);
    const names = body.questions.map(({ name }) => name);
    if (names.includes("feel_volume")) {
      sawFeelVolumeQuestion = true;
      return Response.json({
        answers: [
          {
            name: "feel_volume",
            choice: "balloon",
            confidence: 0.86,
            probabilities: { balloon: 0.86, soft_a: 0.14, fitted: 0, full_flare: 0 },
          },
        ],
      });
    }
    if (names.includes("gate_views")) {
      return Response.json({
        answers: [
          ...Object.keys(PASSING_GATES).map((key) => ({ name: "gate_" + key, probability: 0.95 })),
          { name: "next_element", choice: "ready_seal", confidence: 0.95 },
          { name: "overall_ready", probability: 0.95 },
        ],
      });
    }
    return Response.json({ answers: [] });
  });
  t.after(() => { delete process.env.AI_GATEWAY_API_KEY; });
  process.env.AI_GATEWAY_API_KEY = "fixture-only";

  const live = await call(evaluate, {
    body: { garment: CONFIRMED_GARMENT, includeOptionHints: true },
  });
  assert.equal(live.code, 200, JSON.stringify(live.body));
  assert.equal(sawFeelVolumeQuestion, true);
  assert.equal(live.body.optionHints?.feel_volume?.status, "primary");
  assert.equal(live.body.optionHints?.feel_volume?.top?.[0]?.value, "balloon");
  assert.equal(live.body.optionHints?.feel_volume?.maxProbability, 0.86);
});
