#!/usr/bin/env node
/**
 * Programmatic lifecycle and smoke driver for Atelier Gate.
 *
 * Used by `.agents/skills/run-atelier-gate/SKILL.md` (and symlinked at
 * `.claude/skills/run-atelier-gate/SKILL.md`). Zero external dependencies;
 * requires Node 22+.
 */

import { spawn, spawnSync } from "node:child_process";
import { openSync, readFileSync, realpathSync } from "node:fs";
import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SELF_PATH = realpathSync(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(dirname(SELF_PATH), "../../..");

const HELP = `Atelier Gate run driver (Node 22+)

  node .agents/skills/run-atelier-gate/driver.mjs start [--port 8912] [--host 127.0.0.1] [--isolated] [--mode studio|dev] [--rebuild] [--keep-env-proxy] [--json]
  node .agents/skills/run-atelier-gate/driver.mjs status [--port 8912] [--host 127.0.0.1] [--json]
  node .agents/skills/run-atelier-gate/driver.mjs smoke [--port 8912] [--host 127.0.0.1] [--live-image] [--json]
  node .agents/skills/run-atelier-gate/driver.mjs stop [--port 8912] [--json]
  node .agents/skills/run-atelier-gate/driver.mjs logs [--port 8912] [--lines 50]
  node .agents/skills/run-atelier-gate/driver.mjs cli -- <atelier-gate-cli-args...>`;

function parseFlags(argv) {
  const opts = {
    port: 8912,
    host: "127.0.0.1",
    isolated: false,
    mode: "studio",
    rebuild: false,
    keepEnvProxy: false,
    liveImage: false,
    json: false,
    lines: 50,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--port" && argv[i + 1]) opts.port = Number(argv[++i]);
    else if (a === "--host" && argv[i + 1]) opts.host = argv[++i];
    else if (a === "--mode" && argv[i + 1]) opts.mode = argv[++i];
    else if (a === "--lines" && argv[i + 1]) opts.lines = Number(argv[++i]);
    else if (a === "--isolated") opts.isolated = true;
    else if (a === "--rebuild") opts.rebuild = true;
    else if (a === "--keep-env-proxy") opts.keepEnvProxy = true;
    else if (a === "--live-image") opts.liveImage = true;
    else if (a === "--json") opts.json = true;
    else if (a === "-h" || a === "--help") opts.help = true;
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) {
    throw new Error(`Invalid --port: ${opts.port}`);
  }
  if (!["studio", "dev"].includes(opts.mode)) {
    throw new Error(`Invalid --mode: ${opts.mode} (use studio or dev)`);
  }
  return opts;
}

function pidFileFor(port, mode = "studio") {
  return `/tmp/atelier-gate-${mode === "dev" ? "dev-" : ""}${port}.pid`;
}

function logFileFor(port, mode = "studio") {
  return `/tmp/atelier-gate-${mode === "dev" ? "dev-" : ""}${port}.log`;
}

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function listeningPids(port) {
  const res = spawnSync("lsof", ["-tiTCP:" + port, "-sTCP:LISTEN"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (res.status !== 0 || !res.stdout) return [];
  return res.stdout
    .split(/\s+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

function detectMacSystemProxy() {
  if (process.platform !== "darwin") return null;
  const res = spawnSync("scutil", ["--proxy"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 3_000,
  });
  if (res.status !== 0 || !res.stdout) return null;
  const out = res.stdout;
  const matchField = (key) => {
    const m = out.match(new RegExp(`\\b${key}\\s*:\\s*([^\\n]+)`));
    return m ? m[1].trim() : null;
  };
  if (matchField("HTTPSEnable") === "1") {
    const host = matchField("HTTPSProxy");
    const port = matchField("HTTPSPort");
    if (host && port) return `http://${host}:${port}`;
  }
  if (matchField("HTTPEnable") === "1") {
    const host = matchField("HTTPProxy");
    const port = matchField("HTTPPort");
    if (host && port) return `http://${host}:${port}`;
  }
  return null;
}

function buildChildEnv(opts) {
  const env = { ...process.env };
  env.NO_PROXY = "localhost,127.0.0.1,::1";
  env.no_proxy = env.NO_PROXY;
  if (opts.isolated) {
    env.ATELIER_GATE_ISOLATED = "1";
    for (const k of [
      "PI_CODEX_OAUTH_JSON",
      "PI_CODEX_ACCESS_TOKEN",
      "PI_CODEX_REFRESH_TOKEN",
      "PI_CODEX_ACCOUNT_ID",
      "PI_CODEX_EXPIRES",
      "AI_GATEWAY_API_KEY",
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "POSTGRES_URL",
      "POSTGRES_URL_NON_POOLING",
    ]) {
      delete env[k];
    }
    return { env, proxy: null };
  }

  delete env.ATELIER_GATE_ISOLATED;
  let proxy = env.HTTPS_PROXY || env.HTTP_PROXY || null;
  if (!opts.keepEnvProxy) {
    const macProxy = detectMacSystemProxy();
    if (macProxy) {
      env.HTTPS_PROXY = macProxy;
      env.HTTP_PROXY = macProxy;
      env.https_proxy = macProxy;
      env.http_proxy = macProxy;
      proxy = macProxy;
    }
  }
  if (proxy) {
    env.NODE_USE_ENV_PROXY = "1";
  }
  return { env, proxy };
}

async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

async function fetchLoopback(url, init = {}) {
  const headers = { "X-Atelier-Dev": "1", ...(init.headers || {}) };
  return fetch(url, {
    ...init,
    headers,
    signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
  });
}

async function waitForHealth(origin, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetchLoopback(`${origin}/health`, { timeoutMs: 2_000 });
      if (res.ok) return await res.json();
    } catch {
      // retry until ready
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${origin}/health after ${timeoutMs}ms`);
}

async function waitForHttp200(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetchLoopback(url, { timeoutMs: 2_000 });
      if (res.ok) return true;
    } catch {
      // retry until ready
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url} after ${timeoutMs}ms`);
}

async function stopPort(port, mode = "studio") {
  const pids = new Set(listeningPids(port));
  const pf = pidFileFor(port, mode);
  if (await exists(pf)) {
    const raw = Number((await readFile(pf, "utf8")).trim());
    if (Number.isInteger(raw) && raw > 0) pids.add(raw);
  }
  const stopped = [];
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGTERM");
      stopped.push(pid);
    } catch {
      // already exited
    }
  }
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline && listeningPids(port).length > 0) {
    await sleep(150);
  }
  for (const pid of listeningPids(port)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // ignore
    }
  }
  await rm(pf, { force: true }).catch(() => {});
  return { ok: listeningPids(port).length === 0, port, stoppedPids: stopped };
}

