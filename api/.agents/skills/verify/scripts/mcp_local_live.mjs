#!/usr/bin/env node
/**
 * Real runtime verifier for Atelier Gate's Local Studio (`server/local-studio.mjs`),
 * Streamable HTTP MCP (`api/mcp.mjs`), and Stdio MCP (`mcp/server.mjs`).
 *
 * Runs strictly isolated (`--isolated`, ephemeral port 0, zero paid API/DB writes)
 * and exercises happy-path plus off-happy-path probes over real TCP and stdio pipes.
 */

import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderLocal3dThumbnailDataUrl } from "../../../../../src/lib/local3dEngine.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, "../../../../..");

function check(name, cond, detail = "") {
  if (!cond) {
    throw new Error(`FAIL [${name}] ${detail}`.trim());
  }
  console.log(`PASS [${name}] ${detail}`.trim());
}

function startLocalStudio() {
  return new Promise((resolveStart, rejectStart) => {
    const child = spawn(
      process.execPath,
      [join(APP_ROOT, "server/local-studio.mjs"), "--host", "127.0.0.1", "--port", "0", "--isolated"],
      { cwd: APP_ROOT, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      rejectStart(new Error(`Local studio startup timeout. stderr=${stderr}`));
    }, 10000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf-8");
      const m = stdout.match(/ATELIER_GATE_LOCAL_STUDIO (http:\/\/127\.0\.0\.1:\d+)/);
      if (m) {
        clearTimeout(timer);
        resolveStart({ child, baseUrl: m[1] });
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8");
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      rejectStart(new Error(`Local studio exited early (${code}): ${stderr}`));
    });
  });
}

async function runStdioMcpCheck() {
  return new Promise((resolveDone, rejectDone) => {
    const env = { ...process.env };
    for (const k of [
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "POSTGRES_URL",
      "POSTGRES_URL_NON_POOLING",
      "AI_GATEWAY_API_KEY",
      "PI_CODEX_OAUTH_JSON",
      "VERCEL_ENV",
    ]) {
      delete env[k];
    }
    const child = spawn(process.execPath, [join(APP_ROOT, "mcp/server.mjs"), "--isolated"], {
      cwd: APP_ROOT,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const frames = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } },
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "atelier_gate_handoff_routes", arguments: { spu: "YHZ1502D6ZYW", route: "all" } },
      },
    ];
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      rejectDone(new Error(`Stdio MCP timeout. stderr=${err}`));
    }, 10000);

    child.stdout.on("data", (chunk) => {
      out += chunk.toString("utf-8");
      const lines = out.trim().split("\n").filter(Boolean);
      if (lines.length >= frames.length) {
        clearTimeout(timer);
        child.kill("SIGTERM");
        try {
          const parsed = lines.map((l) => JSON.parse(l));
          resolveDone(parsed);
        } catch (parseErr) {
          rejectDone(parseErr);
        }
      }
    });
    child.stderr.on("data", (chunk) => {
      err += chunk.toString("utf-8");
    });
    for (const f of frames) {
      child.stdin.write(`${JSON.stringify(f)}\n`);
    }
    child.stdin.end();
  });
}

let studioChild = null;
const cleanupPackIds = [];

