#!/usr/bin/env node
/**
 * Live loopback runtime verifier for Atelier Gate serverless API handlers (deploy/app/api/).
 *
 * Mounts the real Vercel serverless handlers onto an ephemeral 127.0.0.1:0 HTTP server
 * with production credentials stripped so verification exercises the real wire boundary
 * (status codes, headers, streaming body limits, ZIP/HTML handoff files, and telemetry
 * guards) without writing to Supabase or making paid upstream API calls.
 */

import http from "node:http";
import { readFile, rm, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, "../../../../..");

// Strip live credentials before importing handlers so local verification is strictly isolated.
for (const envKey of [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "POSTGRES_URL",
  "POSTGRES_URL_NON_POOLING",
  "AI_GATEWAY_API_KEY",
  "PI_CODEX_OAUTH_JSON",
  "VERCEL_ENV",
]) {
  delete process.env[envKey];
}

// Ensure handlers resolving public/samples relative to cwd find deploy/app/public/samples.
process.chdir(APP_ROOT);
process.env.ATELIER_GATE_ISOLATED = "1";
process.env.TELEMETRY_ADMIN_TOKEN = "loopback-verifier-fixture";

const { default: healthHandler } = await import(join(APP_ROOT, "api/health.mjs"));
const { default: evaluateHandler } = await import(join(APP_ROOT, "api/evaluate.mjs"));
const { default: exportHandoffHandler } = await import(join(APP_ROOT, "api/export-handoff-pack.mjs"));
const { default: handoffSlugHandler } = await import(join(APP_ROOT, "api/handoff/[...slug].mjs"));
const { default: handoffAssetHandler } = await import(join(APP_ROOT, "api/handoff-asset.mjs"));
const { default: telemetryIngestHandler } = await import(join(APP_ROOT, "api/telemetry/ingest.mjs"));
const { default: telemetryFunnelHandler } = await import(join(APP_ROOT, "api/telemetry/funnel.mjs"));
const { TMP_HANDOFFS_DIR } = await import(join(APP_ROOT, "server/core.mjs"));
const { HANDOFF_SCHEMA_SQL } = await import(join(APP_ROOT, "server/handoffStore.mjs"));
const { OAUTH_SCHEMA_SQL } = await import(join(APP_ROOT, "server/oauthStore.mjs"));
const { TELEMETRY_SCHEMA_SQL } = await import(join(APP_ROOT, "server/telemetry.mjs"));

function check(name, cond, detail = "") {
  if (!cond) {
    throw new Error(`FAIL [${name}] ${detail}`.trim());
  }
  console.log(`PASS [${name}] ${detail}`.trim());
}

function attachVercelResHelpers(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    if (!res.getHeader("Content-Type")) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify(payload));
    return res;
  };
  res.send = (body) => {
    if (Buffer.isBuffer(body)) {
      res.end(body);
    } else if (typeof body === "object" && body !== null) {
      return res.json(body);
    } else {
      res.end(String(body ?? ""));
    }
    return res;
  };
  return res;
}

function createApiServer() {
  return http.createServer(async (req, res) => {
    attachVercelResHelpers(res);
    const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = parsedUrl.pathname;
    const query = Object.fromEntries(parsedUrl.searchParams.entries());
    req.query = query;

    try {
      if (pathname === "/api/health") {
        await healthHandler(req, res);
        return;
      }
      if (pathname === "/api/evaluate") {
        await evaluateHandler(req, res);
        return;
      }
      if (pathname === "/api/export-handoff-pack") {
        await exportHandoffHandler(req, res);
        return;
      }
      if (pathname === "/api/handoff-asset") {
        await handoffAssetHandler(req, res);
        return;
      }
      if (pathname.startsWith("/api/handoff/")) {
        const rest = pathname.slice("/api/handoff/".length);
        req.query = {
          ...query,
          slug: rest.split("/").map((seg) => {
            try {
              return decodeURIComponent(seg);
            } catch {
              return seg;
            }
          }),
        };
        await handoffSlugHandler(req, res);
        return;
      }
      if (pathname === "/api/telemetry/ingest") {
        await telemetryIngestHandler(req, res);
        return;
      }
      if (pathname === "/api/telemetry/funnel") {
        await telemetryFunnelHandler(req, res);
        return;
      }
      res.status(404).json({ error: "Not found" });
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      } else {
        res.destroy();
      }
    }
  });
}