function parseOAuthSourceFromLog(logPath) {
  try {
    const text = readFileSync(logPath, "utf8");
    const m = text.match(/oauthSource:\s*'([^']+)'/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function startServer(opts) {
  const needBuild =
    opts.rebuild ||
    !(await exists(join(APP_ROOT, "dist/index.html"))) ||
    !(await exists(join(APP_ROOT, "dist/app/index.html")));
  if (needBuild && opts.mode === "studio") {
    const build = spawnSync("npm", ["run", "build"], {
      cwd: APP_ROOT,
      stdio: "inherit",
      env: process.env,
    });
    if (build.status !== 0) {
      throw new Error(`npm run build failed with exit code ${build.status}`);
    }
  }

  if (listeningPids(opts.port).length > 0) {
    await stopPort(opts.port, opts.mode);
  }

  const logPath = logFileFor(opts.port, opts.mode);
  const pidPath = pidFileFor(opts.port, opts.mode);
  const { env, proxy } = buildChildEnv(opts);

  const outFd = openSync(logPath, "w");
  let args;
  if (opts.mode === "dev") {
    env.ATELIER_GATE_API_PORT = String(opts.port);
    args = [join(APP_ROOT, "scripts/dev.mjs"), ...(opts.isolated ? ["--isolated"] : [])];
  } else {
    args = [
      join(APP_ROOT, "server/local-studio.mjs"),
      "--host",
      opts.host,
      "--port",
      String(opts.port),
      ...(opts.isolated ? ["--isolated"] : []),
    ];
  }

  const child = spawn(process.execPath, args, {
    cwd: APP_ROOT,
    env,
    detached: true,
    stdio: ["ignore", outFd, outFd],
  });
  child.unref();
  await writeFile(pidPath, `${child.pid}\n`, "utf8");

  const origin = `http://${opts.host}:${opts.port}`;
  const health = await waitForHealth(origin, 30_000);
  let viteUrl = null;
  if (opts.mode === "dev") {
    viteUrl = "http://127.0.0.1:5178/app/";
    await waitForHttp200(viteUrl, 30_000);
  }

  return {
    ok: Boolean(health?.ok),
    mode: opts.mode,
    pid: child.pid,
    listeningPids: listeningPids(opts.port),
    origin,
    appUrl: viteUrl || `${origin}/app`,
    homeUrl: `${origin}/`,
    mcpUrl: `${origin}/mcp`,
    healthUrl: `${origin}/health`,
    isolated: opts.isolated,
    proxy,
    oauthSource: parseOAuthSourceFromLog(logPath),
    codexImageGenConfigured: Boolean(health?.codexImageGenConfigured),
    codexOAuthPhase: health?.codexOAuthPhase ?? null,
    codexTokenExpiresAt: health?.codexTokenExpiresAt ?? null,
    codexModel: health?.codexModel ?? null,
    tools: health?.tools ?? null,
    logPath,
    pidPath,
  };
}

