/**
 * Streamable HTTP MCP (2025-11-25) endpoint backed directly by Atelier Gate's
 * real serverless handlers (`api/health.mjs`, `api/evaluate.mjs`,
 * `api/export-handoff-pack.mjs`) and `server/core.mjs`.
 */

import { execFile } from "node:child_process";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import healthHandler from "./health.mjs";
import evaluateHandler from "./evaluate.mjs";
import generateApprovalImageHandler from "./generate-approval-image.mjs";
import exportHandoffHandler from "./export-handoff-pack.mjs";
import { readJsonBody } from "../server/core.mjs";
import { readLocalCheckPng, sha256Hex } from "../server/handoff.mjs";
import { LOCAL_CHECK_MODES, LOCAL_CHECK_ZONE_PRESETS } from "../shared/garment-spec.mjs";

export const MCP_PROTOCOL_VERSION = "2025-11-25";
export const MCP_SUPPORTED_VERSIONS = new Set([
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
]);

const SUITE_ROUTES = {
  "pattern-search": {
    entry: "02",
    service: "pattern-search",
    url: "http://127.0.0.1:8902/",
    mcp: "http://127.0.0.1:8902/mcp",
    purpose: "Search 26-bucket pattern library (12 axes / 278 tags) for closest mother block",
  },
  "human-et": {
    entry: "03",
    service: "et2clo",
    url: "http://127.0.0.1:8903/",
    mcp: "http://127.0.0.1:8903/mcp",
    purpose: "Hand off approved spec to human patternmaker ET .prj → Boat CLO3D seam assembly",
  },
  "agent-clo3d": {
    entry: "04",
    service: "design2clo-pattern",
    url: "http://127.0.0.1:8904/",
    mcp: "http://127.0.0.1:8904/mcp",
    purpose: "Hand off approved spec to Bot 1 Agent CLO3D 2D drafting + explicit seams",
  },
  "orchestrator": {
    entry: "06",
    service: "design2clo-garment",
    url: "http://127.0.0.1:8906/",
    mcp: "http://127.0.0.1:8906/mcp",
    purpose: "Drive end-to-end 6-stage garment delivery (agent_full or human_et_hybrid)",
  },
};

const APPROVAL_PRESET_CATALOG = [
  { id: "missing_back", group: "views", label: "Generate Missing Back View" },
  { id: "unoccluded_front", group: "views", label: "Clean Unoccluded Front" },
  { id: "front_straighten", group: "views", label: "Straighten Front Pose" },
  { id: "sketch_to_real", group: "views", label: "Sketch to Photoreal Garment" },
  { id: "fabric_silhouette", group: "structure", label: "Fabric Drape & Silhouette" },
  { id: "sleeve_proportion", group: "structure", label: "Sleeve Proportion Check" },
  { id: "length_slit", group: "structure", label: "Hem Length & Slit" },
  { id: "untucked_hem_angle", group: "structure", label: "Untucked Hem Reveal" },
  { id: "neckline_strap_edit", group: "structure", label: "Neckline & Strap Edit" },
  { id: "collar_shoulder_zoom", group: "macro", label: "Collar & Shoulder Macro" },
  { id: "back_neck_hairup_zoom", group: "macro", label: "Back Neck Hair-Up Macro" },
  { id: "ruching_knot_macro", group: "macro", label: "Ruching & Knot Macro" },
  { id: "corset_boning_macro", group: "macro", label: "Corset & Boning Macro" },
  { id: "lace_sheer_macro", group: "macro", label: "Lace & Sheer Macro" },
  { id: "front_closure_macro", group: "macro", label: "Front Closure Macro" },
  { id: "side_closure_macro", group: "macro", label: "Side Closure Macro" },
  { id: "back_closure_macro", group: "macro", label: "Back Closure Macro" },
  { id: "final_signoff", group: "handoff", label: "Final 3-View Sign-off Plate" },
  { id: "style3d_target", group: "handoff", label: "3D Pattern Target Sheet" },
  { id: "size_base_fit", group: "handoff", label: "Base Size Fit Check" },
  { id: "external_review_sheet", group: "handoff", label: "External Review Sheet" },
];

