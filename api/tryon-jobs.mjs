import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import {
  callCodexImageGeneration,
  readJsonBody,
  resolvePiCodexOAuth,
  resolveRequestLocale,
  resolveSampleImageDataUrl,
  setCors,
} from "../server/core.mjs";
import { identifyRasterImage, resolveReferenceViews } from "../server/images.mjs";
import { isIsolatedRuntime } from "../server/runtime.mjs";
import { verifyGraphLineagePayload } from "../shared/graph-lineage.mjs";

const TRYON_JOBS_ROOT = "/tmp/atelier-tryon-jobs";
const SAFE_JOB_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const MAX_IN_MEMORY_JOBS = 200;
const SLOPER_3D_TIMEOUT_MS = 30_000;
const CHECK_GARMENT_CANDIDATES = [
  join(homedir(), ".local", "bin", "check-garment"),
  "check-garment",
];

const ARTIFACT_CONTENT_TYPES = Object.freeze({
  "sloper.png": "image/png",
  "sloper.glb": "model/gltf-binary",
  "tryon-front.jpg": "image/jpeg",
  "tryon-front.png": "image/png",
  "metrics.json": "application/json",
});

const VALID_SLOPERS = new Set([
  "bella",
  "breanna",
  "teagan",
  "sophie",
  "sasha",
  "sarah",
  "sandy",
  "titan",
  "simone",
  "jaeger",
]);

const VALID_FABRIC_PRESETS = new Set([
  "01_chiffon_sheer",
  "02_satin_charmeuse",
  "03_cotton_poplin_shirt",
  "04_woven_stretch_4way",
  "05_linen_slub_crisp",
  "06_woven_twill_suiting",
  "07_denim_heavy",
  "08_wool_tweed_coat",
  "09_knit_jersey_tee",
  "10_knit_nylon_spandex",
  "11_knit_rib_2x2",
  "12_knit_scuba_interlock",
  "13_knit_fleece_heavy",
  "14_velvet_suede_plush",
  "15_pu_lace_specialty",
]);

const FABRIC_TO_PRESET = Object.freeze({
  chiffon: "01_chiffon_sheer",
  satin: "02_satin_charmeuse",
  poplin: "03_cotton_poplin_shirt",
  twill: "06_woven_twill_suiting",
  denim: "07_denim_heavy",
  jersey: "09_knit_jersey_tee",
  rib_knit: "11_knit_rib_2x2",
  heavy_knit: "13_knit_fleece_heavy",
  french_terry: "13_knit_fleece_heavy",
  lace_mesh: "15_pu_lace_specialty",
});

const STRETCH_TIER_TO_ERP = Object.freeze({
  none: "4",
  slight: "3",
  medium: "2",
  high: "1",
  "4": "4",
  "3": "3",
  "2": "2",
  "1": "1",
});

const ERP_STRETCH_LABEL = Object.freeze({
  "4": "non-stretch (ERP tier 4)",
  "3": "slight stretch (ERP tier 3)",
  "2": "medium stretch (ERP tier 2)",
  "1": "high stretch (ERP tier 1)",
});

const TRYON_CONTROL_CLAUSES = Object.freeze({
  silhouette: "Preserve the exact garment silhouette and proportions.",
  fabric_drape: "Preserve the exact fabric drape, weight, texture, and sheen.",
  craft_details: "Preserve the exact neckline, sleeves, seams, closures, and construction finishes.",
  color: "Preserve the exact base color and finish without color shift.",
  fit_ease: "Preserve the approved fit, size proportions, and ease at each measured point.",
});

const TERMINAL_STAGES = new Set(["ready", "failed", "cancelled"]);

const jobsMap = new Map();
const runtimeMap = new Map();
const persistChains = new Map();

export function buildTryOnControlDirectives({ controlLocks, controlNote, avoidNote } = {}) {
  const locks = Array.isArray(controlLocks)
    ? [...new Set(controlLocks.filter((lock) => typeof lock === "string" && Object.hasOwn(TRYON_CONTROL_CLAUSES, lock)))]
    : Object.keys(TRYON_CONTROL_CLAUSES);
  const note = typeof controlNote === "string" ? controlNote.trim().slice(0, 320).trimEnd() : "";
  const avoid = typeof avoidNote === "string" ? avoidNote.trim().slice(0, 240).trimEnd() : "";
  const clauses = locks.map((lock) => TRYON_CONTROL_CLAUSES[lock]);
  if (note) clauses.push(`Director note: ${note}${note.endsWith(".") ? "" : "."}`);
  if (avoid) clauses.push(`Strictly avoid: ${avoid}${avoid.endsWith(".") ? "" : "."}`);
  return { controlLocks: locks, controlNote: note, avoidNote: avoid, directiveText: clauses.join(" ") };
}

