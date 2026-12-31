#!/usr/bin/env node
import { mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inspect, parseArgs } from "node:util";
import { callMcpTool, execCheckGarment, MCP_TOOLS, probeCheckGarment } from "../api/mcp.mjs";
import { identifyRasterImage, TMP_HANDOFFS_DIR } from "../server/images.mjs";
import { readLocalCheckPng, sha256Hex } from "../server/handoff.mjs";
import { GATE_ORDER, isGatePassed } from "../server/machines/gateRoutingMachine.mjs";
import {
  applyDesignIntent,
  buildDesignIntent,
} from "../shared/design-intent.mjs";
import {
  hasLockedV2Measurements,
  hasReadyV2Fabric,
  hasValidLocalChecks,
  LOCAL_CHECK_SEAM_TOLERANCE_CM,
  LOCAL_CHECK_ZONE_PRESETS,
  validateLocalCheck,
  volumeTierForRatio,
} from "../shared/garment-spec.mjs";

const APP_ROOT = fileURLToPath(new URL("../", import.meta.url));
const START_DIR = process.cwd();
const HANDOFF_DIR = resolve(APP_ROOT, TMP_HANDOFFS_DIR);
const INLINE_RECEIPT_LIMIT = 256 * 1024;
const BACKENDS = ["webgpu", "wasm", "metal", "native", "cpu"];
const INTENT_PATCH_KEYS = new Set(["profile", "decisions", "lock"]);
const INTENT_DECISION_STATUSES = new Set(["confirmed", "deferred", "reopen"]);
const RESERVED_DECISION_IDS = new Set(["*", "all", "__proto__", "constructor", "prototype"]);
const AI_SOURCE_PATTERN = /^(?:ai(?:[\s_-].*)?|llm(?:[\s_-].*)?|model(?:[\s_-].*)?|auto(?:[\s_-].*)?|inferred|predicted|suggested|guessed|heuristic)$/i;
const SPEC_COMMANDS = new Set(["inspect", "intent", "intent-apply", "lock", "gate-check", "handoff"]);
const VALUE_OPTIONS = {
  doctor: [],
  atlas: ["search", "kind", "axis", "item", "fs", "piece", "measure", "settings", "pattern-out"],
  "sloper-3d": ["sloper", "fabric", "erp-tier", "grain-deg", "out", "glb-out", "mesh-out", "html-out"],
  health: ["url"],
  presets: ["group"],
  inspect: ["front", "back", "message", "url"],
  intent: ["front", "back", "locale"],
  "intent-apply": ["decisions", "out", "front", "back", "locale"],
  sweep: ["zone", "input", "piece", "op", "args", "fabric-tier", "mode", "out"],
  lock: ["zone", "ratio", "finished-cm", "paired-cm", "status", "mode", "backend", "precision-mm", "receipt", "out"],
  "gate-check": ["front", "back"],
  handoff: ["front", "back", "mode", "out", "url"],
  mcp: [],
};
const HELP = `Atelier Gate (Node 22+)

  atelier-gate doctor [--json]
  atelier-gate atlas [--search <text> --kind <kind> --axis <code> | --item <id> [--measure <json>] [--settings <json> --pattern-out <file>] | --fs <name> --piece <key>]
    [--list-pieces] [--settings <json>] [--pattern-out <path>] [--json]
  atelier-gate sloper-3d [--list [--erp-tier 4|3|2|1]] [--sloper <slug|title>] [--fabric <preset>]
    [--erp-tier 4|3|2|1|none|slight|medium|high] [--grain-deg 0|45]
    [--out <png>] [--glb-out <glb>] [--mesh-out <json>] [--html-out <html>] [--json]
  atelier-gate health [--url <origin>] [--json]
  atelier-gate presets [--group views|structure|macro|handoff] [--json]
  atelier-gate inspect <spec.json> [--front <path>] [--back <path>] [--message <text>] [--url <origin>] [--json]
  atelier-gate intent <spec.json> [--front <path>] [--back <path>] [--locale <zh-CN|en>] [--json]
  atelier-gate intent-apply <spec.json> --decisions <patch.json> [--front <path>] [--back <path>]
    [--locale <zh-CN|en>] [--out <updated-spec.json>] [--json]
  atelier-gate sweep [--zone <slug>] [--input <pattern-file> [--piece <name>] [--op auto|tube|drape|pleat|elastic]]
    --args <1.5,1.8,2.2,2.8> [--fabric-tier none|slight|medium|high|4|3|2|1]
    [--mode quick|gpu-5mm] [--auto-escalate] [--out <png>] [--json]
  atelier-gate lock <spec.json> --zone <slug> --ratio <num> [--finished-cm <num>] [--paired-cm <num>]
    [--status confirmed|guessed|conflict] [--mode quick|gpu-5mm] [--backend webgpu|wasm|metal|native|cpu]
    [--precision-mm <num>] [--receipt <png>] [--out <updated-spec.json>] [--json]
  atelier-gate gate-check <spec.json> [--front <path>] [--back <path>] [--json]
  atelier-gate handoff <spec.json> [--front <path>] [--back <path>] [--mode draft|final] [--out <zip>] [--url <origin>] [--json]
  atelier-gate mcp [--isolated]

Spec files contain a garment or an object with a garment field.
Exit codes  0 success · 2 blocked or invalid input · 3 runtime failure`;