const execFileAsync = promisify(execFile);
const CHECK_GARMENT_PATH = join(homedir(), ".local", "bin", "check-garment");
const CHECK_GARMENT_OPS = ["auto", "tube", "drape", "pleat", "elastic"];
const STRETCH_PROFILES = {
  none: "non_stretch", slight: "low_stretch", medium: "mid_stretch", high: "high_stretch",
  4: "non_stretch", 3: "low_stretch", 2: "mid_stretch", 1: "high_stretch",
};
const ESCALATE_VERDICT = "ESCALATE_5MM_PHYSICS";
const RECEIPT_BACKENDS = {
  "cpu-quick": "cpu",
  "cpu-5mm": "cpu",
  "metal-gpu": "metal",
  "native-5mm": "native",
  "wasm-5mm": "wasm",
};
const CHECK_GARMENT_UNAVAILABLE = {
  ok: false,
  error: "check_garment_unavailable",
  hint: "Install check-garment on the local workstation and use atelier-gate sweep or the stdio MCP server.",
};

export async function execCheckGarment(args) {
  const options = { timeout: 30_000, maxBuffer: 2 * 1024 * 1024 };
  for (const executable of [CHECK_GARMENT_PATH, "check-garment"]) {
    try {
      const { stdout } = await execFileAsync(executable, [...args, "--json"], options);
      const data = JSON.parse(stdout);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("check-garment returned an invalid JSON result.");
      }
      return { executable, data };
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return null;
}

export async function probeCheckGarment() {
  if (process.env.VERCEL === "1") return CHECK_GARMENT_UNAVAILABLE;
  const result = await execCheckGarment(["--list"]);
  if (!result) return CHECK_GARMENT_UNAVAILABLE;
  if (!Array.isArray(result.data.available_5mm_backends)) {
    throw new Error("check-garment --list did not report the available 5mm backends.");
  }
  return { ...result.data, ok: true, executable: result.executable };
}

async function runLocal3dCheck(params, allowLocalPaths) {
  if (process.env.VERCEL === "1") return CHECK_GARMENT_UNAVAILABLE;

  const { zone, input, piece, op, args, fabricTier = "none", mode = "quick", out, autoEscalate } = params;
  const invalid = (hint) => ({ ok: false, error: "invalid_sweep", hint });
  const isText = (value) => typeof value === "string" && value.trim().length > 0;
  for (const [name, value] of Object.entries({ zone, input, piece, out })) {
    if (value !== undefined && !isText(value)) return invalid(`Provide a nonempty ${name}.`);
  }
  if (!zone && !input) return invalid("Provide a check-garment zone or a local pattern input.");
  if (zone && !/^[a-z0-9][a-z0-9_-]*$/i.test(zone)) return invalid("Provide a check-garment slug for zone.");
  if (!input && (piece !== undefined || op !== undefined)) return invalid("Piece and op require a pattern input.");
  if (op !== undefined && !CHECK_GARMENT_OPS.includes(op)) return invalid("Use auto, tube, drape, pleat, or elastic for op.");
  if (!allowLocalPaths && (input || out)) {
    return { ok: false, error: "local_paths_require_cli", hint: "Pass pattern or output paths through the local CLI or stdio MCP." };
  }
  if (out && !/\.png$/i.test(out)) return invalid("The output must be a .png path.");
  if (!LOCAL_CHECK_MODES.includes(mode)) return invalid("Use quick or gpu-5mm for mode.");
  if (autoEscalate !== undefined && typeof autoEscalate !== "boolean") return invalid("Use a boolean for autoEscalate.");
  if (!["string", "number"].includes(typeof fabricTier) || !Object.hasOwn(STRETCH_PROFILES, fabricTier)) {
    return invalid("Use none, slight, medium, high, or ERP stretch code 4, 3, 2, 1.");
  }
  const rawValues = typeof args === "string" ? args.split(",") : args;
  if (!Array.isArray(rawValues) || !rawValues.length ||
    !rawValues.every((value) => (typeof value === "number" || isText(value)) && Number.isFinite(Number(value)))) {
    return invalid("Provide finite numbers in args, for example 1.5,1.8,2.2,2.8.");
  }

  const outputPath = out ? resolve(out) : null;
  let dir;
  let keepReceipt = false;
  try {
    dir = await mkdtemp(join(outputPath ? dirname(outputPath) : tmpdir(), ".atelier-gate-sweep-"));
    const renderedPath = join(dir, "receipt.png");
    const source = input
      ? [`--input=${resolve(input)}`, `--op=${op ?? "auto"}`, ...(piece ? [`--piece=${piece}`] : [])]
      : [`--name=${zone}`];
    const common = [...source, `--args=${rawValues.map(Number).join(",")}`,
      "--stretch", STRETCH_PROFILES[fabricTier], "--out", renderedPath];
    const needs5mm = (data) => data.verdict === ESCALATE_VERDICT || data.status === ESCALATE_VERDICT ||
      data.candidates?.some((candidate) => candidate.verdict === ESCALATE_VERDICT);
    const first = await execCheckGarment([...common, "--mode", mode]);
    if (!first) return CHECK_GARMENT_UNAVAILABLE;
    const escalated = mode === "quick" && autoEscalate === true && needs5mm(first.data);
    if (escalated) await rm(renderedPath);
    const final = escalated ? await execCheckGarment([...common, "--mode", "gpu-5mm"]) : first;
    if (!final) return CHECK_GARMENT_UNAVAILABLE;
    const { image_path: reportedPath, ...result } = final.data;
    const receipt = await readLocalCheckPng(renderedPath);
    if (typeof reportedPath !== "string" || !receipt) {
      throw new Error("check-garment did not produce a valid PNG receipt.");
    }
    const verdicts = result.candidates ? result.candidates.map((candidate) => candidate.verdict) : [result.verdict];
    if (!verdicts.length || verdicts.some((verdict) => typeof verdict !== "string")) {
      throw new Error("check-garment did not return candidate verdicts.");
    }
    const requires5mm = needs5mm(result);
    const rejected = verdicts.every((verdict) => verdict === "REJECT_DISTORTED");
    const physics = result.physics ?? result.candidates?.find((candidate) => candidate.physics)?.physics;
    const receiptPath = outputPath ?? renderedPath;
    if (outputPath) await rename(renderedPath, outputPath);
    keepReceipt = allowLocalPaths && !outputPath;
    return {
      ...result,
      ok: !requires5mm && !rejected,
      zone: result.slug ?? zone,
      escalated,
      backend: RECEIPT_BACKENDS[physics?.backend] ?? physics?.backend,
      precisionMm: physics?.particle_distance_mm,
      receiptSha256: sha256Hex(receipt.buffer),
      receiptBytes: receipt.buffer.length,
      ...(allowLocalPaths
        ? { image_path: receiptPath, receiptPath }
        : { receiptImageDataUrl: `data:image/png;base64,${receipt.buffer.toString("base64")}` }),
      ...(requires5mm ? { error: "requires_5mm_physics", hint: "Repeat with --mode gpu-5mm or --auto-escalate." } : {}),
      ...(rejected ? { error: "all_candidates_rejected", hint: "Adjust the sweep values or pattern geometry." } : {}),
    };
  } catch (error) {
    if (error.stderr?.includes("Unknown garment slug:")) return invalid("Use a supported zone from check-garment --list.");
    return {
      ok: false,
      error: "check_garment_failed",
      hint: error.killed ? "check-garment exceeded its 30-second timeout." : String(error.stderr?.trim().split("\n").at(-1) || error.message),
    };
  } finally {
    if (dir && !keepReceipt) await rm(dir, { recursive: true, force: true });
  }
}

export const MCP_TOOLS = [
  {
    name: "atelier_gate_health",
    description: "Inspect live Atelier Gate backend health, configured providers, OAuth phase, and server state machines.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "atelier_gate_list_presets",
    description: "List supported visual approval macro/view presets and downstream Atelier Suite handoff targets.",
    inputSchema: {
      type: "object",
      properties: {
        group: {
          type: "string",
          enum: ["views", "structure", "macro", "handoff"],
          description: "Optional filter by preset group.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "atelier_gate_evaluate",
    description: "Run Atelier Gate's real 8-gate pre-drafting garment evaluator (`api/evaluate.mjs`) with deterministic offline fallback when no live gateway key is configured.",
    inputSchema: {
      type: "object",
      properties: {
        garment: {
          type: "object",
          description: "Garment spec object (id, title, category, frontImage, backImage, fabric, fit, etc.).",
        },
        message: {
          type: "string",
          description: "Optional designer clarification message for intent routing.",
        },
        frontImageDataUrl: { type: "string" },
        backImageDataUrl: { type: "string" },
      },
      required: ["garment"],
      additionalProperties: true,
    },
  },
  {
    name: "atelier_gate_generate_approval_image",
    description: "Generate pending visual approval candidates for a garment using a visual approval preset. Requires a configured image provider.",
    inputSchema: {
      type: "object",
      properties: {
        garment: { type: "object" },
        presetId: { type: "string", enum: APPROVAL_PRESET_CATALOG.map(({ id }) => id) },
        frontImageDataUrl: { type: "string" },
        backImageDataUrl: { type: "string" },
        revisionNote: { type: "string" },
        candidateCount: { type: "integer", enum: [1, 2] },
        locale: { type: "string", enum: ["zh-CN", "en"] },
      },
      required: ["garment"],
      additionalProperties: true,
    },
  },
  {
    name: "atelier_gate_export_handoff_pack",
    description: "Export a real Zero-Context Handoff Pack (HTML gallery + downloadable ZIP + packId) via `api/export-handoff-pack.mjs`.",
    inputSchema: {
      type: "object",
      properties: {
        garment: { type: "object" },
        evaluation: { type: "object" },
        mode: { type: "string", enum: ["draft", "final"], description: "Use draft explicitly for an unsealed reference pack." },
        locale: { type: "string", enum: ["zh-CN", "en"] },
      },
      required: ["garment"],
      additionalProperties: true,
    },
  },
  {
    name: "atelier_gate_handoff_routes",
    description: "Build typed downstream Atelier Suite handoff links and MCP endpoints for an approved garment SPU/packId.",
    inputSchema: {
      type: "object",
      properties: {
        spu: { type: "string", description: "Garment SPU or project id." },
        packId: { type: "string", description: "Optional exported handoff pack id." },
        route: {
          type: "string",
          enum: ["pattern-search", "human-et", "agent-clo3d", "orchestrator", "all"],
        },
      },
      required: ["spu"],
      additionalProperties: false,
    },
  },
  {
    name: "atelier_gate_local_3d_check",
    description: "Sweep a named zone or a local pattern piece with check-garment and return a SHA-256–identified PNG receipt. Pattern and output paths require stdio MCP.",
    inputSchema: {
      type: "object",
      properties: {
        zone: { type: "string", description: "check-garment structure slug." },
        input: { type: "string", description: "Local pattern file for a custom sweep." },
        piece: { type: "string", description: "Piece name or index in the input file." },
        op: { type: "string", enum: CHECK_GARMENT_OPS, default: "auto" },
        args: { oneOf: [{ type: "string" }, { type: "array", items: { type: "number" }, minItems: 1 }] },
        fabricTier: { enum: ["none", "slight", "medium", "high", "4", "3", "2", "1", 4, 3, 2, 1], default: "none" },
        mode: { type: "string", enum: LOCAL_CHECK_MODES, default: "quick" },
        out: { type: "string", description: "Local PNG output path." },
        autoEscalate: { type: "boolean", default: false },
      },
      required: ["args"],
      anyOf: [{ required: ["zone"] }, { required: ["input"] }],
      additionalProperties: false,
    },
  },
];

async function invokeVercelHandler(fn, { method = "GET", url = "/", body = null, headers = {} } = {}) {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), "utf-8");
  const req = Readable.from(payload.length > 0 ? [payload] : []);
  req.method = method;
  req.url = url;
  req.headers = {
    host: "127.0.0.1",
    "content-type": "application/json",
    "x-atelier-dev": "1",
    ...headers,
  };
  req.query = {};
  req.socket = { remoteAddress: "127.0.0.1" };

  let statusCode = 200;
  let finishedPayload = null;
  const responseHeaders = new Map();

  const res = {
    statusCode: 200,
    setHeader(k, v) {
      responseHeaders.set(String(k).toLowerCase(), v);
    },
    getHeader(k) {
      return responseHeaders.get(String(k).toLowerCase());
    },
    status(code) {
      statusCode = code;
      this.statusCode = code;
      return this;
    },
    json(obj) {
      finishedPayload = obj;
      return this;
    },
    send(data) {
      finishedPayload = data;
      return this;
    },
    end(data) {
      if (data !== undefined && finishedPayload === null) {
        try {
          finishedPayload = JSON.parse(String(data));
        } catch {
          finishedPayload = String(data);
        }
      }
      return this;
    },
  };

  await fn(req, res);
  return { status: statusCode, data: finishedPayload };
}

export async function callMcpTool(name, args = {}, { allowLocalPaths = true } = {}) {
  const params = args && typeof args === "object" ? args : {};

  if (name === "atelier_gate_health") {
    const out = await invokeVercelHandler(healthHandler, { method: "GET", url: "/api/health" });
    return { ok: out.status === 200, status: out.status, ...out.data };
  }

  if (name === "atelier_gate_list_presets") {
    const group = typeof params.group === "string" ? params.group : null;
    const presets = group
      ? APPROVAL_PRESET_CATALOG.filter((p) => p.group === group)
      : APPROVAL_PRESET_CATALOG;
    return {
      ok: true,
      count: presets.length,
      presets,
      localCheckZonePresets: LOCAL_CHECK_ZONE_PRESETS,
      downstreamRoutes: SUITE_ROUTES,
    };
  }

  if (name === "atelier_gate_evaluate") {
    if (!params.garment || typeof params.garment !== "object") {
      throw new Error("Missing required object argument: garment");
    }
    const out = await invokeVercelHandler(evaluateHandler, {
      method: "POST",
      url: "/api/evaluate",
      body: params,
    });
    if (out.status >= 400) {
      throw Object.assign(new Error(out.data?.error || `Evaluate failed with HTTP ${out.status}`), { status: out.status });
    }
    return out.data;
  }

  if (name === "atelier_gate_export_handoff_pack") {
    if (!params.garment || typeof params.garment !== "object") {
      throw new Error("Missing required object argument: garment");
    }
    const out = await invokeVercelHandler((req, res) => exportHandoffHandler(req, res, { allowLocalPaths }), {
      method: "POST",
      url: "/api/export-handoff-pack",
      body: params,
    });
    if (out.status >= 400) {
      throw Object.assign(new Error(out.data?.error || `Export handoff pack failed with HTTP ${out.status}`), { status: out.status });
    }
    return out.data;
  }

  if (name === "atelier_gate_generate_approval_image") {
    if (!params.garment || typeof params.garment !== "object" || Array.isArray(params.garment)) {
      throw new Error("Missing required object argument: garment");
    }
    const out = await invokeVercelHandler(generateApprovalImageHandler, {
      method: "POST",
      url: "/api/generate-approval-image",
      body: params,
    });
    if (out.status >= 400) throw new Error(out.data?.error || "Approval image generation failed");
    return out.data;
  }

  if (name === "atelier_gate_handoff_routes") {
    const spu = typeof params.spu === "string" ? params.spu.trim() : "";
    if (!spu) throw new Error("Missing required string argument: spu");
    const route = params.route || "all";
    const qs = new URLSearchParams({ spu, from: "atelier-gate" });
    if (typeof params.packId === "string" && params.packId.trim()) {
      qs.set("packId", params.packId.trim());
    }
    const entries =
      route === "all"
        ? Object.entries(SUITE_ROUTES)
        : SUITE_ROUTES[route]
          ? [[route, SUITE_ROUTES[route]]]
          : null;
    if (!entries) throw new Error(`Unknown route: ${route}`);

    const routes = Object.fromEntries(
      entries.map(([k, v]) => [k, { ...v, handoffUrl: `${v.url}?${qs.toString()}` }]),
    );
    return { ok: true, spu, packId: params.packId || null, routes };
  }

  if (name === "atelier_gate_local_3d_check") {
    return runLocal3dCheck(params, allowLocalPaths);
  }

  const err = new Error(`Unknown tool: ${name}`);
  err.code = -32602;
  throw err;
}

export async function dispatchMcpRpc(frame, options) {
  const isRecord = frame !== null && typeof frame === "object" && !Array.isArray(frame);
  const id = isRecord && Object.hasOwn(frame, "id") ? frame.id : undefined;
  const validId = id == null || typeof id === "string" || Number.isFinite(id);
  if (!isRecord || !validId || frame.jsonrpc !== "2.0" || typeof frame.method !== "string") {
    return {
      jsonrpc: "2.0",
      id: validId ? id ?? null : null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
    };
  }

  const method = frame.method;
  const params = frame.params && typeof frame.params === "object" ? frame.params : {};

  // JSON-RPC notifications have no id
  if (id === undefined && method.startsWith("notifications/")) {
    return null;
  }

  if (method === "initialize") {
    const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : MCP_PROTOCOL_VERSION;
    const protocolVersion = MCP_SUPPORTED_VERSIONS.has(requested) ? requested : MCP_PROTOCOL_VERSION;
    return {
      jsonrpc: "2.0",
      id: id ?? null,
      result: {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "atelier-gate", version: "1.0.0" },
      },
    };
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id: id ?? null, result: {} };
  }

  if (method === "tools/list") {
    return { jsonrpc: "2.0", id: id ?? null, result: { tools: MCP_TOOLS } };
  }

  if (method === "tools/call") {
    const toolName = typeof params.name === "string" ? params.name : "";
    const toolArgs = params.arguments && typeof params.arguments === "object" ? params.arguments : {};
    try {
      const structured = await callMcpTool(toolName, toolArgs, options);
      return {
        jsonrpc: "2.0",
        id: id ?? null,
        result: {
          content: [{ type: "text", text: JSON.stringify(structured, null, 2) }],
          structuredContent: structured,
          isError: toolName === "atelier_gate_local_3d_check" && structured.ok === false,
        },
      };
    } catch (err) {
      if (err && err.code === -32602) {
        return {
          jsonrpc: "2.0",
          id: id ?? null,
          error: { code: -32602, message: err.message },
        };
      }
      return {
        jsonrpc: "2.0",
        id: id ?? null,
        result: {
          content: [{ type: "text", text: String(err?.message || err) }],
          isError: true,
        },
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

const TRUSTED_ORIGINS = new Set(["https://atelier-gate.vercel.app", "https://atelier.inkwellnote.com"]);

function isAllowedOrigin(origin, allowLoopback) {
  if (typeof origin !== "string") return false;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.origin !== origin || !["http:", "https:"].includes(url.protocol)) return false;
  if (allowLoopback && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return true;
  return TRUSTED_ORIGINS.has(origin) ||
    (process.env.ATELIER_MCP_ALLOWED_ORIGINS || "").split(",").some((configured) => configured.trim() === origin);
}

export default async function handler(req, res, { allowLoopback = false } = {}) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Vary", "Origin");
  const origin = req.headers?.origin;
  if (origin !== undefined) {
    if (!isAllowedOrigin(origin, allowLoopback)) {
      return res.status(403).json({ error: "Origin not allowed" });
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Session-Id, X-Atelier-Dev");
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Method not allowed. Use POST with JSON-RPC 2.0." });
  }

  let frame;
  try {
    frame = await readJsonBody(req);
  } catch (err) {
    return res.status(400).json({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: err?.message || "Invalid JSON" },
    });
  }

  const response = await dispatchMcpRpc(frame, { allowLocalPaths: false });
  if (response === null) {
    return res.status(202).end();
  }
  const isInvalid = response?.error?.code === -32600 || response?.error?.code === -32700;
  return res.status(isInvalid ? 400 : 200).json(response);
}