function sendHttp({ port, method = "GET", path, headers = {}, body = null }) {
  return new Promise((resolvePromise, rejectPromise) => {
    const payload =
      body === null || body === undefined
        ? null
        : Buffer.isBuffer(body)
          ? body
          : Buffer.from(typeof body === "string" ? body : JSON.stringify(body), "utf8");
    const reqHeaders = { ...headers };
    if (payload && !Object.keys(reqHeaders).some((k) => k.toLowerCase() === "content-length")) {
      reqHeaders["Content-Length"] = String(payload.length);
    }

    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: reqHeaders,
        timeout: 15_000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const raw = Buffer.concat(chunks);
          let json = null;
          try {
            json = JSON.parse(raw.toString("utf8"));
          } catch {
            // Non-JSON response body (HTML, ZIP, plain text)
          }
          resolvePromise({
            status: res.statusCode,
            headers: res.headers,
            raw,
            text: raw.toString("utf8"),
            json,
          });
        });
      },
    );
    req.on("error", rejectPromise);
    req.on("timeout", () => {
      req.destroy(new Error(`HTTP timeout on ${method} ${path}`));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

const createdPackDirs = [];
const server = createApiServer();

try {
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  check("loopback_server_bound", port > 0, `http://127.0.0.1:${port}`);

  // 1. SQL migration byte-for-byte parity (telemetry + OAuth credential store)
  const migrationSql = await readFile(join(APP_ROOT, "supabase/migrations/001_telemetry.sql"), "utf8");
  check("telemetry_sql_parity", migrationSql === TELEMETRY_SCHEMA_SQL, `bytes=${migrationSql.length}`);

  const oauthMigrationSql = await readFile(join(APP_ROOT, "supabase/migrations/002_oauth_credentials.sql"), "utf8");
  check("oauth_sql_parity", oauthMigrationSql === OAUTH_SCHEMA_SQL, `bytes=${oauthMigrationSql.length}`);

  const handoffMigrationSql = await readFile(join(APP_ROOT, "supabase/migrations/003_handoff_packs.sql"), "utf8");
  check("handoff_sql_parity", handoffMigrationSql === HANDOFF_SCHEMA_SQL, `bytes=${handoffMigrationSql.length}`);

  // 2. GET /api/health
  const healthRes = await sendHttp({
    port,
    method: "GET",
    path: "/api/health",
    headers: { "X-Atelier-Dev": "1" },
  });
  check(
    "api_health_200",
    healthRes.status === 200 &&
      healthRes.json?.ok === true &&
      healthRes.json?.runtime === "vercel-serverless" &&
      healthRes.json?.telemetryConfigured === false &&
      healthRes.json?.gatewayConfigured === false &&
      healthRes.json?.codexPersistenceMode === "tmp-only" &&
      typeof healthRes.json?.codexOAuthPhase === "string" &&
      typeof healthRes.json?.codexTokenExpired === "boolean",
    `status=${healthRes.status} runtime=${healthRes.json?.runtime} oauthPhase=${healthRes.json?.codexOAuthPhase} persistence=${healthRes.json?.codexPersistenceMode}`,
  );

  // 3. POST /api/evaluate (offline deterministic fallback) + GET 405 probe
  const evalGetRes = await sendHttp({ port, method: "GET", path: "/api/evaluate" });
  check("probe_evaluate_get_405", evalGetRes.status === 405, `status=${evalGetRes.status}`);

  const evalPostRes = await sendHttp({
    port,
    method: "POST",
    path: "/api/evaluate",
    headers: { "Content-Type": "application/json", "X-Atelier-Dev": "1" },
    body: {
      garment: {
        id: "verify-sample-04",
        title: "Verify Sample 04",
        frontImage: "/samples/04/front.jpg",
        backImage: "/samples/04/back.jpg",
        technicalSvg: "/samples/04/technical.svg",
      },
    },
  });
  const gateKeys = Object.keys(evalPostRes.json?.gates || {});
  check(
    "api_evaluate_fallback_200",
    evalPostRes.status === 200 &&
      gateKeys.length === 8 &&
      typeof evalPostRes.json?.nextElement === "string",
    `status=${evalPostRes.status} gates=${gateKeys.length} next=${evalPostRes.json?.nextElement}`,
  );

  // 4. POST /api/export-handoff-pack + GET /api/handoff/<id>/{gallery,download.zip} + traversal probes
  const handoffRes = await sendHttp({
    port,
    method: "POST",
    path: "/api/export-handoff-pack",
    headers: { "Content-Type": "application/json", "X-Atelier-Dev": "1" },
    body: {
      locale: "zh-CN",
      mode: "draft",
      garment: {
        id: "verify-sample-04",
        title: "Verify Sample 04",
        frontImage: "/samples/04/front.jpg",
        backImage: "/samples/04/back.jpg",
        technicalSvg: "/samples/04/technical.svg",
      },
      evaluation: evalPostRes.json,
    },
  });
  const packId = handoffRes.json?.packId;
  if (packId) createdPackDirs.push(join(TMP_HANDOFFS_DIR, packId));
  check(
    "api_export_handoff_200",
    handoffRes.status === 200 &&
      typeof packId === "string" &&
      handoffRes.json?.handoffFormat === "design_spec_image_set" &&
      Number(handoffRes.json?.imageCount) >= 2 &&
      Number(handoffRes.json?.zipBytes) > 1000,
    `packId=${packId} images=${handoffRes.json?.imageCount} zipBytes=${handoffRes.json?.zipBytes}`,
  );

  const galleryRes = await sendHttp({
    port,
    method: "GET",
    path: `/api/handoff/${packId}/gallery`,
    headers: { "X-Atelier-Dev": "1" },
  });
  check(
    "api_handoff_gallery_200",
    galleryRes.status === 200 &&
      galleryRes.headers["content-security-policy"]?.includes("sandbox allow-scripts") &&
      galleryRes.headers["x-content-type-options"] === "nosniff" &&
      String(galleryRes.headers["content-type"] || "").includes("text/html") &&
      galleryRes.text.includes("<!doctype html"),
    `status=${galleryRes.status} bytes=${galleryRes.raw.length}`,
  );

  const zipRes = await sendHttp({
    port,
    method: "GET",
    path: `/api/handoff/${packId}/download.zip`,
    headers: { "X-Atelier-Dev": "1" },
  });
  const isZipMagic =
    zipRes.raw.length >= 4 &&
    zipRes.raw[0] === 0x50 &&
    zipRes.raw[1] === 0x4b &&
    zipRes.raw[2] === 0x03 &&
    zipRes.raw[3] === 0x04;
  check(
    "api_handoff_zip_200",
    zipRes.status === 200 &&
      String(zipRes.headers["content-type"] || "").includes("application/zip") &&
      isZipMagic,
    `status=${zipRes.status} bytes=${zipRes.raw.length} pkMagic=${isZipMagic}`,
  );

  const { SAMPLE_PRESETS } = await import(join(APP_ROOT, "src/lib/samples.ts"));
  const preset = SAMPLE_PRESETS.find(({ id }) => id === "clo-myz0571");
  const sampleV2 = { ...preset.garment, garmentSpec: { ...preset.garment.garmentSpec }, humanApproved: true };
  const spec = sampleV2.garmentSpec;
  spec.patternReferences = [
    { kind: "sample", id: "sample:P05-03", label: "贴袋样片", status:"UNVERIFIED", fitVerified:false,
      measurements:{width:145, height:180}, values:{} },
    { kind:"craft", id:"K11-10", label:"验针", status:"FAIL", fitVerified:false, measurements:{},
      values:{required:24, checked:24, limit:1.2, testSize:1.2, startTest:true, endTest:true, unresolved:1} },
  ];
  const blockedV2 = {
    ...sampleV2,
    garmentSpec: {
      ...spec,
      topology: { ...spec.topology, edgeFinish: null },
      measurements: { ...spec.measurements, locked: false },
    },
  };
  const postV2 = (path, body) => sendHttp({
    port, path, body, method: "POST",
    headers: { "Content-Type": "application/json", "X-Atelier-Dev": "1" },
  });
  const pending = await postV2("/api/evaluate", { garment: blockedV2 });
  check("api_v2_incomplete_fabric_and_pattern", pending.status === 200 &&
    pending.json?.gates?.fabric < 0.72 && pending.json?.gates?.pattern < 0.72);
  const ready = await postV2("/api/evaluate", { garment: sampleV2 });
  check("api_v2_complete_fabric_and_pattern", ready.status === 200 &&
    ready.json?.gates?.fabric >= 0.72 && ready.json?.gates?.pattern >= 0.72);
  const rejected = await postV2("/api/export-handoff-pack", {
    mode: "final", garment: blockedV2, evaluation: ready.json,
  });
  check("api_v2_incomplete_final_export_409", rejected.status === 409);
  const stored = await postV2("/api/export-handoff-pack", {
    mode: "final", garment: sampleV2, evaluation: ready.json,
  });
  if (stored.json?.packId) createdPackDirs.push(join(TMP_HANDOFFS_DIR, stored.json.packId));
  check("api_v2_final_spec_readback", stored.status === 200 &&
    JSON.stringify(stored.json?.garmentSpec) === JSON.stringify(spec));
  const structuredBrief = await readFile(join(TMP_HANDOFFS_DIR, stored.json.packId, "WORKER_BRIEF.md"), "utf8");
  check("api_v2_handoff_brief", structuredBrief.includes("袖窿深 20.5 cm") &&
    structuredBrief.includes("针织原型") && structuredBrief.includes("独立另裁领"));
  check("api_v2_company_stock_brief", structuredBrief.includes("SPU00017655 / S00012077") &&
    structuredBrief.includes("5–8%氨纶待确认"));

  const referenceOnly = { ...sampleV2, fabric: null,
    garmentSpec: { ...spec, fabric: null, fabricReference: "heavy" } };
  const referenceDraft = await postV2("/api/export-handoff-pack", {
    mode: "draft", garment: referenceOnly, locale: "en",
  });
  if (referenceDraft.json?.packId) createdPackDirs.push(join(TMP_HANDOFFS_DIR, referenceDraft.json.packId));
  check("api_reference_draft_without_stock", referenceDraft.status === 200 &&
    referenceDraft.json?.garmentSpec?.fabric === null && referenceDraft.json?.garmentSpec?.fabricReference === "heavy");
  const referenceBrief = await readFile(join(TMP_HANDOFFS_DIR, referenceDraft.json.packId, "WORKER_BRIEF.md"), "utf8");
  check("api_reference_brief_uses_benchmark", referenceBrief.includes("Heavy Leather · Stretch reference 0–5% · Swatch pending")
    && !referenceBrief.includes("S00012077"));
  const referenceFinal = await postV2("/api/export-handoff-pack", {
    mode: "final", garment: referenceOnly, evaluation: ready.json,
  });
  if (referenceFinal.json?.packId) createdPackDirs.push(join(TMP_HANDOFFS_DIR, referenceFinal.json.packId));
  check("api_reference_cannot_unlock_final", referenceFinal.status === 409);

  check("api_v2_atlas_sample_inspection_units", structuredBrief.includes("width=145 mm height=180 mm") &&
    structuredBrief.includes("试块直径=1.2 mm") && structuredBrief.includes("未排除报警=1 次") &&
    structuredBrief.includes("验针 · K11-10 · 量项超限") && structuredBrief.includes("合体未验证"));

  const approvedPom = {
    chest: 94, waist: 76, hip: 95, shoulder: 38, armhole: 20.5, neckCirc: 39.6, cuff: 20, length: 56,
  };
  const tee = {
    ...sampleV2,
    garmentSpec: {
      ...spec,
      measurements: { ...spec.measurements, category: "tshirt", pom: approvedPom },
    },
  };
  const teeEvaluation = await postV2("/api/evaluate", { garment: tee });
  check("api_v2_tee_pom_locked", teeEvaluation.status === 200 && teeEvaluation.json?.gates?.pattern >= 0.72);
  const teePack = await postV2("/api/export-handoff-pack", {
    mode: "final", garment: tee, evaluation: teeEvaluation.json,
  });
  if (teePack.json?.packId) createdPackDirs.push(join(TMP_HANDOFFS_DIR, teePack.json.packId));
  check("api_v2_tee_pom_export", teePack.status === 200 &&
    teePack.json?.garmentSpec?.measurements.category === "tshirt" &&
    JSON.stringify(teePack.json?.garmentSpec?.measurements.pom) === JSON.stringify(approvedPom));
  const teeBrief = await readFile(join(TMP_HANDOFFS_DIR, teePack.json.packId, "WORKER_BRIEF.md"), "utf8");
  check("api_v2_tee_pom_brief", teeBrief.includes("T恤 · M · 合体") &&
    teeBrief.includes("领围 39.6 cm") && teeBrief.includes("长袖口 20 cm") && teeBrief.includes("摆/臀围 95 cm"));

  const shirtBelowFloor = await postV2("/api/evaluate", {
    garment: {
      ...tee,
      garmentSpec: {
        ...tee.garmentSpec,
        fabric: { ...spec.fabric, elasticityTier: "none" },
        measurements: { ...tee.garmentSpec.measurements, category: "shirt", pom: { ...approvedPom, chest: 97.34 } },
      },
    },
  });
  check("api_v2_shirt_floor_blocks_pattern", shirtBelowFloor.status === 200 &&
    shirtBelowFloor.json?.gates?.pattern < 0.72);

  const assetQueryGalleryRes = await sendHttp({
    port,
    method: "GET",
    path: `/api/handoff-asset?packId=${encodeURIComponent(packId)}&asset=gallery`,
    headers: { "X-Atelier-Dev": "1" },
  });
  check(
    "api_handoff_asset_query_200",
    assetQueryGalleryRes.status === 200 &&
      String(assetQueryGalleryRes.headers["content-type"] || "").includes("text/html") &&
      assetQueryGalleryRes.text.includes("<!doctype html"),
    `status=${assetQueryGalleryRes.status} bytes=${assetQueryGalleryRes.raw.length}`,
  );

  const traversalRes = await sendHttp({
    port,
    method: "GET",
    path: "/api/handoff/..%2Fetc/gallery",
  });
  check("probe_handoff_traversal_400", traversalRes.status === 400, `status=${traversalRes.status}`);

  const missingPackRes = await sendHttp({
    port,
    method: "GET",
    path: "/api/handoff/nonexistent_pack_999/gallery",
  });
  check("probe_handoff_missing_404", missingPackRes.status === 404, `status=${missingPackRes.status}`);

  // 5. POST /api/telemetry/ingest guards + preview/crawler filtering
  const ingestGet = await sendHttp({ port, method: "GET", path: "/api/telemetry/ingest" });
  check("probe_ingest_get_405", ingestGet.status === 405, `status=${ingestGet.status}`);

  const ingestBadCt = await sendHttp({
    port,
    method: "POST",
    path: "/api/telemetry/ingest",
    headers: { "Content-Type": "text/xml" },
    body: "<xml/>",
  });
  check("probe_ingest_xml_415", ingestBadCt.status === 415, `status=${ingestBadCt.status}`);

  const ingestBadJson = await sendHttp({
    port,
    method: "POST",
    path: "/api/telemetry/ingest",
    headers: { "Content-Type": "application/json" },
    body: "{not-json",
  });
  check("probe_ingest_bad_json_400", ingestBadJson.status === 400, `status=${ingestBadJson.status}`);

  const ingestTooLarge = await sendHttp({
    port,
    method: "POST",
    path: "/api/telemetry/ingest",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events: [{ pad: "x".repeat(70_000) }] }),
  });
  check("probe_ingest_oversize_413", ingestTooLarge.status === 413, `status=${ingestTooLarge.status}`);

  const sampleBatch = {
    events: [
      {
        sessionId: "00000000-0000-4000-8000-000000000001",
        visitorId: "00000000-0000-4000-8000-000000000002",
        eventUid: "00000000-0000-4000-8000-000000000011",
        eventName: "site_page_view",
        pagePath: "/",
        occurredAt: Date.now(),
      },
    ],
  };

  const ingestPreview = await sendHttp({
    port,
    method: "POST",
    path: "/api/telemetry/ingest",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-Host": "atelier-gate-git-preview.vercel.app",
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/142.0.0.0 Safari/537.36",
    },
    body: sampleBatch,
  });
  check(
    "probe_ingest_preview_filtered",
    ingestPreview.status === 200 &&
      ingestPreview.json?.accepted === 0 &&
      ingestPreview.headers["x-atelier-traffic"] === "filtered",
    `status=${ingestPreview.status} traffic=${ingestPreview.headers["x-atelier-traffic"]} reason=${ingestPreview.json?.filterReason}`,
  );

  const ingestHeadless = await sendHttp({
    port,
    method: "POST",
    path: "/api/telemetry/ingest",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-Host": "atelier-gate.vercel.app",
      "User-Agent": "Mozilla/5.0 HeadlessChrome/142.0.0.0 Safari/537.36",
    },
    body: sampleBatch,
  });
  check(
    "probe_ingest_headless_filtered",
    ingestHeadless.status === 200 &&
      ingestHeadless.json?.accepted === 0 &&
      ingestHeadless.headers["x-atelier-traffic"] === "filtered",
    `status=${ingestHeadless.status} traffic=${ingestHeadless.headers["x-atelier-traffic"]} reason=${ingestHeadless.json?.filterReason}`,
  );

  // 6. GET /api/telemetry/funnel developer-only gate
  const tokenHeaders = { Authorization: "Bearer loopback-verifier-fixture", "X-Atelier-Dev": "1" };
  const funnelPost = await sendHttp({ port, method: "POST", path: "/api/telemetry/funnel", headers: tokenHeaders });
  check("probe_funnel_post_405", funnelPost.status === 405, `status=${funnelPost.status}`);

  const funnelPublic = await sendHttp({
    port,
    method: "GET",
    path: "/api/telemetry/funnel?range=7d&traffic=external",
    headers: {
      Host: "atelier-gate.vercel.app",
      "X-Forwarded-Host": "atelier-gate.vercel.app",
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/142.0.0.0 Safari/537.36",
    },
  });
  check(
    "probe_funnel_public_404",
    funnelPublic.status === 404,
    `status=${funnelPublic.status}`,
  );

  const funnelDev = await sendHttp({
    port,
    method: "GET",
    path: "/api/telemetry/funnel?range=7d&traffic=external",
    headers: {
      Host: "atelier-gate.vercel.app",
      "X-Forwarded-Host": "atelier-gate.vercel.app",
      ...tokenHeaders,
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/142.0.0.0 Safari/537.36",
    },
  });
  // Without Supabase creds in offline mode, an authenticated request returns 200 with storageMode=unconfigured.
  check(
    "probe_funnel_bearer_passes",
    funnelDev.status === 200 &&
      funnelDev.headers["access-control-allow-origin"] === undefined &&
      funnelDev.json?.meta?.storageMode === "unconfigured" &&
      funnelDev.json?.meta?.supabaseConnected === false,
    `status=${funnelDev.status} storageMode=${funnelDev.json?.meta?.storageMode} supabaseConnected=${funnelDev.json?.meta?.supabaseConnected}`,
  );

  console.log("ALL_API_LIVE_CHECKS_PASSED");
} finally {
  await new Promise((resolveClose) => server.close(() => resolveClose()));
  for (const dir of createdPackDirs) {
    await rm(dir, { recursive: true, force: true });
    let stillExists = false;
    try {
      await stat(dir);
      stillExists = true;
    } catch {
      stillExists = false;
    }
    if (stillExists) {
      throw new Error(`Failed to clean up temporary handoff directory: ${dir}`);
    }
  }
}