function getQuery(req) {
  if (req?.query && typeof req.query === "object") return req.query;
  try {
    const parsed = new URL(req?.url || "/", "http://localhost");
    return Object.fromEntries(parsed.searchParams.entries());
  } catch {
    return {};
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sanitizeJobId(raw) {
  if (typeof raw !== "string") return null;
  return SAFE_JOB_ID_RE.test(raw) ? raw : null;
}

function generateJobId() {
  return `tryon_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
}

function jobDirFor(safeJobId) {
  return join(TRYON_JOBS_ROOT, safeJobId);
}

function artifactUrlFor(jobId, filename) {
  return `/api/tryon-artifact?id=${encodeURIComponent(jobId)}&file=${encodeURIComponent(filename)}`;
}

function cloneJob(job) {
  const { appliedControls, controlManifest } = job;
  return {
    ...job,
    inputCardIds: Array.isArray(job.inputCardIds) ? [...job.inputCardIds] : [],
    ...(job.metrics ? { metrics: { ...job.metrics } } : {}),
    ...(appliedControls ? { appliedControls: { ...appliedControls, controlLocks: [...appliedControls.controlLocks] } } : {}),
    ...(controlManifest ? { controlManifest: { ...controlManifest } } : {}),
  };
}

function pruneInMemoryJobs() {
  if (jobsMap.size <= MAX_IN_MEMORY_JOBS) return;
  for (const [id, job] of jobsMap.entries()) {
    if (jobsMap.size <= MAX_IN_MEMORY_JOBS) break;
    if (TERMINAL_STAGES.has(job.stage) && !runtimeMap.has(id)) {
      jobsMap.delete(id);
    }
  }
}

function persistJobState(job) {
  const safeId = sanitizeJobId(job?.jobId);
  if (!safeId) return Promise.resolve();
  const prev = persistChains.get(safeId) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const latest = jobsMap.get(safeId) || job;
      const dir = jobDirFor(safeId);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "job.json"), `${JSON.stringify(latest, null, 2)}\n`, "utf8");
    });
  persistChains.set(safeId, next);
  next.finally(() => {
    if (persistChains.get(safeId) === next) {
      persistChains.delete(safeId);
    }
  });
  return next;
}

async function loadJob(safeJobId) {
  const live = jobsMap.get(safeJobId);
  if (live) return live;
  try {
    const raw = await readFile(join(jobDirFor(safeJobId), "job.json"), "utf8");
    const parsed = JSON.parse(raw);
    if (isPlainObject(parsed) && sanitizeJobId(parsed.jobId) === safeJobId) {
      jobsMap.set(safeJobId, parsed);
      pruneInMemoryJobs();
      return parsed;
    }
  } catch {
    // Missing or unreadable persisted state
  }
  return null;
}

function resolveSloperId(rawSloperId, garment) {
  if (typeof rawSloperId === "string") {
    const candidate = rawSloperId.trim().toLowerCase();
    if (VALID_SLOPERS.has(candidate)) return candidate;
  }
  if (garment?.scopeTarget === "bottom_only") return "sarah";
  if (garment?.scopeTarget === "dress_only") {
    if (
      garment.silhouette === "draped" ||
      ["maxi", "midi", "high_slit"].includes(garment.garmentLength)
    ) {
      return "sophie";
    }
    return "sasha";
  }
  if (["jersey", "rib_knit", "heavy_knit", "french_terry"].includes(garment?.fabric)) {
    return "teagan";
  }
  if (garment?.sleeveStyle === "sleeveless") return "bella";
  return "breanna";
}

function resolveFabricPresetId(rawPresetId, garment) {
  const candidates = [
    rawPresetId,
    garment?.garmentSpec?.fabric?.company?.physicsPresetId,
    garment?.garmentSpec?.fabricDrapeCompare?.selectedPresetId,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && VALID_FABRIC_PRESETS.has(candidate.trim())) {
      return candidate.trim();
    }
  }
  if (typeof garment?.fabric === "string" && Object.hasOwn(FABRIC_TO_PRESET, garment.fabric)) {
    return FABRIC_TO_PRESET[garment.fabric];
  }
  return "09_knit_jersey_tee";
}

function resolveErpStretchTier(rawStretchTier, garment) {
  const directKey = String(rawStretchTier ?? "").trim().toLowerCase();
  if (Object.hasOwn(STRETCH_TIER_TO_ERP, directKey)) {
    return STRETCH_TIER_TO_ERP[directKey];
  }
  const specTier = String(garment?.garmentSpec?.fabric?.elasticityTier ?? "").trim().toLowerCase();
  if (Object.hasOwn(STRETCH_TIER_TO_ERP, specTier)) {
    return STRETCH_TIER_TO_ERP[specTier];
  }
  if (garment?.fabric === "jersey" || garment?.fabric === "rib_knit") return "1";
  if (garment?.fabric === "heavy_knit" || garment?.fabric === "french_terry") return "2";
  if (garment?.fabric === "lace_mesh") return "3";
  return "4";
}

function resolveGrainDeg(rawGrainDeg) {
  return Number(rawGrainDeg) === 45 ? 45 : 0;
}

function computeFallbackInputHash({
  garment,
  sloperId,
  fabricPresetId,
  grainDeg,
  erpStretchTier,
  inputCardIds,
  appliedControls,
  liveGraphHash,
}) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        garmentId: garment?.id ?? "",
        title: garment?.title ?? "",
        sloperId,
        fabricPresetId,
        grainDeg,
        erpStretchTier,
        inputCardIds,
        appliedControls,
        liveGraphHash,
        fabric: garment?.fabric ?? null,
        lining: garment?.lining ?? null,
        silhouette: garment?.silhouette ?? null,
        closure: garment?.closure ?? null,
        sizeBase: garment?.sizeBase ?? null,
      }),
    )
    .digest("hex")
    .slice(0, 16);
}

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function buildUpstreamSummary({
  garment,
  sloperId,
  fabricPresetId,
  erpStretchTier,
  grainDeg,
  hasFront,
  hasBack,
  directiveText,
}) {
  const spec = isPlainObject(garment?.garmentSpec) ? garment.garmentSpec : null;
  const lines = [];

  lines.push(
    `Garment: ${garment?.title || "Atelier Garment"} (sloper: ${sloperId}, scope: ${garment?.scopeTarget || "top_only"}).`,
  );

  if (garment?.baseColorHex || garment?.baseColorName) {
    const colorParts = [garment.baseColorName, garment.baseColorHex, garment.surfaceFinish]
      .filter(Boolean)
      .join(" / ");
    lines.push(`Base color & finish: ${colorParts}.`);
  }

  const fabricDetails = [
    `preset=${fabricPresetId}`,
    garment?.fabric ? `class=${garment.fabric}` : null,
    spec?.fabric?.name?.en || spec?.fabric?.name?.["zh-CN"]
      ? `swatch=${spec.fabric.name.en || spec.fabric.name["zh-CN"]}`
      : null,
    spec?.fabric?.company?.composition ? `composition=${spec.fabric.company.composition}` : null,
    spec?.fabric?.physics?.gsm || garment?.gsmWeight
      ? `weight=${spec?.fabric?.physics?.gsm || garment.gsmWeight}gsm`
      : null,
    `stretch=${ERP_STRETCH_LABEL[erpStretchTier] || `ERP tier ${erpStretchTier}`}`,
    `grain=${grainDeg}deg (${grainDeg === 45 ? "bias cut" : "straight grain"})`,
  ].filter(Boolean);
  lines.push(`Selected fabric: ${fabricDetails.join(", ")}.`);

  const liningDetails = [
    garment?.lining ? `lining=${garment.lining}` : null,
    garment?.surfaceSplicing && garment.surfaceSplicing !== "solid_uniform"
      ? `splicing=${garment.surfaceSplicing}`
      : null,
    typeof garment?.sheerOpacity === "number" && garment.sheerOpacity > 0
      ? `sheerOpacity=${Math.round(garment.sheerOpacity)}%`
      : null,
  ].filter(Boolean);
  if (liningDetails.length > 0) {
    lines.push(`Lining & opacity: ${liningDetails.join(", ")}.`);
  }

  const volumeParts = [
    garment?.silhouette ? `silhouette=${garment.silhouette}` : null,
    garment?.garmentLength ? `length=${garment.garmentLength}` : null,
    garment?.hemOcclusion ? `hem=${garment.hemOcclusion}` : null,
    spec?.feel?.volumeTier ? `volumeTier=${spec.feel.volumeTier}` : null,
    typeof spec?.feel?.fullnessRatio === "number"
      ? `fullnessRatio=${spec.feel.fullnessRatio}x`
      : null,
    typeof spec?.feel?.flareExpansionCm === "number" && spec.feel.flareExpansionCm > 0
      ? `flareExpansion=+${spec.feel.flareExpansionCm}cm`
      : null,
    spec?.feel?.cuffElasticTier ? `cuffElastic=${spec.feel.cuffElasticTier}` : null,
  ].filter(Boolean);
  if (Array.isArray(spec?.parametricDials) && spec.parametricDials.length > 0) {
    const dialList = spec.parametricDials
      .filter((d) => isPlainObject(d))
      .slice(0, 12)
      .map((d) => `${d.label || d.styleId}=${d.valueCm}cm (${d.status || "confirmed"})`);
    if (dialList.length > 0) {
      volumeParts.push(`lockedDials=[${dialList.join("; ")}]`);
    }
  }
  if (Array.isArray(spec?.localChecks) && spec.localChecks.length > 0) {
    const checkList = spec.localChecks
      .filter((c) => isPlainObject(c) && c.status === "confirmed")
      .slice(0, 8)
      .map((c) => `${c.zone}:${c.ratio}x`);
    if (checkList.length > 0) {
      volumeParts.push(`verified3dZones=[${checkList.join("; ")}]`);
    }
  }
  if (volumeParts.length > 0) {
    lines.push(`Selected silhouette & volume: ${volumeParts.join(", ")}.`);
  }

  const craftParts = [
    garment?.neckline ? `collar/neckline=${garment.neckline}` : null,
    garment?.edgeFinish ? `edge=${garment.edgeFinish}` : null,
    garment?.sleeveStyle ? `sleeve=${garment.sleeveStyle}` : null,
    garment?.sleeveCut && garment?.sleeveStyle !== "sleeveless" ? `sleeveCut=${garment.sleeveCut}` : null,
    garment?.cuffFinish && garment?.sleeveStyle !== "sleeveless" ? `cuff=${garment.cuffFinish}` : null,
    garment?.closure ? `closure=${garment.closure}` : null,
    garment?.closureLocation && garment?.closureLocation !== "none"
      ? `closureLocation=${garment.closureLocation}`
      : null,
    garment?.hardwareFinish && garment?.hardwareFinish !== "none"
      ? `hardware=${garment.hardwareFinish}`
      : null,
    garment?.hemFinish ? `hemFinish=${garment.hemFinish}` : null,
    garment?.ruchingStyle && garment.ruchingStyle !== "smooth"
      ? `folds=${garment.ruchingStyle}${garment.ruchingZone ? `@${garment.ruchingZone}` : ""}`
      : null,
  ].filter(Boolean);
  if (Array.isArray(spec?.localCrafts) && spec.localCrafts.length > 0) {
    const craftsList = spec.localCrafts
      .filter((cr) => isPlainObject(cr))
      .slice(0, 12)
      .map((cr) => `${cr.label || cr.id} (${cr.status || "confirmed"}${cr.notes ? `: ${cr.notes}` : ""})`);
    if (craftsList.length > 0) {
      craftParts.push(`confirmedCrafts=[${craftsList.join("; ")}]`);
    }
  }
  if (craftParts.length > 0) {
    lines.push(`Confirmed crafts & construction: ${craftParts.join(", ")}.`);
  }

  const baseSize = spec?.measurements?.baseSize || garment?.sizeBase || null;
  const pom = isPlainObject(spec?.measurements?.pom) ? spec.measurements.pom : null;
  const pomParts = pom
    ? ["chest", "waist", "hip", "length"]
        .filter((k) => typeof pom[k] === "number" && Number.isFinite(pom[k]))
        .map((k) => `${k}=${pom[k]}cm`)
    : [];
  const sizeParts = [
    baseSize ? `baseSize=${baseSize}` : null,
    garment?.avatarStandard ? `avatar=${garment.avatarStandard}` : null,
    spec?.measurements?.locked ? "measurements=locked" : null,
    pomParts.length > 0 ? `POM(${pomParts.join(", ")})` : null,
  ].filter(Boolean);
  if (sizeParts.length > 0) {
    lines.push(`Size & fit: ${sizeParts.join(", ")}.`);
  }

  lines.push(`Reference views attached: front=${hasFront ? "yes" : "no"}, back=${hasBack ? "yes" : "no"}.`);

  if (directiveText) lines.push(directiveText);

  return lines.join(" ");
}

function buildTryOnPrompt({ garment, upstreamSummary, metrics }) {
  const scopeGuard =
    garment?.scopeTarget === "top_only"
      ? "Keep the upper-body garment as a separate top with a visible hem and waist boundary."
      : garment?.scopeTarget === "dress_only"
        ? "Show the one-piece dress clearly from shoulder to hem without adding outerwear or distracting props."
        : garment?.scopeTarget === "full_set"
          ? "Strictly preserve the coordinated two-piece set separation shown in the reference photo."
          : "Keep the garment category shown in the attached reference photograph.";

  const drapeCue = metrics
    ? `Physical 3D drape reference: reflect natural gravity drop and hem sweep consistent with drape ratio ${metrics.drapeRatio.toFixed(2)}, ${metrics.foldCount} soft natural hem folds, and clean body clearance with zero awkward stiffness or distortion.`
    : "Reflect authentic fabric weight, drape gravity, and natural seam tension.";

  return [
    "Photorealistic full-length couture studio Try-On photograph on a neutral standing fashion fit model in an alabaster studio backdrop with soft even diffused lighting.",
    "Use the attached reference images and upstream decisions to preserve the garment identity. Follow the preservation and avoid requirements when applying the director note.",
    scopeGuard,
    upstreamSummary,
    drapeCue,
    "Hair neatly tied away from neckline and shoulders; remove jewelry, handbags, and studio clutter so every neckline, sleeve, closure, lining, and hem craft detail is clearly legible.",
    "Strictly zero text, zero labels, zero numbers, zero measurement lines, zero arrows, and zero watermarks.",
  ]
    .filter(Boolean)
    .join(" ");
}

function isAbortError(err, signal) {
  return Boolean(
    signal?.aborted ||
      err?.name === "AbortError" ||
      err?.code === "ABORT_ERR" ||
      (err?.killed && err?.signal === "SIGTERM"),
  );
}

function execFileTracked(executable, args, { timeout, maxBuffer, signal }, onSpawn) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = execFile(
      executable,
      args,
      { timeout, maxBuffer, signal },
      (error, stdout, stderr) => {
        onSpawn?.(null);
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          rejectPromise(error);
          return;
        }
        resolvePromise({ stdout, stderr });
      },
    );
    onSpawn?.(child);
  });
}

async function runCheckGarmentSloper3d({
  sloperId,
  fabricPresetId,
  erpStretchTier,
  grainDeg,
  sloperPngPath,
  sloperGlbPath,
  signal,
  onChild,
}) {
  if (process.env.VERCEL === "1") {
    return { available: false, reason: "vercel_serverless" };
  }
  const args = [
    "sloper-3d",
    "--sloper",
    sloperId,
    "--fabric",
    fabricPresetId,
    "--erp-tier",
    erpStretchTier,
    "--grain",
    String(grainDeg),
    "--out",
    sloperPngPath,
    "--glb-out",
    sloperGlbPath,
    "--json",
  ];

  for (const executable of CHECK_GARMENT_CANDIDATES) {
    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }
    try {
      const { stdout } = await execFileTracked(
        executable,
        args,
        {
          timeout: SLOPER_3D_TIMEOUT_MS,
          maxBuffer: 4 * 1024 * 1024,
          signal,
        },
        onChild,
      );
      const parsed = JSON.parse(String(stdout || "").trim());
      if (!isPlainObject(parsed)) {
        throw new Error("check-garment sloper-3d returned non-object JSON.");
      }
      return { available: true, executable, data: parsed };
    } catch (error) {
      if (isAbortError(error, signal)) throw error;
      if (error?.code === "ENOENT") continue;
      throw error;
    }
  }
  return { available: false, reason: "binary_not_found" };
}

function raceWithAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) {
    promise.catch(() => {});
    const err = new Error("Aborted");
    err.name = "AbortError";
    return Promise.reject(err);
  }
  return new Promise((resolvePromise, rejectPromise) => {
    const onAbort = () => {
      const err = new Error("Aborted");
      err.name = "AbortError";
      rejectPromise(err);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolvePromise(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        rejectPromise(err);
      },
    );
  });
}

async function verifyValidPng(filePath) {
  try {
    const buf = await readFile(filePath);
    const info = identifyRasterImage(buf);
    return Boolean(info && info.mime === "image/png" && buf.length > 64);
  } catch {
    return false;
  }
}

async function verifyValidGlb(filePath) {
  try {
    const buf = await readFile(filePath);
    return buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "glTF";
  } catch {
    return false;
  }
}

function appendNote(existing, next) {
  if (!next) return existing;
  if (!existing) return next;
  return `${existing} ${next}`;
}

async function runTryOnJob(jobId, payload) {
  const runtime = runtimeMap.get(jobId);
  const job = jobsMap.get(jobId);
  if (!runtime || !job) return;
  const { controller } = runtime;
  const { signal } = controller;
  const dir = jobDirFor(jobId);

  const isCancelled = () => signal.aborted || job.stage === "cancelled";

  const updateJob = async (patch) => {
    if (isCancelled()) return false;
    Object.assign(job, patch, { updatedAt: Date.now() });
    await persistJobState(job).catch(() => {});
    return true;
  };

  try {
    if (isCancelled()) return;
    await mkdir(dir, { recursive: true });

    // Stage 1: assembling_inputs (15%)
    if (!(await updateJob({ stage: "assembling_inputs", progressPct: 15 }))) return;

    const { garment, locale, referenceDataUrls, directiveText } = payload;
    const { sloperId, fabricPresetId, erpStretchTier, grainDeg } = job.controlManifest;
    const isEn = locale === "en";

    const upstreamSummary = buildUpstreamSummary({
      garment,
      ...job.controlManifest,
      directiveText,
    });

    if (isCancelled()) return;

    // Stage 2: solving_3d (45%)
    if (!(await updateJob({ stage: "solving_3d", progressPct: 45 }))) return;

    const sloperPngPath = join(dir, "sloper.png");
    const sloperGlbPath = join(dir, "sloper.glb");
    const metricsJsonPath = join(dir, "metrics.json");

    let solvedMetrics = null;
    try {
      const sloperResult = await runCheckGarmentSloper3d({
        sloperId,
        fabricPresetId,
        erpStretchTier,
        grainDeg,
        sloperPngPath,
        sloperGlbPath,
        signal,
        onChild: (child) => {
          runtime.child = child;
        },
      });
      if (isCancelled()) return;

      if (sloperResult.available) {
        const raw = isPlainObject(sloperResult.data?.metrics) ? sloperResult.data.metrics : {};
        const clearanceCm =
          typeof raw.min_body_clearance_mm === "number" && Number.isFinite(raw.min_body_clearance_mm)
            ? Number((raw.min_body_clearance_mm / 10).toFixed(3))
            : typeof raw.mean_body_gap_cm === "number" && Number.isFinite(raw.mean_body_gap_cm)
              ? Number(raw.mean_body_gap_cm.toFixed(3))
              : undefined;
        const intersections =
          Math.max(0, Math.round(toFiniteNumber(raw.intersecting_triangles, 0))) +
          Math.max(0, Math.round(toFiniteNumber(raw.penetrating_vertices, 0)));

        solvedMetrics = {
          hemWidthCm: toFiniteNumber(raw.hem_width_cm, 0),
          verticalDropCm: toFiniteNumber(raw.vertical_drop_cm, 0),
          drapeRatio: toFiniteNumber(raw.drape_ratio, 0),
          foldCount: Math.max(0, Math.round(toFiniteNumber(raw.fold_count, 0))),
          ...(clearanceCm !== undefined ? { clearanceCm } : {}),
          intersections,
        };

        await writeFile(
          metricsJsonPath,
          `${JSON.stringify(
            {
              contract: sloperResult.data?.contract || "check_garment.sloper3d.v1",
              sloper: sloperResult.data?.sloper || sloperId,
              fabric: sloperResult.data?.fabric?.id || fabricPresetId,
              erp_tier: sloperResult.data?.erp_tier ?? Number(erpStretchTier),
              grain_deg: sloperResult.data?.grain_deg ?? grainDeg,
              rawMetrics: raw,
              metrics: solvedMetrics,
            },
            null,
            2,
          )}\n`,
          "utf8",
        );

        const [hasPng, hasGlb] = await Promise.all([
          verifyValidPng(sloperPngPath),
          verifyValidGlb(sloperGlbPath),
        ]);
        if (isCancelled()) return;

        const patch = { metrics: solvedMetrics };
        if (hasPng) patch.sloperPngUrl = artifactUrlFor(jobId, "sloper.png");
        if (hasGlb) patch.sloperGlbUrl = artifactUrlFor(jobId, "sloper.glb");
        if (!(await updateJob(patch))) return;
      } else {
        const note = isEn
          ? "Local 3D sloper solver (check-garment) is unavailable in this runtime; skipped 3D mesh generation."
          : "当前运行环境未检测到本地 3D 原型求解器（check-garment），已跳过 3D 网格求解。";
        if (!(await updateJob({ photoNote: appendNote(job.photoNote, note) }))) return;
      }
    } catch (err) {
      if (isAbortError(err, signal) || isCancelled()) return;
      const reason = String(err?.stderr?.trim?.().split("\n").at(-1) || err?.message || err).slice(0, 180);
      const note = isEn
        ? `3D sloper solver fallback (${reason}).`
        : `本地 3D 求解回退（${reason}）。`;
      if (!(await updateJob({ photoNote: appendNote(job.photoNote, note) }))) return;
    }

    if (isCancelled()) return;

    // Stage 3: rendering_tryon (78%) — ONLY when engineTier !== "fast_3d_only"
    if (job.engineTier !== "fast_3d_only") {
      if (!(await updateJob({ stage: "rendering_tryon", progressPct: 78 }))) return;

      if (isIsolatedRuntime()) {
        const note = isEn
          ? "Photorealistic Try-On skipped in --isolated mode; 3D sloper result is ready."
          : "当前为隔离模式（--isolated），已跳过实拍试穿渲染并保留 3D 垂坠结果。";
        if (!(await updateJob({ photoNote: appendNote(job.photoNote, note) }))) return;
      } else {
        let codexAuth = await raceWithAbort(resolvePiCodexOAuth(), signal).catch((err) => {
          if (isAbortError(err, signal)) throw err;
          return null;
        });
        if (isCancelled()) return;

        if (!codexAuth?.access) {
          const note = isEn
            ? "Photorealistic Try-On skipped (Codex OAuth unavailable); 3D sloper result is ready."
            : "未检测到可用的图像渲染 OAuth 凭证，已跳过实拍试穿渲染并保留 3D 垂坠结果。";
          if (!(await updateJob({ photoNote: appendNote(job.photoNote, note) }))) return;
        } else if (referenceDataUrls.length === 0) {
          const note = isEn
            ? "Photorealistic Try-On skipped (no readable reference garment photo attached); 3D sloper result is ready."
            : "未附带可读取的款式参考图，已跳过实拍试穿渲染并保留 3D 垂坠结果。";
          if (!(await updateJob({ photoNote: appendNote(job.photoNote, note) }))) return;
        } else {
          const prompt = buildTryOnPrompt({ garment, upstreamSummary, metrics: solvedMetrics });
          const invokeGeneration = async () => {
            try {
              return await callCodexImageGeneration({
                codexAuth,
                prompt,
                referenceDataUrls,
                specRole: "different_angle",
              });
            } catch (firstErr) {
              if (firstErr?.statusCode === 401 && codexAuth.refresh && !signal.aborted) {
                codexAuth = await resolvePiCodexOAuth({
                  forceRefresh: true,
                  rejectedAccess: codexAuth.access,
                });
                if (!codexAuth?.access) throw firstErr;
                return await callCodexImageGeneration({
                  codexAuth,
                  prompt,
                  referenceDataUrls,
                  specRole: "different_angle",
                });
              }
              throw firstErr;
            }
          };

          try {
            const generated = await raceWithAbort(invokeGeneration(), signal);
            if (isCancelled()) return;

            const detected = identifyRasterImage(generated.buffer);
            const filename = detected?.mime === "image/png" ? "tryon-front.png" : "tryon-front.jpg";
            await writeFile(join(dir, filename), generated.buffer);
            if (isCancelled()) return;

            if (
              !(await updateJob({
                tryonPhotoUrl: artifactUrlFor(jobId, filename),
              }))
            ) {
              return;
            }
          } catch (genErr) {
            if (isAbortError(genErr, signal) || isCancelled()) return;
            const reason = String(genErr instanceof Error ? genErr.message : genErr).slice(0, 180);
            const note = isEn
              ? `Photorealistic Try-On unavailable (${reason}); 3D sloper result is ready.`
              : `实拍试穿渲染未完成（${reason}），已保留 3D 垂坠结果。`;
            if (!(await updateJob({ photoNote: appendNote(job.photoNote, note) }))) return;
          }
        }
      }
    }

    if (isCancelled()) return;

    // Stage 4: ready (100%)
    await updateJob({
      stage: "ready",
      progressPct: 100,
      elapsedMs: Math.max(0, Date.now() - job.startedAt),
    });
  } catch (err) {
    if (isAbortError(err, signal) || isCancelled()) return;
    await updateJob({
      stage: "failed",
      elapsedMs: Math.max(0, Date.now() - job.startedAt),
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    if (runtime.child && !runtime.child.killed) {
      runtime.child = null;
    }
    runtimeMap.delete(jobId);
  }
}

async function cancelTryOnJob(safeJobId) {
  const job = await loadJob(safeJobId);
  if (!job) return null;

  const runtime = runtimeMap.get(safeJobId);
  if (!TERMINAL_STAGES.has(job.stage)) {
    job.stage = "cancelled";
    job.updatedAt = Date.now();
    job.elapsedMs = Math.max(0, job.updatedAt - job.startedAt);
  }

  if (runtime) {
    try {
      runtime.controller.abort();
    } catch {
      // ignore
    }
    const child = runtime.child;
    if (child && !child.killed) {
      try {
        child.kill("SIGTERM");
      } catch {
        // ignore
      }
      const forceKill = setTimeout(() => {
        try {
          if (!child.killed) child.kill("SIGKILL");
        } catch {
          // ignore
        }
      }, 500);
      forceKill.unref?.();
    }
    runtime.child = null;
    runtimeMap.delete(safeJobId);
  }

  await persistJobState(job).catch(() => {});
  return cloneJob(job);
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "OPTIONS") return res.status(204).end();

  const query = getQuery(req);

  if (req.method === "GET") {
    const safeJobId = sanitizeJobId(query.id || query.jobId);
    if (!safeJobId) {
      return res.status(400).json({ ok: false, error: "Invalid or missing job id" });
    }
    const job = await loadJob(safeJobId);
    if (!job) {
      return res.status(404).json({ ok: false, error: "Try-On job not found" });
    }
    return res.status(200).json({ ok: true, job: cloneJob(job) });
  }

  if (req.method === "DELETE") {
    const safeJobId = sanitizeJobId(query.id || query.jobId);
    if (!safeJobId) {
      return res.status(400).json({ ok: false, error: "Invalid or missing jobId" });
    }
    const cancelledJob = await cancelTryOnJob(safeJobId);
    if (!cancelledJob) {
      return res.status(404).json({ ok: false, error: "Try-On job not found" });
    }
    return res.status(200).json({ ok: true, job: cancelledJob });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, DELETE, OPTIONS");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : "Invalid JSON body",
    });
  }
  if (!isPlainObject(body)) {
    return res.status(400).json({ ok: false, error: "Expected a JSON object body" });
  }

  if (query.action === "cancel" || body.action === "cancel") {
    const safeJobId = sanitizeJobId(body.jobId || query.id || query.jobId);
    if (!safeJobId) {
      return res.status(400).json({ ok: false, error: "Invalid or missing jobId" });
    }
    const cancelledJob = await cancelTryOnJob(safeJobId);
    if (!cancelledJob) {
      return res.status(404).json({ ok: false, error: "Try-On job not found" });
    }
    return res.status(200).json({ ok: true, job: cancelledJob });
  }

  if (!isPlainObject(body.garment)) {
    return res.status(400).json({ ok: false, error: "Expected a garment object" });
  }

  const garment = body.garment;
  const locale = resolveRequestLocale(req, body, "zh-CN");
  const lineageCheck = verifyGraphLineagePayload(body.graphLineage);
  if (lineageCheck.provided && !lineageCheck.valid) {
    const isEn = locale === "en";
    return res.status(409).json({
      ok: false,
      error: isEn
        ? "Target Try-On image-set has no directed path from a valid input photo."
        : "当前试穿图集未连接有效的输入图源头，无法启动试穿。",
      graphLineage: lineageCheck.lineage,
    });
  }
  const { lineage: graphLineage } = lineageCheck;
  const liveNodeIds = graphLineage ? new Set(graphLineage.liveNodeIds) : null;
  const engineTier = body.engineTier === "fast_3d_only" ? "fast_3d_only" : "fast_3d_plus_photo";
  const sloperId = resolveSloperId(body.sloperId, garment);
  const fabricPresetId = resolveFabricPresetId(body.fabricPresetId, garment);
  const grainDeg = resolveGrainDeg(body.grainDeg);
  const erpStretchTier = resolveErpStretchTier(body.stretchTier, garment);
  const inputCardIds = Array.isArray(body.inputCardIds)
    ? body.inputCardIds.filter((id) =>
        typeof id === "string" && id.trim().length > 0 && (!liveNodeIds || liveNodeIds.has(id)),
      ).slice(0, 64)
    : [];
  const { controlLocks, controlNote, avoidNote, directiveText } = buildTryOnControlDirectives({
    controlLocks: body.controlLocks,
    controlNote: typeof body.controlNote === "string" ? body.controlNote : body.upstreamNotes,
    avoidNote: body.avoidNote,
  });
  const appliedControls = { controlLocks, controlNote, avoidNote };
  const [{ front: frontDataUrl, back: backDataUrl }, legacyRefDataUrl] = await Promise.all([
    resolveReferenceViews(body, garment),
    resolveSampleImageDataUrl(body.referenceImageDataUrl),
  ]);
  const frontReference = frontDataUrl || legacyRefDataUrl;
  const referenceDataUrls = [...new Set([frontReference, backDataUrl].filter(Boolean))];
  const controlManifest = {
    sloperId,
    fabricPresetId,
    erpStretchTier,
    grainDeg,
    inputCardCount: inputCardIds.length,
    lockedConstraintsCount: controlLocks.length,
    hasFront: Boolean(frontReference),
    hasBack: Boolean(backDataUrl),
    ...(graphLineage ? {
      liveNodeCount: graphLineage.liveNodeIds.length,
      excludedNodeCount: graphLineage.excludedNodeIds.length,
      conflictCount: graphLineage.conflicts.length,
      liveGraphHash: graphLineage.liveGraphHash,
    } : {}),
  };
  const inputHash =
    typeof body.inputHash === "string" && body.inputHash.trim()
      ? body.inputHash.trim().slice(0, 128)
      : computeFallbackInputHash({
          garment,
          sloperId,
          fabricPresetId,
          grainDeg,
          erpStretchTier,
          inputCardIds,
          appliedControls,
          liveGraphHash: graphLineage?.liveGraphHash,
        });

  const now = Date.now();
  const jobId = generateJobId();
  const job = {
    jobId,
    stage: "queued",
    progressPct: 5,
    engineTier,
    inputHash,
    inputCardIds,
    sloperId,
    fabricPresetId,
    appliedControls,
    controlManifest,
    ...(graphLineage ? { graphLineage } : {}),
    startedAt: now,
    updatedAt: now,
  };

  jobsMap.set(jobId, job);
  runtimeMap.set(jobId, { controller: new AbortController(), child: null });
  pruneInMemoryJobs();

  const initialSnapshot = cloneJob(job);
  await persistJobState(initialSnapshot).catch(() => {});

  setImmediate(() => {
    void runTryOnJob(jobId, {
      garment,
      locale,
      referenceDataUrls,
      directiveText,
    });
  });

  return res.status(202).json({ ok: true, job: initialSnapshot });
}

export async function artifactHandler(req, res) {
  setCors(res);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const query = getQuery(req);
  const rawId = query.id;
  const rawFile = query.file;

  const safeJobId = sanitizeJobId(rawId);
  if (!safeJobId) {
    return res.status(400).json({ ok: false, error: "Invalid job id" });
  }

  if (
    typeof rawFile !== "string" ||
    rawFile.includes("/") ||
    rawFile.includes("\\") ||
    rawFile.includes("..") ||
    rawFile.includes("\0") ||
    !Object.hasOwn(ARTIFACT_CONTENT_TYPES, rawFile)
  ) {
    return res.status(400).json({ ok: false, error: "Invalid artifact file" });
  }

  const baseDir = resolve(TRYON_JOBS_ROOT, safeJobId);
  const targetPath = resolve(baseDir, rawFile);
  if (!targetPath.startsWith(`${baseDir}${sep}`)) {
    return res.status(400).json({ ok: false, error: "Invalid artifact path" });
  }

  let fileStat;
  try {
    fileStat = await stat(targetPath);
  } catch {
    return res.status(404).json({ ok: false, error: "Artifact not found" });
  }
  if (!fileStat.isFile()) {
    return res.status(404).json({ ok: false, error: "Artifact not found" });
  }

  const contentType = ARTIFACT_CONTENT_TYPES[rawFile];
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", String(fileStat.size));
  res.setHeader("Cache-Control", "private, max-age=300");

  if (req.method === "HEAD") {
    return res.status(200).end();
  }

  try {
    const buffer = await readFile(targetPath);
    if (typeof res.send === "function") {
      return res.status(200).send(buffer);
    }
    res.statusCode = 200;
    res.end(buffer);
    return res;
  } catch {
    return res.status(404).json({ ok: false, error: "Artifact not found" });
  }
}