const GATE_HINTS = {
  views: "Provide distinct front and back images and confirm the view pair.",
  color: "Set baseColorHex and confirm the color.",
  fabric: "Confirm the fabric SKU, elasticity, physics, structure, and feel.",
  trim: "Choose the neckline and edge finish and confirm the trim.",
  sleeve: "Choose the sleeve style and armhole ease and confirm the sleeve.",
  silhouette: "Choose and confirm the silhouette.",
  closure: "Choose and confirm the closure.",
  pattern: "Fill the required POMs and lock the base-size measurements.",
};
const LOCAL_CHECK_HINTS = {
  invalid_entry: "Replace the local check with a receipt object.",
  missing_zone: "Set the zone or remove the incomplete local check.",
  invalid_ratio: "Use a ratio from 0.4 to 6.0.",
  invalid_status: "Use confirmed or guessed for the local check.",
  invalid_mode: "Use quick or gpu-5mm mode.",
  invalid_finished_edge: "Enter the finished edge in centimeters between 0 and 500.",
  invalid_paired_edge: "Enter the paired edge in centimeters between 0 and 500.",
  seam_length_mismatch: `Match the finished and paired edges within ${LOCAL_CHECK_SEAM_TOLERANCE_CM} cm.`,
  elastic_requires_5mm: "Sweep the elastic cuff in gpu-5mm mode before confirming it.",
  unresolved_conflict: "Resolve the conflict before locking this zone.",
};

