#!/usr/bin/env node
/**
 * Full-stack local loopback Studio server for Atelier Gate.
 *
 * Serves the real built `dist/` (marketing site + `/app` React 19 SPA + `/samples/*`,
 * honoring `vercel.json` cleanUrls and keeping public `/funnel` blocked at HTTP 404)
 * alongside ALL real `api/*.mjs` serverless handlers + Streamable HTTP MCP (`/mcp`
 * and `/api/mcp`) + standardized `/health`.
 */

import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveLocalApiPort } from "./localStudioConfig.mjs";
import { hydrateLocalCodexOAuth } from "./localOAuth.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, "..");
const DIST_DIR = join(APP_ROOT, "dist");
const STARTED_AT = Date.now();

function parseArgs(argv) {
  const opts = { host: "127.0.0.1", port: undefined, isolated: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--host" && argv[i + 1]) opts.host = argv[++i];
    else if (a === "--port" && argv[i + 1]) opts.port = argv[++i];
    else if (a === "--isolated") opts.isolated = true;
  }
  opts.port = resolveLocalApiPort(opts.port);
  return opts;
}

const OPTS = parseArgs(process.argv.slice(2));

if (OPTS.isolated) process.env.ATELIER_GATE_ISOLATED = "1";
const LOCAL_OAUTH = OPTS.isolated ? { hydrated: false, source: null, expiresAt: null } : hydrateLocalCodexOAuth();

process.chdir(APP_ROOT);

const { default: healthHandler } = await import(join(APP_ROOT, "api/health.mjs"));
const { default: evaluateHandler } = await import(join(APP_ROOT, "api/evaluate.mjs"));
const { default: generateImageHandler } = await import(join(APP_ROOT, "api/generate-approval-image.mjs"));
const { default: exportHandoffHandler } = await import(join(APP_ROOT, "api/export-handoff-pack.mjs"));
const { default: handoffSlugHandler } = await import(join(APP_ROOT, "api/handoff/[...slug].mjs"));
const { default: handoffAssetHandler } = await import(join(APP_ROOT, "api/handoff-asset.mjs"));
const { default: telemetryIngestHandler } = await import(join(APP_ROOT, "api/telemetry/ingest.mjs"));
const { default: telemetryFunnelHandler } = await import(join(APP_ROOT, "api/telemetry/funnel.mjs"));
const { default: tryonJobsHandler, artifactHandler: tryonArtifactHandler } = await import(join(APP_ROOT, "api/tryon-jobs.mjs"));
const { default: mcpHandler, MCP_TOOLS } = await import(join(APP_ROOT, "api/mcp.mjs"));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".bin": "application/octet-stream",
  ".glb": "model/gltf-binary",
  ".txt": "text/plain; charset=utf-8",
  ".dxf": "application/dxf",
};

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

async function isFile(filePath) {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

async function resolveStaticFile(pathname) {
  // Public /funnel is intentionally blocked (see AGENTS.md)
  if (pathname === "/funnel" || pathname.startsWith("/funnel/")) {
    return null;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.split("/").some((segment) => segment.startsWith("."))) {
    return null;
  }

  // SPA rewrite from vercel.json: /app and /app/(?!assets/|data/|samples/).* -> /app/index.html
  if (
    decoded === "/app" ||
    decoded === "/app/" ||
    (decoded.startsWith("/app/") &&
      !decoded.startsWith("/app/assets/") &&
      !decoded.startsWith("/app/data/") &&
      !decoded.startsWith("/app/samples/"))
  ) {
    const appIndex = resolve(DIST_DIR, "app/index.html");
    return (await isFile(appIndex)) ? appIndex : null;
  }

  const rel = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const candidates = [
    resolve(DIST_DIR, rel),
    resolve(DIST_DIR, `${rel}.html`),
    resolve(DIST_DIR, rel, "index.html"),
  ];
  const distPrefix = `${DIST_DIR}/`;

  for (const cand of candidates) {
    if ((cand === DIST_DIR || cand.startsWith(distPrefix)) && (await isFile(cand))) {
      return cand;
    }
  }
  return null;
}

async function handleStandardHealth(req, res) {
  let captured = {};
  const fakeRes = {
    statusCode: 200,
    setHeader() {},
    getHeader() {},
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(obj) {
      captured = obj || {};
      return this;
    },
    end() {
      return this;
    },
  };
  await healthHandler(req, fakeRes);
  return res.status(200).json({
    ok: Boolean(captured.ok ?? true),
    service: "atelier-gate",
    version: "1.0.0",
    tools: MCP_TOOLS.length,
    tool_names: MCP_TOOLS.map((t) => t.name),
    mcp_endpoint: "/mcp",
    uptime_s: Number(((Date.now() - STARTED_AT) / 1000).toFixed(2)),
    ...captured,
  });
}

const LOOPBACK_ORIGIN_RE = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i;

const server = http.createServer(async (req, res) => {
  attachVercelResHelpers(res);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "frame-ancestors 'self' http://127.0.0.1:* http://localhost:*",
  );

  const parsedUrl = new URL(req.url || "/", "http://localhost");
  const pathname = parsedUrl.pathname;
  const query = Object.fromEntries(parsedUrl.searchParams.entries());
  req.query = query;

  const isMcp = pathname === "/mcp" || pathname === "/api/mcp";
  const isFunnel = pathname === "/api/telemetry/funnel";
  const privateCors = isMcp || isFunnel;
  const reqOrigin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  if (!privateCors && reqOrigin && LOOPBACK_ORIGIN_RE.test(reqOrigin)) {
    res.setHeader("Access-Control-Allow-Origin", reqOrigin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, HEAD, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Accept, Accept-Language, X-Atelier-Dev, Mcp-Session-Id",
    );
  }
  if (!privateCors && req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    if (pathname === "/health") {
      await handleStandardHealth(req, res);
      return;
    }
    if (pathname === "/api/health") {
      await healthHandler(req, res);
      return;
    }
    if (isMcp) {
      await mcpHandler(req, res, { allowLoopback: true });
      return;
    }
    if (pathname === "/api/evaluate") {
      await evaluateHandler(req, res);
      return;
    }
    if (pathname === "/api/generate-approval-image") {
      await generateImageHandler(req, res);
      return;
    }
    if (pathname === "/api/tryon-jobs") {
      await tryonJobsHandler(req, res);
      return;
    }
    if (pathname === "/api/tryon-artifact") {
      await tryonArtifactHandler(req, res);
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
    if (isFunnel) {
      await telemetryFunnelHandler(req, res);
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const filePath = await resolveStaticFile(pathname);
    if (!filePath) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("Not found");
      return;
    }
    const content = await readFile(filePath);
    res.statusCode = 200;
    res.setHeader("Content-Type", MIME[extname(filePath).toLowerCase()] || "application/octet-stream");
    res.setHeader("Content-Length", String(content.length));
    if (req.method === "HEAD") {
      res.end();
    } else {
      res.end(content);
    }
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: String(err?.message || err) });
    } else {
      res.end();
    }
  }
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

server.listen(OPTS.port, OPTS.host, () => {
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : OPTS.port;
  process.send?.({ port: actualPort });
  console.log(`ATELIER_GATE_LOCAL_STUDIO http://${OPTS.host}:${actualPort}`, {
    app: `http://${OPTS.host}:${actualPort}/app`,
    mcp: `http://${OPTS.host}:${actualPort}/mcp`,
    health: `http://${OPTS.host}:${actualPort}/health`,
    isolated: OPTS.isolated,
    oauthSource: LOCAL_OAUTH.source,
  });
});
