/**
 * Streamable HTTP MCP (2025-11-25) endpoint backed directly by Atelier Gate's
 * real serverless handlers (`api/health.mjs`, `api/evaluate.mjs`,
 * `api/export-handoff-pack.mjs`) and `server/core.mjs`.
 */

import { Readable } from "node:stream";
import healthHandler from "./health.mjs";
import evaluateHandler from "./evaluate.mjs";
import generateApprovalImageHandler from "./generate-approval-image.mjs";
import exportHandoffHandler from "./export-handoff-pack.mjs";
import { readJsonBody } from "../server/core.mjs";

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

export async function callMcpTool(name, args = {}) {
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
      throw new Error(out.data?.error || `Evaluate failed with HTTP ${out.status}`);
    }
    return out.data;
  }

  if (name === "atelier_gate_export_handoff_pack") {
    if (!params.garment || typeof params.garment !== "object") {
      throw new Error("Missing required object argument: garment");
    }
    const out = await invokeVercelHandler(exportHandoffHandler, {
      method: "POST",
      url: "/api/export-handoff-pack",
      body: params,
    });
    if (out.status >= 400) {
      throw new Error(out.data?.error || `Export handoff pack failed with HTTP ${out.status}`);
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

  const err = new Error(`Unknown tool: ${name}`);
  err.code = -32602;
  throw err;
}

export async function dispatchMcpRpc(frame) {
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
      const structured = await callMcpTool(toolName, toolArgs);
      return {
        jsonrpc: "2.0",
        id: id ?? null,
        result: {
          content: [{ type: "text", text: JSON.stringify(structured, null, 2) }],
          structuredContent: structured,
          isError: false,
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

  const response = await dispatchMcpRpc(frame);
  if (response === null) {
    return res.status(202).end();
  }
  const isInvalid = response?.error?.code === -32600 || response?.error?.code === -32700;
  return res.status(isInvalid ? 400 : 200).json(response);
}