function validationError(error, message) {
  return Object.assign(new Error(message), { status: 400, reason: error });
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function optionPath(path) {
  return resolve(START_DIR, path);
}

async function loadSpec(filename) {
  const path = optionPath(filename);
  const text = await readFile(path, "utf8");
  let document;
  try {
    document = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw validationError("invalid_spec_json", `Could not parse ${path} as JSON.`);
  }
  const wrapped = isObject(document) && Object.hasOwn(document, "garment");
  const garment = wrapped ? document.garment : document;
  if (!isObject(garment)) throw validationError("invalid_spec", "The spec must contain a garment object.");
  return { path, document, garment, wrapped };
}

async function localTool(name, args) {
  process.env.ATELIER_GATE_ISOLATED = "1";
  process.chdir(APP_ROOT);
  return callMcpTool(name, args);
}

function originFor(url) {
  if (url === undefined) return null;
  try {
    const parsed = new URL(url);
    if (["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password &&
      parsed.pathname === "/" && !parsed.search && !parsed.hash) return parsed.origin;
  } catch {
    // Report a usage error with the same hint for every invalid origin.
  }
  throw validationError("invalid_url", "Pass an HTTP(S) origin to --url.");
}

function remoteRequest(origin, path, body) {
  const headers = { "X-Atelier-Dev": "1" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(new URL(path, origin), {
    method: body === undefined ? "GET" : "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
}

async function remoteJson(origin, path, body) {
  const response = await remoteRequest(origin, path, body);
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(new Error(result?.error || `HTTP ${response.status} from ${path}.`), { status: response.status });
  }
  if (!isObject(result)) throw new Error(`Expected a JSON object from ${path}.`);
  return result;
}

async function imageDataUrl(path) {
  const buffer = await readFile(path);
  const image = identifyRasterImage(buffer);
  if (!image) throw validationError("invalid_reference_image", `Expected a PNG, JPEG, or WebP image at ${path}.`);
  return `data:${image.mime};base64,${buffer.toString("base64")}`;
}

async function requestBody(spec, flags) {
  const body = { garment: spec.garment };
  for (const view of ["front", "back"]) {
    const field = `${view}ImageDataUrl`;
    if (flags[view] !== undefined) body[field] = await imageDataUrl(optionPath(flags[view]));
    else if (spec.wrapped && typeof spec.document[field] === "string") body[field] = spec.document[field];
  }
  if (spec.wrapped) {
    if (typeof spec.document.dxfImageDataUrl === "string") body.dxfImageDataUrl = spec.document.dxfImageDataUrl;
    if (typeof spec.document.locale === "string") body.locale = spec.document.locale;
  }
  return body;
}

async function evaluate(body, origin) {
  const result = origin
    ? await remoteJson(origin, "/api/evaluate", body)
    : await localTool("atelier_gate_evaluate", body);
  if (!GATE_ORDER.every(({ key }) => typeof result.gates?.[key] === "number")) {
    throw new Error("The evaluation did not report all eight gate scores.");
  }
  return result;
}

function gateBlockers(evaluation) {
  const conflicts = (evaluation.clarification?.contradictions ?? []).filter((issue) => issue.kind === "conflict");
  const blockers = GATE_ORDER.filter(({ key }) => !isGatePassed(evaluation.gates[key]))
    .map(({ key }) => ({ gate: key, score: evaluation.gates[key], hint: GATE_HINTS[key] }));
  blockers.push(...conflicts.map(({ id, gate, title }) => ({ gate, reason: id, hint: title })));
  return { blockers, conflicts };
}

function recommendedSweeps(garment) {
  const spec = garment.garmentSpec;
  const checks = Array.isArray(spec?.localChecks) ? spec.localChecks : [];
  const zones = new Set(checks.filter((check) => check?.status !== "confirmed" || !validateLocalCheck(check).ok)
    .map((check) => check?.zone));
  if (["bell_flare", "bishop_puff", "dolman"].includes(garment.sleeveCut)) zones.add("flare-sleeve");
  if (garment.cuffFinish === "elastic_gather" || spec?.feel?.cuffContractionRatio < 1) zones.add("elastic-cuff");
  if (/pleat|ruffle/.test(garment.neckline ?? "")) zones.add("pleated-collar");
  if (garment.ruchingStyle && garment.ruchingStyle !== "smooth") zones.add("local-pleat");
  if (garment.silhouette === "draped" || garment.hemOcclusion === "tucked_estimate") zones.add("hem-drape");
  if (!zones.size && !checks.length) zones.add("hem-drape");
  for (const check of checks) {
    if (check?.status === "confirmed" && validateLocalCheck(check).ok) zones.delete(check.zone);
  }
  const tier = spec?.fabric?.elasticityTier;
  const fabricFlag = ["none", "slight", "medium", "high"].includes(tier) ? ` --fabric-tier ${tier}` : "";
  return Array.from(zones).filter((zone) => Object.hasOwn(LOCAL_CHECK_ZONE_PRESETS, zone)).map((zone) => {
    const { sweeps, requires5mm } = LOCAL_CHECK_ZONE_PRESETS[zone];
    const mode = requires5mm ? "gpu-5mm" : "quick";
    return { zone, mode, args: sweeps, command: `atelier-gate sweep --zone ${zone} --args ${sweeps.join(",")} --mode ${mode}${fabricFlag} --json` };
  });
}

function hasDesignIntent(garment) {
  return garment?.designIntent !== undefined && garment?.designIntent !== null;
}

function isDesignIntentLocked(intent) {
  return intent?.locked === true && intent?.ready === true;
}

function garmentWithViews(body) {
  const garment = body.garment;
  const frontImage = body.frontImageDataUrl ?? garment.frontImage;
  const rawBack = body.backImageDataUrl ?? garment.backImage;
  const backImage = frontImage && rawBack && frontImage === rawBack ? undefined : rawBack;
  if (frontImage === garment.frontImage && backImage === garment.backImage) return garment;
  const merged = { ...garment };
  if (frontImage !== undefined) merged.frontImage = frontImage;
  if (backImage !== undefined) merged.backImage = backImage;
  else delete merged.backImage;
  return merged;
}

function validateIntentPatch(patch) {
  if (!isObject(patch)) {
    throw validationError("invalid_intent_patch", "The decisions patch must be a JSON object.");
  }
  const keys = Object.keys(patch);
  if (!keys.length) {
    throw validationError("empty_intent_patch", "Provide profile, decisions, or lock in the patch JSON.");
  }
  for (const key of keys) {
    if (!INTENT_PATCH_KEYS.has(key)) {
      throw validationError("invalid_intent_patch", `Unsupported patch field "${key}". Only explicit profile, decisions, and lock fields are allowed.`);
    }
  }
  if (patch.profile !== undefined && !isObject(patch.profile)) {
    throw validationError("invalid_intent_patch", "patch.profile must be an object.");
  }
  if (patch.lock !== undefined && typeof patch.lock !== "boolean") {
    throw validationError("invalid_intent_patch", "patch.lock must be a boolean.");
  }
  if (patch.decisions !== undefined) {
    if (!isObject(patch.decisions)) {
      throw validationError("invalid_intent_patch", "patch.decisions must be an object mapping item ids to explicit decisions.");
    }
    for (const [id, entry] of Object.entries(patch.decisions)) {
      if (!id.trim() || RESERVED_DECISION_IDS.has(id.trim().toLowerCase())) {
        throw validationError("batch_confirm_forbidden", `Decision key "${id}" is forbidden; specify each item id explicitly.`);
      }
      if (!isObject(entry)) {
        throw validationError("invalid_intent_patch", `Decision for "${id}" must be an object.`);
      }
      if (typeof entry.status !== "string" || !INTENT_DECISION_STATUSES.has(entry.status)) {
        throw validationError("invalid_intent_patch", `Decision "${id}" status must be confirmed, deferred, or reopen.`);
      }
      if (entry.status === "confirmed" && typeof entry.source === "string" && AI_SOURCE_PATTERN.test(entry.source.trim())) {
        throw validationError("ai_source_forbidden", `Decision "${id}" cannot confirm an item with AI or inferred source "${entry.source}".`);
      }
    }
  }
  return patch;
}

async function loadIntentPatch(filename) {
  if (typeof filename !== "string" || !filename.trim()) {
    throw validationError("missing_decisions", "Pass a patch JSON file to --decisions.");
  }
  const path = optionPath(filename);
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (["ENOENT", "EISDIR", "ENOTDIR"].includes(error.code)) {
      throw validationError("invalid_decisions_file", `Could not read decisions file ${path}.`);
    }
    throw error;
  }
  let patch;
  try {
    patch = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw validationError("invalid_decisions_json", `Could not parse ${path} as JSON.`);
  }
  return validateIntentPatch(patch);
}

function checkReadiness(garment, evaluation, locale = "zh-CN") {
  const spec = garment.garmentSpec;
  const fabricReady = hasReadyV2Fabric(spec);
  const measurementsLocked = hasLockedV2Measurements(spec);
  const localChecksValid = hasValidLocalChecks(spec?.localChecks);
  const localChecks = Array.isArray(spec?.localChecks) ? spec.localChecks.map((check, index) => ({
    index, zone: check?.zone ?? null, ...validateLocalCheck(check),
  })) : [];
  const { blockers, conflicts } = gateBlockers(evaluation);
  if (!fabricReady) blockers.push({ reason: "fabric_not_ready", hint: GATE_HINTS.fabric });
  if (!measurementsLocked) blockers.push({ reason: "measurements_not_locked", hint: GATE_HINTS.pattern });
  if (!localChecksValid && !Array.isArray(spec?.localChecks)) {
    blockers.push({ reason: "invalid_local_checks", hint: "Store localChecks as an array of receipt objects." });
  }
  for (const check of localChecks) {
    if (!check.ok) blockers.push({ zone: check.zone, reason: check.reason, hint: LOCAL_CHECK_HINTS[check.reason] });
  }
  const designIntentRequired = hasDesignIntent(garment);
  const intent = buildDesignIntent(garment, locale);
  const designIntentLocked = isDesignIntentLocked(intent);
  if (designIntentRequired && !designIntentLocked) {
    blockers.push({
      reason: "design_intent_not_locked",
      pending: intent.pending,
      hint: "Resolve pending design intent items and explicitly lock the design intent before sealing.",
    });
  }
  const readyToSeal = blockers.length === 0;
  return {
    ok: readyToSeal, readyToSeal, gates: evaluation.gates, nextElement: evaluation.nextElement,
    fabricReady, measurementsLocked, localChecksValid, localChecks,
    designIntentRequired, designIntentLocked: designIntentRequired ? designIntentLocked : null, intent,
    conflicts, blockers,
  };
}

function numericOption(flags, name) {
  if (flags[name] === undefined) return undefined;
  const value = Number(flags[name]);
  if (!flags[name].trim() || !Number.isFinite(value)) {
    throw validationError("invalid_number", `--${name} requires a finite number.`);
  }
  return value;
}

async function writeAtomically(path, contents) {
  const existing = await stat(path).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  const dir = await mkdtemp(join(dirname(path), ".atelier-gate-write-"));
  const pending = join(dir, "output");
  try {
    await writeFile(pending, contents, { mode: existing ? existing.mode & 0o777 : 0o666 });
    await rename(pending, path);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function lock(spec, flags) {
  const garmentSpec = spec.garment.garmentSpec ?? { schemaVersion: 2 };
  if (!isObject(garmentSpec) || ![undefined, 2].includes(garmentSpec.schemaVersion)) {
    throw validationError("invalid_garment_spec", "Lock checks on a version 2 garment spec.");
  }
  const checks = garmentSpec.localChecks ?? [];
  if (!Array.isArray(checks) || (garmentSpec.feel != null && !isObject(garmentSpec.feel))) {
    throw validationError("invalid_garment_spec", "Store localChecks as an array and feel as an object.");
  }
  const zone = flags.zone?.trim();
  const prior = checks.find((row) => row?.zone === zone);
  const ratio = numericOption(flags, "ratio");
  const mode = flags.mode ?? "quick";
  const backend = flags.backend ?? (mode === "quick" ? "cpu" : undefined);
  if (backend !== undefined && !BACKENDS.includes(backend)) {
    throw validationError("invalid_backend", `Use one of ${BACKENDS.join(", ")} for --backend.`);
  }
  const precisionMm = numericOption(flags, "precision-mm") ?? (mode === "gpu-5mm" ? 5 : 15);
  if (precisionMm <= 0) throw validationError("invalid_precision_mm", "--precision-mm must be positive.");
  const check = {
    id: prior?.id ?? `local-${zone}-${Date.now()}`,
    zone,
    ratio,
    finishedEdgeCm: numericOption(flags, "finished-cm"),
    pairedEdgeCm: numericOption(flags, "paired-cm"),
    status: flags.status ?? "confirmed",
    mode,
    backend,
    precisionMm,
    fabricTier: garmentSpec.fabric?.elasticityTier,
    verifiedAt: new Date().toISOString(),
  };
  const validation = validateLocalCheck(check);
  if (!validation.ok) {
    return { ok: false, error: validation.reason, validation, hint: LOCAL_CHECK_HINTS[validation.reason] };
  }
  if (flags.receipt !== undefined) {
    const receiptPath = optionPath(flags.receipt);
    const receipt = await readLocalCheckPng(receiptPath);
    if (!receipt) throw validationError("invalid_receipt_png", "Pass a readable, regular PNG file to --receipt.");
    check.receiptPath = receiptPath;
    check.receiptSha256 = sha256Hex(receipt.buffer);
    if (receipt.buffer.length <= INLINE_RECEIPT_LIMIT) {
      check.receiptImageDataUrl = `data:image/png;base64,${receipt.buffer.toString("base64")}`;
    }
  }
  const feel = { ...garmentSpec.feel };
  if (zone === "elastic-cuff") {
    const contraction = Number(Math.max(0.45, 1 / Math.max(1, ratio)).toFixed(2));
    feel.cuffContractionRatio = contraction;
    feel.cuffElasticTier = contraction <= 0.76 ? "tight_balloon" : contraction <= 0.92 ? "soft_gather" : "loose";
    feel.customCuffVerified = true;
  } else {
    feel.fullnessRatio = ratio;
    feel.volumeTier = volumeTierForRatio(ratio);
    feel.flareExpansionCm = Math.round(Math.max(0, (ratio - 1) * 24));
    feel.customFullnessVerified = true;
  }
  const updated = checks.filter((row) => row === prior || row?.zone !== zone);
  if (prior) updated[updated.indexOf(prior)] = check;
  else updated.push(check);
  const garment = { ...spec.garment, garmentSpec: { ...garmentSpec, schemaVersion: 2, feel, localChecks: updated } };
  const document = spec.wrapped ? { ...spec.document, garment } : garment;
  const outPath = flags.out === undefined ? spec.path : optionPath(flags.out);
  await writeAtomically(outPath, `${JSON.stringify(document, null, 2)}\n`);
  const { receiptImageDataUrl, ...receipt } = check;
  return { ok: true, outPath, check: receipt, receiptEmbedded: Boolean(receiptImageDataUrl), validation, feel };
}

async function intentInspect(spec, flags) {
  const body = await requestBody(spec, flags);
  const locale = flags.locale ?? body.locale ?? "zh-CN";
  const intent = buildDesignIntent(garmentWithViews(body), locale);
  return { ok: true, ...intent };
}

async function intentApply(spec, flags) {
  const patch = await loadIntentPatch(flags.decisions);
  if (flags.out !== undefined && !flags.out.trim()) {
    throw validationError("invalid_out", "--out requires a file path.");
  }
  const body = await requestBody(spec, flags);
  const locale = flags.locale ?? body.locale ?? "zh-CN";
  const inputGarment = garmentWithViews(body);
  let updatedGarment;
  try {
    updatedGarment = applyDesignIntent(inputGarment, patch);
  } catch (error) {
    throw validationError(
      error?.reason ?? "invalid_intent_patch",
      error instanceof Error ? error.message : String(error),
    );
  }
  if (!isObject(updatedGarment)) {
    throw new Error("applyDesignIntent did not return a garment object.");
  }
  let savedGarment = updatedGarment;
  let document;
  if (spec.wrapped) {
    savedGarment = { ...updatedGarment };
    if (spec.garment.frontImage === undefined && body.frontImageDataUrl && savedGarment.frontImage === body.frontImageDataUrl) {
      delete savedGarment.frontImage;
    }
    if (spec.garment.backImage === undefined && body.backImageDataUrl && savedGarment.backImage === body.backImageDataUrl) {
      delete savedGarment.backImage;
    }
    document = {
      ...spec.document,
      ...(flags.front !== undefined ? { frontImageDataUrl: body.frontImageDataUrl } : {}),
      ...(flags.back !== undefined ? { backImageDataUrl: body.backImageDataUrl } : {}),
      garment: savedGarment,
    };
  } else {
    document = savedGarment;
  }
  const outPath = flags.out === undefined ? spec.path : optionPath(flags.out);
  await writeAtomically(outPath, `${JSON.stringify(document, null, 2)}\n`);
  const intent = buildDesignIntent(garmentWithViews({ ...body, garment: savedGarment }), locale);
  return { ok: true, outPath, intent };
}

async function handoff(body, spec, flags, origin) {
  const mode = flags.mode ?? "final";
  if (!["draft", "final"].includes(mode)) throw validationError("invalid_handoff_mode", "Use draft or final for --mode.");
  if (mode === "final" && hasDesignIntent(body.garment)) {
    const intent = buildDesignIntent(garmentWithViews(body), body.locale ?? "zh-CN");
    if (!isDesignIntentLocked(intent)) {
      throw validationError(
        "design_intent_not_locked",
        "Resolve pending design intent items and explicitly lock the design intent before final handoff.",
      );
    }
  }
  const garmentSpec = body.garment.garmentSpec;
  if (Array.isArray(garmentSpec?.localChecks)) {
    const localChecks = await Promise.all(garmentSpec.localChecks.map(async (check) => {
      if (typeof check?.receiptPath !== "string" || !check.receiptPath) return check;
      const path = resolve(dirname(spec.path), check.receiptPath);
      if (!origin) return { ...check, receiptPath: path };
      const { receiptPath, ...portable } = check;
      if (!portable.receiptImageDataUrl) {
        const receipt = await readLocalCheckPng(path);
        if (receipt) portable.receiptImageDataUrl = `data:image/png;base64,${receipt.buffer.toString("base64")}`;
      }
      return portable;
    }));
    body.garment = { ...body.garment, garmentSpec: { ...garmentSpec, localChecks } };
  }
  const evaluation = (spec.wrapped ? spec.document.evaluation : undefined) ??
    (mode === "final" && body.garment.humanApproved === true ? await evaluate(body, origin) : undefined);
  const payload = { ...body, mode, evaluation };
  const pack = origin
    ? await remoteJson(origin, "/api/export-handoff-pack", payload)
    : await localTool("atelier_gate_export_handoff_pack", payload);
  if (typeof pack.packId !== "string" || !/^[a-zA-Z0-9_-]+$/.test(pack.packId)) {
    throw new Error("The handoff export did not return a valid packId.");
  }
  const { zipBase64, galleryHtml, garmentSpec: exportedSpec, ...metadata } = pack;
  const zipPath = origin ? undefined : join(HANDOFF_DIR, pack.packId, "handoff.zip");
  if (flags.out === undefined) return { ok: true, ...metadata, zipPath };

  let archive;
  if (zipBase64) {
    archive = Buffer.from(zipBase64, "base64");
  } else if (origin) {
    const response = await remoteRequest(origin, `/api/handoff/${pack.packId}/download.zip`);
    if (!response.ok) throw new Error(`Could not download the handoff ZIP (HTTP ${response.status}).`);
    archive = Buffer.from(await response.arrayBuffer());
  } else {
    archive = await readFile(zipPath);
  }
  if (archive.subarray(0, 4).toString("hex") !== "504b0304" ||
    (Number.isFinite(pack.zipBytes) && archive.length !== pack.zipBytes)) {
    throw new Error("The handoff ZIP is invalid or incomplete.");
  }
  const outPath = optionPath(flags.out);
  await writeAtomically(outPath, archive);
  return { ok: true, ...metadata, zipPath, outPath };
}

async function main(argv) {
  const [command, ...args] = argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    console.log(HELP);
    return;
  }
  if (!Object.hasOwn(VALUE_OPTIONS, command)) throw validationError("unknown_command", "Use atelier-gate --help.");
  const options = Object.fromEntries(VALUE_OPTIONS[command].map((name) => [name, { type: "string" }]));
  options.json = { type: "boolean" };
  options.help = { type: "boolean", short: "h" };
  if (command === "atlas") options["list-pieces"] = { type: "boolean" };
  if (command === "sloper-3d") options.list = { type: "boolean" };
  if (command === "sweep") options["auto-escalate"] = { type: "boolean" };
  if (command === "mcp") options.isolated = { type: "boolean" };
  let parsed;
  try {
    parsed = parseArgs({ args, options, allowPositionals: true });
  } catch (error) {
    throw validationError("invalid_args", error.message);
  }
  const { values: flags, positionals } = parsed;
  if (flags.help) {
    console.log(HELP);
    return;
  }
  if (positionals.length !== Number(SPEC_COMMANDS.has(command))) {
    throw validationError("invalid_args", SPEC_COMMANDS.has(command) ? "Provide one <spec.json> path." : "This command has no positional arguments.");
  }
  if (Number(process.versions.node.split(".")[0]) < 22) throw new Error("Node.js 22 or newer is required.");

  const origin = originFor(flags.url);
  const spec = positionals.length ? await loadSpec(positionals[0]) : null;
  let result;
  let failCode = 2;
  switch (command) {
    case "doctor": {
      const health = await localTool("atelier_gate_health");
      const checkGarment = await probeCheckGarment().catch((error) => ({
        ok: false, error: "check_garment_failed", hint: error.message,
      }));
      result = { ok: health.ok && checkGarment.ok, node: process.version, handlers: MCP_TOOLS.map(({ name }) => name), health, checkGarment };
      failCode = 3;
      break;
    }
    case "health":
      result = origin ? await remoteJson(origin, "/api/health") : await localTool("atelier_gate_health");
      if (typeof result.ok !== "boolean") throw new Error("The health handler did not return a boolean ok field.");
      failCode = 3;
      break;
    case "presets":
      if (flags.group !== undefined && !["views", "structure", "macro", "handoff"].includes(flags.group)) {
        throw validationError("invalid_preset_group", "Use views, structure, macro, or handoff for --group.");
      }
      result = await localTool("atelier_gate_list_presets", { group: flags.group });
      break;
    case "inspect": {
      const body = await requestBody(spec, flags);
      const evaluation = await evaluate({ ...body, message: flags.message }, origin);
      const { blockers, conflicts } = gateBlockers(evaluation);
      result = {
        ...evaluation, ok: blockers.length === 0, blockers, conflicts,
        blindSpots: evaluation.clarification?.visualDoubts ?? [],
        recommendedSweeps: recommendedSweeps(spec.garment),
        intent: buildDesignIntent(garmentWithViews(body), body.locale ?? "zh-CN"),
      };
      break;
    }
    case "intent":
      result = await intentInspect(spec, flags);
      break;
    case "intent-apply":
      result = await intentApply(spec, flags);
      break;
    case "atlas": {
      const params = Object.entries(flags).filter(([key]) => key !== "json")
        .map(([key, value]) => value === true ? `--${key}` : `--${key}=${value}`);
      try {
        const response = await execCheckGarment(params.length ? params : ["--atlas"]);
        if (!response) throw new Error("Install check-garment 0.7+ locally.");
        result = { ok: true, ...response.data };
      } catch (error) {
        if (error.code === 2) throw validationError("invalid_atlas_request", error.stderr.trim());
        throw error;
      }
      break;
    }
    case "sloper-3d": {
      const pathFlags = new Set(["out", "glb-out", "mesh-out", "html-out"]);
      const params = ["sloper-3d"];
      for (const [key, value] of Object.entries(flags)) {
        if (key === "json" || key === "help" || value === undefined) continue;
        if (value === true) params.push(`--${key}`);
        else params.push(`--${key}=${pathFlags.has(key) ? optionPath(value) : value}`);
      }
      if (params.length === 1) params.push("--list");
      try {
        const response = await execCheckGarment(params);
        if (!response) throw new Error("Install check-garment 0.9+ with sloper-3d locally.");
        result = { ok: true, ...response.data };
      } catch (error) {
        if (error.code === 2) throw validationError("invalid_sloper3d_request", error.stderr.trim());
        throw error;
      }
      break;
    }
    case "sweep":
      result = await callMcpTool("atelier_gate_local_3d_check", {
        zone: flags.zone, input: flags.input, piece: flags.piece, op: flags.op, args: flags.args,
        fabricTier: flags["fabric-tier"], mode: flags.mode, out: flags.out, autoEscalate: flags["auto-escalate"],
      });
      if (["check_garment_unavailable", "check_garment_failed"].includes(result.error)) failCode = 3;
      break;
    case "lock":
      result = await lock(spec, flags);
      break;
    case "gate-check": {
      const body = await requestBody(spec, flags);
      result = checkReadiness(garmentWithViews(body), await evaluate(body, null), body.locale ?? "zh-CN");
      break;
    }
    case "handoff":
      result = await handoff(await requestBody(spec, flags), spec, flags, origin);
      break;
    case "mcp":
      await import("../mcp/server.mjs");
      return;
  }
  console.log(flags.json ? JSON.stringify(result, null, 2) : inspect(result, { depth: null, colors: process.stdout.isTTY }));
  process.exitCode = result.ok === false ? failCode : 0;
}

const argv = process.argv.slice(2);
main(argv).catch((error) => {
  const validation = [400, 409, 413, 422].includes(error.status);
  const result = { ok: false, error: error.reason ?? (validation ? "request_blocked" : "runtime_error"), message: error.message };
  if (argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
  else console.error(result.message);
  process.exitCode = validation ? 2 : 3;
});