try {
  const { child, baseUrl } = await startLocalStudio();
  studioChild = child;
  check("local_studio_bound", baseUrl.startsWith("http://127.0.0.1:"), baseUrl);

  // 1. Standardized /health + /api/health
  const hRes = await fetch(`${baseUrl}/health`);
  const hJson = await hRes.json();
  check(
    "local_health_200",
    hRes.status === 200 && hJson.ok === true && hJson.service === "atelier-gate" && hJson.tools === 7 && hJson.mcp_endpoint === "/mcp",
    `status=${hRes.status} tools=${hJson.tools}`,
  );
  check("nosniff_header", hRes.headers.get("x-content-type-options") === "nosniff");

  // 2. Real dist/ frontend & /app SPA + public /funnel 404 guard
  const rootRes = await fetch(`${baseUrl}/`);
  const rootHtml = await rootRes.text();
  check("dist_root_200", rootRes.status === 200 && rootHtml.toLowerCase().includes("<!doctype html"), `bytes=${rootHtml.length}`);

  const appRes = await fetch(`${baseUrl}/app`);
  const appHtml = await appRes.text();
  check("dist_app_spa_200", appRes.status === 200 && appHtml.includes('id="root"'), `bytes=${appHtml.length}`);

  const subRes = await fetch(`${baseUrl}/app/unknown-subroute`);
  check("dist_app_rewrite_200", subRes.status === 200);

  const stockDataRes = await fetch(`${baseUrl}/app/data/company-stock-v2.json`);
  const stockJson = stockDataRes.ok ? await stockDataRes.json() : null;
  check(
    "dist_app_data_stock_json",
    stockDataRes.status === 200 &&
      (stockDataRes.headers.get("content-type") || "").includes("application/json") &&
      stockJson?.format === 2 &&
      Array.isArray(stockJson?.entries) &&
      stockJson.entries.length > 3000,
    `status=${stockDataRes.status} entries=${stockJson?.entries?.length ?? 0}`,
  );

  const wasmRes = await fetch(`${baseUrl}/app/data/cloth_solver.wasm`);
  const wasmBuf = wasmRes.ok ? Buffer.from(await wasmRes.arrayBuffer()) : Buffer.alloc(0);
  check(
    "dist_app_data_cloth_wasm",
    wasmRes.status === 200 &&
      (wasmRes.headers.get("content-type") || "").includes("application/wasm") &&
      wasmBuf.subarray(0, 4).toString("binary") === "\0asm",
    `status=${wasmRes.status} bytes=${wasmBuf.length}`,
  );

  const localWasmPath = "/app/data/cloth_xpbd_5mm.wasm";
  const localWasmRes = await fetch(`${baseUrl}${localWasmPath}`);
  const localWasmMime = localWasmRes.headers.get("content-type");
  check("dist_app_data_local_3d_wasm", localWasmRes.ok && localWasmMime === "application/wasm",
    `status=${localWasmRes.status} contentType=${localWasmMime}`);

  const networkFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => input === localWasmPath
    ? Promise.resolve(localWasmRes.clone())
    : networkFetch(input, init);
  try {
    const { result } = await renderLocal3dThumbnailDataUrl({
      zone: "elastic-cuff", ratio: 2, fabricTier: "none", mode: "gpu-5mm",
    });
    check("local_3d_wasm_elastic_5mm", result.backend === "wasm" && result.verdict === "PASS" &&
      result.precisionMm > 0 && result.precisionMm <= 5 && Number.isFinite(result.maxStrainPct),
    `backend=${result.backend} particleDistanceMm=${result.precisionMm} verdict=${result.verdict}`);
  } finally {
    globalThis.fetch = networkFetch;
  }

  const funnelRes = await fetch(`${baseUrl}/funnel`);
  check("probe_public_funnel_404", funnelRes.status === 404, `status=${funnelRes.status}`);

  const travRes = await fetch(`${baseUrl}/../package.json`);
  check("probe_static_traversal_404", travRes.status === 404, `status=${travRes.status}`);

  // 3. Streamable HTTP MCP (/mcp and /api/mcp)
  const getMcp = await fetch(`${baseUrl}/mcp`);
  check("probe_mcp_get_405", getMcp.status === 405, `status=${getMcp.status}`);

  const badJsonRes = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not-json",
  });
  const badJson = await badJsonRes.json();
  check("probe_mcp_bad_json_400", badJsonRes.status === 400 && badJson.error?.code === -32700);

  const initRes = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } }),
  });
  const initJson = await initRes.json();
  check("mcp_initialize_200", initRes.status === 200 && initJson.result?.protocolVersion === "2025-11-25");

  const listRes = await fetch(`${baseUrl}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
  });
  const listJson = await listRes.json();
  const toolNames = (listJson.result?.tools || []).map((t) => t.name);
  check("mcp_tools_list_7", listRes.status === 200 && toolNames.length === 7 &&
    toolNames.includes("atelier_gate_generate_approval_image") && toolNames.includes("atelier_gate_local_3d_check"), `tools=${toolNames.join(",")}`);

  const evalRes = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "atelier_gate_evaluate",
        arguments: { garment: { id: "verify-mcp-01", title: "Verify Dress", category: "dress" } },
      },
    }),
  });
  const evalJson = await evalRes.json();
  const evalClarification = evalJson.result?.structuredContent?.clarification;
  check(
    "mcp_evaluate_fallback_200",
    evalRes.status === 200 && evalJson.result?.isError === false && Object.keys(evalJson.result?.structuredContent?.gates || {}).length === 8,
    `gates=${Object.keys(evalJson.result?.structuredContent?.gates || {}).length}`,
  );
  check(
    "mcp_evaluate_clarification",
    Array.isArray(evalClarification?.reworkQueue) &&
      evalClarification.reworkQueue.length === 8 &&
      Array.isArray(evalClarification?.visualDoubts) &&
      evalClarification.visualDoubts.length >= 1,
    `status=${evalClarification?.status} doubts=${evalClarification?.visualDoubts?.length ?? 0}`,
  );

  const presetsRes = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "atelier_gate_list_presets", arguments: { group: "macro" } },
    }),
  });
  const presetsJson = await presetsRes.json();
  check(
    "mcp_list_presets_macro",
    presetsRes.status === 200 && presetsJson.result?.structuredContent?.count >= 8,
    `macroCount=${presetsJson.result?.structuredContent?.count}`,
  );

  const unknownToolRes = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "nonexistent_tool", arguments: {} },
    }),
  });
  const unknownToolJson = await unknownToolRes.json();
  check("probe_mcp_unknown_tool", unknownToolJson.error?.code === -32602);

  for (const route of ["/mcp", "/api/mcp"]) {
    const rejected = await fetch(baseUrl + route, {
      method: "OPTIONS",
      headers: { Origin: "https://untrusted.invalid", "Access-Control-Request-Method": "POST" },
    });
    check("probe_origin_" + route, rejected.status === 403 &&
      !rejected.headers.has("access-control-allow-origin"));
  }

  // 4. Stdio MCP live roundtrip
  const stdioReplies = await runStdioMcpCheck();
  check("stdio_mcp_init", stdioReplies[0]?.result?.serverInfo?.name === "atelier-gate");
  const stdioTools = stdioReplies[1]?.result?.tools || [];
  check("stdio_mcp_tools_list", stdioTools.length === 7 && stdioTools.some(({ name }) => name === "atelier_gate_local_3d_check"));
  check(
    "stdio_mcp_handoff_routes",
    stdioReplies[2]?.result?.isError === false &&
      Boolean(stdioReplies[2]?.result?.structuredContent?.routes?.["agent-clo3d"]?.handoffUrl),
  );

  console.log("ALL_MCP_LOCAL_LIVE_CHECKS_PASSED");
} finally {
  if (studioChild && studioChild.exitCode === null) {
    studioChild.kill("SIGTERM");
  }
  for (const packId of cleanupPackIds) {
    await rm(join("/tmp/atelier-handoffs", packId), { recursive: true, force: true }).catch(() => {});
  }
}