async function statusServer(opts) {
  const origin = `http://${opts.host}:${opts.port}`;
  const pids = listeningPids(opts.port);
  const logPath = logFileFor(opts.port, opts.mode);
  if (pids.length === 0) {
    return { ok: false, running: false, port: opts.port, origin, logPath };
  }
  const health = await fetchLoopback(`${origin}/health`, { timeoutMs: 5_000 }).then((r) => r.json());
  return {
    ok: Boolean(health?.ok),
    running: true,
    port: opts.port,
    listeningPids: pids,
    origin,
    appUrl: `${origin}/app`,
    oauthSource: parseOAuthSourceFromLog(logPath),
    codexImageGenConfigured: Boolean(health?.codexImageGenConfigured),
    codexOAuthPhase: health?.codexOAuthPhase ?? null,
    codexTokenExpiresAt: health?.codexTokenExpiresAt ?? null,
    uptime_s: health?.uptime_s ?? null,
    tools: health?.tools ?? null,
    logPath,
  };
}

async function sampleDataUrl(relPath) {
  const buf = await readFile(join(APP_ROOT, relPath));
  let mime = "image/jpeg";
  if (buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") mime = "image/png";
  else if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") mime = "image/webp";
  return `data:${mime};base64,${buf.toString("base64")}`;
}

async function runSmoke(opts) {
  const origin = `http://${opts.host}:${opts.port}`;
  const checks = [];
  const record = (name, ok, detail) => {
    checks.push({ name, ok, detail });
    if (!ok) throw new Error(`Smoke check failed [${name}]: ${JSON.stringify(detail)}`);
  };

  const healthRes = await fetchLoopback(`${origin}/health`);
  const health = await healthRes.json();
  record("health", healthRes.status === 200 && health.ok === true && health.tools === 7, {
    status: healthRes.status,
    tools: health.tools,
    codexImageGenConfigured: health.codexImageGenConfigured,
    codexOAuthPhase: health.codexOAuthPhase,
    codexTokenExpiresAt: health.codexTokenExpiresAt,
  });

  for (const [name, route, expectedStatus] of [
    ["marketing_home", "/", 200],
    ["app_spa", "/app", 200],
    ["app_deep_link", "/app/smoke-probe", 200],
    ["funnel_blocked", "/funnel", 404],
  ]) {
    const res = await fetchLoopback(`${origin}${route}`);
    const bytes = (await res.arrayBuffer()).byteLength;
    record(name, res.status === expectedStatus, { status: res.status, bytes });
  }

  const stockRes = await fetchLoopback(`${origin}/app/data/company-stock-v2.json`);
  const stockJson = await stockRes.json();
  const stockCount = Array.isArray(stockJson)
    ? stockJson.length
    : Array.isArray(stockJson?.entries)
      ? stockJson.entries.length
      : Array.isArray(stockJson?.items)
        ? stockJson.items.length
        : 0;
  record("stock_catalog", stockRes.status === 200 && stockCount >= 1000, {
    status: stockRes.status,
    entries: stockCount,
  });

  const wasmRes = await fetchLoopback(`${origin}/app/data/cloth_xpbd_5mm.wasm`);
  const wasmBytes = Buffer.from(await wasmRes.arrayBuffer());
  record(
    "local_3d_5mm_wasm",
    wasmRes.status === 200 && wasmBytes.subarray(0, 4).toString("hex") === "0061736d",
    { status: wasmRes.status, bytes: wasmBytes.length, contentType: wasmRes.headers.get("content-type") },
  );

  const miaRes = await fetchLoopback(`${origin}/app/data/mia_avatar_lite.bin`);
  const miaBytes = (await miaRes.arrayBuffer()).byteLength;
  record("mia_3d_mesh", miaRes.status === 200 && miaBytes > 10_000, {
    status: miaRes.status,
    bytes: miaBytes,
  });

  const frontDataUrl = await sampleDataUrl("public/samples/04/front.jpg");
  const garment = {
    id: "smoke-dress-04",
    title: "Black Boat-Neck Ruched Maxi Dress",
    category: "dress",
    baseColorHex: "#171717",
    baseColorConfirmed: true,
    neckline: "boat",
    sleeve: "wrist_long",
    sleeveCut: "set_in",
    silhouette: "fitted",
    closure: "invisible_zip",
    fabric: "matte_jersey",
    frontImageUrl: "/samples/04/front.jpg",
    viewsConfirmed: false,
  };

  const evalRes = await fetchLoopback(`${origin}/api/evaluate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ garment, frontImageDataUrl: frontDataUrl, locale: "en" }),
  });
  const evalJson = await evalRes.json();
  const gateCount = Object.keys(evalJson?.gates || {}).length;
  record("api_evaluate", evalRes.status === 200 && gateCount === 8, {
    status: evalRes.status,
    gateCount,
    nextElement: evalJson?.nextElement ?? null,
    doubts: evalJson?.clarification?.visualDoubts?.length ?? 0,
  });

  const mcpRes = await fetchLoopback(`${origin}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  const mcpJson = await mcpRes.json();
  const mcpTools = mcpJson?.result?.tools?.map((t) => t.name) || [];
  record("mcp_tools_list", mcpRes.status === 200 && mcpTools.length === 7, {
    status: mcpRes.status,
    tools: mcpTools.length,
  });

  const packRes = await fetchLoopback(`${origin}/api/export-handoff-pack`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      garment,
      frontImageDataUrl: frontDataUrl,
      mode: "draft",
      locale: "en",
    }),
  });
  const packJson = await packRes.json();
  let zipMagic = null;
  let zipBytes = 0;
  if (packRes.status === 200 && packJson?.packId) {
    const zipRes = await fetchLoopback(`${origin}/api/handoff/${packJson.packId}/download.zip`);
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    zipMagic = zipBuf.subarray(0, 4).toString("hex");
    zipBytes = zipBuf.length;
    await rm(join("/tmp/atelier-handoffs", packJson.packId), { recursive: true, force: true }).catch(() => {});
  }
  record("draft_handoff_zip", packRes.status === 200 && zipMagic === "504b0304", {
    status: packRes.status,
    packId: packJson?.packId ?? null,
    zipBytes,
  });

  if (opts.liveImage) {
    const genRes = await fetchLoopback(`${origin}/api/generate-approval-image`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      timeoutMs: 160_000,
      body: JSON.stringify({
        garment,
        frontImageDataUrl: frontDataUrl,
        presetId: "missing_back",
        candidateCount: 1,
        locale: "en",
      }),
    });
    const genJson = await genRes.json();
    let savedPath = null;
    let validRaster = false;
    if (genRes.status === 200 && typeof genJson?.imageUrl === "string") {
      const m = genJson.imageUrl.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);
      if (m) {
        const ext = m[1] === "jpeg" ? "jpg" : m[1];
        const buf = Buffer.from(m[2], "base64");
        validRaster =
          buf.subarray(0, 3).toString("hex") === "ffd8ff" ||
          buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ||
          buf.subarray(0, 4).toString("ascii") === "RIFF";
        savedPath = `/tmp/atelier-gate-live-back.${ext}`;
        await writeFile(savedPath, buf);
      }
    }
    record("live_codex_image_gen", genRes.status === 200 && validRaster, {
      status: genRes.status,
      model: genJson?.model ?? null,
      bytes: genJson?.bytes ?? 0,
      latencyMs: genJson?.latencyMs ?? null,
      savedPath,
      error: genRes.status === 200 ? null : genJson?.error ?? null,
    });
  }

  return { ok: true, origin, passed: checks.length, checks };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "-h" || command === "--help" || command === "help") {
    console.log(HELP);
    return;
  }

  if (command === "cli") {
    const cliArgs = rest[0] === "--" ? rest.slice(1) : rest;
    const res = spawnSync(process.execPath, [join(APP_ROOT, "bin/atelier-gate.mjs"), ...cliArgs], {
      cwd: APP_ROOT,
      stdio: "inherit",
      env: process.env,
    });
    process.exit(res.status ?? 1);
  }

  const opts = parseFlags(rest);
  if (opts.help) {
    console.log(HELP);
    return;
  }

  if (command === "logs") {
    const logPath = logFileFor(opts.port, opts.mode);
    const text = await readFile(logPath, "utf8");
    const lines = text.split("\n");
    console.log(lines.slice(-opts.lines).join("\n"));
    return;
  }

  let result;
  if (command === "start") result = await startServer(opts);
  else if (command === "status") result = await statusServer(opts);
  else if (command === "smoke") result = await runSmoke(opts);
  else if (command === "stop") result = await stopPort(opts.port, opts.mode);
  else throw new Error(`Unknown command: ${command}`);

  console.log(JSON.stringify(result, null, 2));
  if (result.ok === false) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
