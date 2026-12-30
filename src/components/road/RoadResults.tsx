import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Square,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { translateCanvasDag, type CanvasDagKey } from "../../lib/i18n/slices/canvasDag";
import {
  translateSloperFabric3d,
  type SloperFabric3dKey,
} from "../../lib/i18n/slices/sloperFabric3d";
import {
  evaluateAtelierGateRedZoneReport,
  loadLv3dMesh,
  type MeshGeometry,
} from "../../lib/liteViewer3d";
import { renderLocal3dThumbnailDataUrl } from "../../lib/local3dEngine";
import {
  buildProceduralMiaFallback,
  CAMERA_PRESET_ANGLES,
  createSloperStageRenderer,
  deformSloperForFabric,
  getFabricCatalogItem,
  mat4LookAtLocal,
  mat4MulLocal,
  mat4PerspectiveLocal,
  matchSloperForGarment,
  resolvePresetForFabricSelection,
  SLOPER_DEFINITIONS,
  SLOPER_IDS,
  type SloperGrainDeg,
  type SloperId,
  type SloperPresetId,
  type SloperStageRenderer,
} from "../../lib/sloper3dFabricEngine";
import { getTelemetryHeaders } from "../../lib/telemetry";
import type {
  FabricElasticityTier,
  GarmentPackage,
  HandoffPackReceipt,
} from "../../lib/types";
import {
  currentViews,
  fabricTier,
  isOutput,
  isSatellite,
  resolveTryOnInputs,
  sameLook,
  variantLetter,
  type Card,
  type Choices,
  type Road,
  type Step,
  type TryOnEngineTier,
  type TryOnJobResult,
  type TryOnJobStage,
  type Zone,
} from "./roadState";
import { fabricUrl } from "./RoadDesign";
import { receiptsFor } from "./RoadVolume";
import "../../styles/parametric-dial.css";

const INPUT_STEPS: readonly Step[] = ["photo", "views", "fabric", "volume", "details"];
const RUNNING_STAGES = new Set<TryOnJobStage>([
  "queued",
  "assembling_inputs",
  "solving_3d",
  "rendering_tryon",
]);
const PROGRESS_STAGES_FULL: readonly TryOnJobStage[] = [
  "queued",
  "assembling_inputs",
  "solving_3d",
  "rendering_tryon",
  "ready",
];
const PROGRESS_STAGES_FAST: readonly TryOnJobStage[] = [
  "queued",
  "assembling_inputs",
  "solving_3d",
  "ready",
];

type TryOnOutputView = "photo" | "triview" | "live3d";

function isDarkTheme(): boolean {
  if (typeof document === "undefined") return false;
  const rootTheme = document.documentElement.dataset.theme;
  if (rootTheme === "dark") return true;
  if (rootTheme === "light") return false;
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches)
  );
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function computeTryOnInputHash(params: {
  inputCardIds: string[];
  choices: Choices;
  sloperId: SloperId;
  fabricPresetId: SloperPresetId;
  tier: FabricElasticityTier;
  grainDeg: SloperGrainDeg;
  engineTier: TryOnEngineTier;
}): string {
  const viewSet = currentViews(params.choices);
  const sig = JSON.stringify({
    ids: [...params.inputCardIds].sort(),
    photo: [params.choices.photo.source, params.choices.photo.image.slice(0, 48)],
    back: viewSet.back ? viewSet.back.slice(0, 48) : null,
    plates: viewSet.plates.map((p) => p.id),
    sloper: params.sloperId,
    fabric: params.fabricPresetId,
    tier: params.tier,
    grain: params.grainDeg,
    lining: params.choices.fabric.lining,
    ratios: params.choices.volume.ratios,
    dials: params.choices.volume.dials.map((d) => [d.styleId, d.valueCm]),
    details: [
      params.choices.details.fit,
      params.choices.details.size,
      params.choices.details.sized,
      params.choices.details.closure,
      params.choices.details.crafts.map((c) => c.id),
    ],
    engineTier: params.engineTier,
  });
  return fnv1aHex(sig);
}

function normalizeTryOnJob(
  raw: unknown,
  fallback: {
    engineTier: TryOnEngineTier;
    inputHash: string;
    inputCardIds: string[];
    sloperId: SloperId;
    fabricPresetId: SloperPresetId;
  },
): TryOnJobResult | null {
  if (!raw || typeof raw !== "object") return null;
  const envelope = raw as Record<string, unknown>;
  const candidate =
    envelope.job && typeof envelope.job === "object"
      ? (envelope.job as Record<string, unknown>)
      : envelope;
  const jobId = typeof candidate.jobId === "string"
    ? candidate.jobId
    : typeof candidate.id === "string"
      ? candidate.id
      : "";
  if (!jobId) return null;
  const stage = (typeof candidate.stage === "string" ? candidate.stage : "queued") as TryOnJobStage;
  const now = Date.now();
  return {
    jobId,
    stage,
    progressPct: typeof candidate.progressPct === "number" ? candidate.progressPct : 10,
    engineTier: (candidate.engineTier as TryOnEngineTier) ?? fallback.engineTier,
    inputHash: typeof candidate.inputHash === "string" ? candidate.inputHash : fallback.inputHash,
    inputCardIds: Array.isArray(candidate.inputCardIds)
      ? (candidate.inputCardIds as string[])
      : fallback.inputCardIds,
    sloperId: typeof candidate.sloperId === "string" ? candidate.sloperId : fallback.sloperId,
    fabricPresetId:
      typeof candidate.fabricPresetId === "string"
        ? candidate.fabricPresetId
        : fallback.fabricPresetId,
    startedAt: typeof candidate.startedAt === "number" ? candidate.startedAt : now,
    updatedAt: typeof candidate.updatedAt === "number" ? candidate.updatedAt : now,
    elapsedMs: typeof candidate.elapsedMs === "number" ? candidate.elapsedMs : undefined,
    sloperPngUrl: typeof candidate.sloperPngUrl === "string" ? candidate.sloperPngUrl : undefined,
    sloperGlbUrl: typeof candidate.sloperGlbUrl === "string" ? candidate.sloperGlbUrl : undefined,
    tryonPhotoUrl:
      typeof candidate.tryonPhotoUrl === "string" ? candidate.tryonPhotoUrl : undefined,
    tryonBackUrl: typeof candidate.tryonBackUrl === "string" ? candidate.tryonBackUrl : undefined,
    photoNote: typeof candidate.photoNote === "string" ? candidate.photoNote : undefined,
    metrics:
      candidate.metrics && typeof candidate.metrics === "object"
        ? (candidate.metrics as TryOnJobResult["metrics"])
        : undefined,
    error: typeof candidate.error === "string" ? candidate.error : undefined,
  };
}

function fitReading(garment: GarmentPackage) {
  const pom = getGarmentSpec(garment).measurements.pom;
  const chest = (pom.chest ?? 98) - 93.35;
  const report = evaluateAtelierGateRedZoneReport({
    garmentId: garment.id,
    engine: "atelier-gate-lv3d",
    easeDeltasCm: [
      { key: "chest", label: "chest", deltaCm: chest },
      { key: "waist", label: "waist", deltaCm: (pom.waist ?? 86) - 73.66 },
      { key: "hip", label: "hip", deltaCm: (pom.hip ?? 102) - 100.33 },
    ],
    enabledPlugins: ["fit-maps", "mia-garment-stage"],
  });
  return report.red_zone_count
    ? "road.tryon.verdictTight"
    : chest > 16
      ? "road.tryon.verdictLoose"
      : "road.tryon.verdictGood";
}

async function readArchive(receipt: HandoffPackReceipt, signal: AbortSignal) {
  let bytes: Uint8Array<ArrayBuffer>;
  if (receipt.zipBase64) {
    bytes = Uint8Array.from(atob(receipt.zipBase64), (c) => c.charCodeAt(0));
  } else {
    if (!receipt.zipUrl) throw new Error("Missing ZIP");
    const response = await fetch(receipt.zipUrl, { headers: getTelemetryHeaders(), signal });
    if (!response.ok) throw new Error("Download unavailable");
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  if (
    bytes.length !== receipt.zipBytes ||
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    bytes[2] !== 3 ||
    bytes[3] !== 4
  ) {
    throw new Error("Invalid ZIP");
  }
  return new Blob([bytes], { type: "application/zip" });
}

export function useExport(garment: GarmentPackage, inputs: Choices) {
  const { locale } = useI18n();
  const pending = useRef<AbortController | null>(null);
  const [exporting, setExporting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [galleryRecord, setGalleryRecord] = useState<{ inputs: Choices; url: string } | null>(null);
  const gallery = galleryRecord && sameLook(galleryRecord.inputs, inputs) ? galleryRecord.url : "";
  const [exported, setExported] = useState<Choices | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const done = !!exported && sameLook(exported, inputs);

  async function pack(preview: boolean) {
    if (pending.current) return;
    const controller = (pending.current = new AbortController());
    setExporting(true);
    setFailed(false);
    if (!preview) setGalleryRecord(null);
    try {
      const spec = getGarmentSpec(garment);
      const checks = await receiptsFor(inputs.volume, fabricTier(inputs.fabric));
      const localChecks = [
        ...(spec.localChecks ?? []).filter((old) => !checks.some((c) => c.zone === old.zone)),
        ...checks,
      ];
      const res = await fetch("/api/export-handoff-pack", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getTelemetryHeaders() },
        signal: controller.signal,
        body: JSON.stringify({
          garment: {
            ...garment,
            specBlindSpots: undefined,
            dxfPreview: undefined,
            garmentSpec: { ...spec, localChecks },
          },
          mode: "draft",
          locale,
        }),
      });
      if (!res.ok) throw new Error("Export unavailable");
      const receipt: HandoffPackReceipt = await res.json();
      if (controller.signal.aborted) return;
      if (preview) {
        if (!receipt.galleryUrl) throw new Error("Missing gallery");
        // Surface a real inline anchor link rather than opening a popup window
        setGalleryRecord({ url: receipt.galleryUrl, inputs });
      } else {
        const archive = await readArchive(receipt, controller.signal);
        if (controller.signal.aborted) return;
        const link = document.createElement("a");
        const url = URL.createObjectURL(archive);
        link.href = url;
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        link.download = garment.title + ".zip";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setExported(inputs);
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      pending.current = null;
      setExporting(false);
    }
  }
  return { exporting, failed, gallery, done, pack };
}

interface LiveSloperStageProps {
  sloperId: SloperId;
  presetId: SloperPresetId;
  grainDeg: SloperGrainDeg;
  tier: FabricElasticityTier;
  ariaLabel: string;
  hintText: string;
}

function LiveSloperStage({
  sloperId,
  presetId,
  grainDeg,
  tier,
  ariaLabel,
  hintText,
}: LiveSloperStageProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<SloperStageRenderer | null>(null);
  const [avatarMesh, setAvatarMesh] = useState<MeshGeometry>(() => buildProceduralMiaFallback());

  const sloperDef = SLOPER_DEFINITIONS[sloperId];
  const fabricItem = useMemo(() => getFabricCatalogItem(presetId), [presetId]);
  const deformed = useMemo(
    () => deformSloperForFabric(sloperId, fabricItem, grainDeg, undefined, tier),
    [sloperId, fabricItem, grainDeg, tier],
  );

  const camRef = useRef({
    yaw: CAMERA_PRESET_ANGLES.front.yaw,
    pitch: CAMERA_PRESET_ANGLES.front.pitch,
    dist: sloperDef.cameraDist,
    targetY: sloperDef.cameraTargetY,
  });

  const dragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    camRef.current.dist = sloperDef.cameraDist;
    camRef.current.targetY = sloperDef.cameraTargetY;
  }, [sloperDef.cameraDist, sloperDef.cameraTargetY]);

  useEffect(() => {
    let alive = true;
    loadLv3dMesh("mia_avatar_lite.bin")
      .then((mesh) => {
        if (alive) setAvatarMesh(mesh);
      })
      .catch(() => {
        // Retain procedural alabaster Mia fallback cleanly
      });
    return () => {
      alive = false;
    };
  }, []);

  const drawNow = useCallback(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return;
    const cw = Math.max(1, canvas.clientWidth);
    const ch = Math.max(1, canvas.clientHeight);
    const { yaw, pitch, dist, targetY } = camRef.current;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const eye: [number, number, number] = [
      dist * cp * Math.sin(yaw),
      targetY + dist * sp,
      -0.02 + dist * cp * Math.cos(yaw),
    ];
    const target: [number, number, number] = [0, targetY, -0.02];
    const proj = mat4PerspectiveLocal(0.56, cw / ch, 0.05, 16.0);
    const mvp = mat4MulLocal(proj, mat4LookAtLocal(eye, target, [0, 1, 0]));
    renderer.render({
      mvp,
      camPos: eye,
      dark: isDarkTheme(),
      avatar: avatarMesh,
      garment: deformed,
      optical: fabricItem.optical,
      grainRad: (grainDeg * Math.PI) / 180,
    });
  }, [avatarMesh, deformed, fabricItem.optical, grainDeg]);

  const drawRef = useRef(drawNow);
  drawRef.current = drawNow;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    rendererRef.current = createSloperStageRenderer(canvas);
    drawRef.current();

    const wrap = wrapRef.current;
    const ro =
      typeof ResizeObserver !== "undefined" && wrap
        ? new ResizeObserver(() => drawRef.current())
        : null;
    if (wrap && ro) ro.observe(wrap);

    const onVisibility = () => {
      if (!document.hidden) drawRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      ro?.disconnect();
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  // Re-render strictly on state change; zero idle RAF loop
  useEffect(() => {
    drawNow();
  }, [drawNow]);

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    dragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    camRef.current.yaw += dx * 0.011;
    camRef.current.pitch = Math.max(-0.32, Math.min(0.55, camRef.current.pitch + dy * 0.008));
    drawRef.current();
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.pointerId !== e.pointerId) return;
    dragRef.current.pointerId = null;
  };

  return (
    <div ref={wrapRef} className="fc-tryon-live-wrap lv-measure-stage" data-tryon-live3d="true">
      <canvas
        ref={canvasRef}
        className="fc-tryon-canvas"
        role="img"
        aria-label={ariaLabel}
        title={hintText}
        data-sloper-id={sloperId}
        data-fabric-preset={presetId}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
      />
    </div>
  );
}

type ResultProps = {
  selected: boolean;
  main: boolean;
  garment: GarmentPackage;
  inputs: Choices;
  navigate: (kind: Step) => void;
  delivery: ReturnType<typeof useExport>;
};

type TryOnCardProps = ResultProps & {
  review: () => void;
  node?: Card;
  road?: Road;
  onToggleInput?: (inputCardId: string) => void;
  onUpdateJob?: (job: TryOnJobResult | null) => void;
  onAddInputNode?: (kind: Step) => void;
};

export function TryOnCard({
  selected,
  main,
  garment,
  inputs,
  navigate,
  review,
  node,
  road,
  onToggleInput,
  onUpdateJob,
  onAddInputNode,
}: TryOnCardProps) {
  const { t, locale } = useI18n();
  const tx = useCallback(
    (key: CanvasDagKey, params?: Record<string, string | number>) =>
      translateCanvasDag(t, locale, key, params),
    [t, locale],
  );

  const stepLabel = useCallback(
    (step: Step) => {
      const rk = `road.step.${step}` as MessageKey;
      const fromApp = t(rk);
      if (fromApp && fromApp !== rk) return fromApp;
      return tx(`canvasDag.step.${step}` as CanvasDagKey);
    },
    [t, tx],
  );

  // Resolve multi-input DAG lineage when road & node are provided
  const resolved = useMemo(() => {
    if (road && node) return resolveTryOnInputs(road, node);
    return { choices: inputs, inputCards: [] as Card[] };
  }, [road, node, inputs]);

  const effectiveChoices = resolved.choices;
  const inputCards = resolved.inputCards;
  const wiredIdSet = useMemo(() => new Set(inputCards.map((c) => c.id)), [inputCards]);

  const allUpstreamCards = useMemo(() => {
    if (!road) return [] as Card[];
    return road.cards.filter((c) => !isOutput(c.data) && !isSatellite(c.data));
  }, [road]);

  const kindCounts = useMemo(() => {
    const map: Partial<Record<Step, number>> = {};
    for (const c of allUpstreamCards) {
      if (!isSatellite(c.data)) {
        map[c.data.kind] = (map[c.data.kind] ?? 0) + 1;
      }
    }
    return map;
  }, [allUpstreamCards]);

  const effectiveFabric = effectiveChoices.fabric;
  const effectiveTier = fabricTier(effectiveFabric);
  const sloperId: SloperId = useMemo(() => {
    if (
      effectiveFabric.sloperId &&
      (SLOPER_IDS as readonly string[]).includes(effectiveFabric.sloperId)
    ) {
      return effectiveFabric.sloperId as SloperId;
    }
    return matchSloperForGarment(garment);
  }, [effectiveFabric.sloperId, garment]);

  const fabricPresetId: SloperPresetId = useMemo(() => {
    if (effectiveFabric.sloperPresetId) {
      return getFabricCatalogItem(effectiveFabric.sloperPresetId).presetId;
    }
    if (effectiveFabric.drape?.selectedPresetId) {
      return getFabricCatalogItem(effectiveFabric.drape.selectedPresetId).presetId;
    }
    return resolvePresetForFabricSelection(
      effectiveFabric.swatch ?? garment.garmentSpec?.fabric,
      effectiveFabric.fabric ?? garment.fabric,
      effectiveTier,
    );
  }, [effectiveFabric, effectiveTier, garment.fabric, garment.garmentSpec?.fabric]);

  const grainDeg: SloperGrainDeg = effectiveFabric.drape?.grainDeg === 45 ? 45 : 0;
  const fabricItem = useMemo(() => getFabricCatalogItem(fabricPresetId), [fabricPresetId]);
  const liveRestDeformed = useMemo(
    () => deformSloperForFabric(sloperId, fabricItem, grainDeg, undefined, effectiveTier),
    [sloperId, fabricItem, grainDeg, effectiveTier],
  );

  const persistedJob: TryOnJobResult | null =
    node?.data.kind === "tryon" ? (node.data.job ?? null) : null;
  const [localJob, setLocalJob] = useState<TryOnJobResult | null>(persistedJob);

  useEffect(() => {
    setLocalJob(persistedJob);
  }, [persistedJob]);

  const activeJob = persistedJob ?? localJob;

  const [engineTier, setEngineTier] = useState<TryOnEngineTier>(
    () => activeJob?.engineTier ?? "fast_3d_plus_photo",
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [outputView, setOutputView] = useState<TryOnOutputView>("live3d");
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [starting, setStarting] = useState(false);

  const inputCardIds = useMemo(
    () =>
      inputCards.length > 0
        ? inputCards.map((c) => c.id)
        : ["photo", "views", "fabric", "volume", "details"],
    [inputCards],
  );

  const currentInputHash = useMemo(
    () =>
      computeTryOnInputHash({
        inputCardIds,
        choices: effectiveChoices,
        sloperId,
        fabricPresetId,
        tier: effectiveTier,
        grainDeg,
        engineTier,
      }),
    [inputCardIds, effectiveChoices, sloperId, fabricPresetId, effectiveTier, grainDeg, engineTier],
  );

  const commitJob = useCallback(
    (next: TryOnJobResult | null) => {
      setLocalJob(next);
      onUpdateJob?.(next);
    },
    [onUpdateJob],
  );

  const isRunning = Boolean(activeJob && RUNNING_STAGES.has(activeJob.stage));
  const isReady = activeJob?.stage === "ready";
  const isOutdated = Boolean(isReady && activeJob && activeJob.inputHash !== currentInputHash);

  // Auto-select richest real output view when a job transitions to ready
  const lastReadyIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeJob || activeJob.stage !== "ready") return;
    if (lastReadyIdRef.current === activeJob.jobId) return;
    lastReadyIdRef.current = activeJob.jobId;
    if (activeJob.tryonPhotoUrl) setOutputView("photo");
    else if (activeJob.sloperPngUrl) setOutputView("triview");
    else setOutputView("live3d");
  }, [activeJob]);

  // If selected view no longer has a real asset, fall back gracefully to live3d
  useEffect(() => {
    if (outputView === "photo" && !activeJob?.tryonPhotoUrl) {
      setOutputView(activeJob?.sloperPngUrl ? "triview" : "live3d");
    } else if (outputView === "triview" && !activeJob?.sloperPngUrl) {
      setOutputView("live3d");
    }
  }, [outputView, activeJob?.tryonPhotoUrl, activeJob?.sloperPngUrl]);

  // Poll GET /api/tryon-jobs?id=<jobId> every 800ms while job is in-flight
  const activeJobId = activeJob?.jobId ?? null;
  const activeJobStage = activeJob?.stage ?? null;
  useEffect(() => {
    if (!activeJobId || !activeJobStage || !RUNNING_STAGES.has(activeJobStage)) return;
    let disposed = false;
    const controller = new AbortController();
    let timerId: number | null = null;

    const pollOnce = async () => {
      if (disposed) return;
      try {
        const res = await fetch(
          `/api/tryon-jobs?id=${encodeURIComponent(activeJobId)}`,
          {
            method: "GET",
            headers: getTelemetryHeaders(),
            signal: controller.signal,
          },
        );
        if (disposed) return;
        if (res.ok) {
          const payload = await res.json();
          const parsed = normalizeTryOnJob(payload, {
            engineTier,
            inputHash: currentInputHash,
            inputCardIds,
            sloperId,
            fabricPresetId,
          });
          if (parsed && !disposed) {
            commitJob(parsed);
            if (RUNNING_STAGES.has(parsed.stage)) {
              timerId = window.setTimeout(() => void pollOnce(), 800);
            }
            return;
          }
        }
        if (!disposed) {
          timerId = window.setTimeout(() => void pollOnce(), 800);
        }
      } catch {
        if (!disposed && !controller.signal.aborted) {
          timerId = window.setTimeout(() => void pollOnce(), 1200);
        }
      }
    };

    timerId = window.setTimeout(() => void pollOnce(), 800);
    return () => {
      disposed = true;
      controller.abort();
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [
    activeJobId,
    activeJobStage,
    commitJob,
    currentInputHash,
    engineTier,
    fabricPresetId,
    inputCardIds,
    sloperId,
  ]);

  // Live wall-clock elapsed ticker ONLY while running (paused when hidden)
  useEffect(() => {
    if (!isRunning) return;
    setNowTs(Date.now());
    const id = window.setInterval(() => {
      if (!document.hidden) setNowTs(Date.now());
    }, 300);
    return () => window.clearInterval(id);
  }, [isRunning]);

  const handleRunTryOn = useCallback(async () => {
    if (starting || isRunning) return;
    setStarting(true);
    const startedAt = Date.now();
    try {
      const res = await fetch("/api/tryon-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getTelemetryHeaders() },
        body: JSON.stringify({
          garment,
          locale,
          engineTier,
          inputHash: currentInputHash,
          inputCardIds,
          sloperId,
          fabricPresetId,
          fabricTier: effectiveTier,
          grainDeg,
          inputs: {
            photo: effectiveChoices.photo,
            views: currentViews(effectiveChoices),
            fabric: effectiveFabric,
            volume: effectiveChoices.volume,
            details: effectiveChoices.details,
          },
        }),
      });
      if (!res.ok) throw new Error("Try-on request failed");
      const payload = await res.json();
      const parsed = normalizeTryOnJob(payload, {
        engineTier,
        inputHash: currentInputHash,
        inputCardIds,
        sloperId,
        fabricPresetId,
      });
      if (!parsed) throw new Error("Invalid try-on job response");
      commitJob(parsed);
    } catch {
      commitJob({
        jobId: `failed-${startedAt}`,
        stage: "failed",
        progressPct: 0,
        engineTier,
        inputHash: currentInputHash,
        inputCardIds,
        sloperId,
        fabricPresetId,
        startedAt,
        updatedAt: Date.now(),
        error: tx("canvasDag.tryon.stage.failed"),
      });
    } finally {
      setStarting(false);
    }
  }, [
    commitJob,
    currentInputHash,
    effectiveChoices,
    effectiveFabric,
    effectiveTier,
    engineTier,
    fabricPresetId,
    garment,
    grainDeg,
    inputCardIds,
    isRunning,
    locale,
    sloperId,
    starting,
    tx,
  ]);

  const handleCancelTryOn = useCallback(() => {
    if (!activeJob) return;
    const jobId = activeJob.jobId;
    commitJob({
      ...activeJob,
      stage: "cancelled",
      updatedAt: Date.now(),
      elapsedMs: Date.now() - activeJob.startedAt,
    });
    void fetch(`/api/tryon-jobs?id=${encodeURIComponent(jobId)}`, {
      method: "DELETE",
      headers: getTelemetryHeaders(),
    }).catch(() => {});
  }, [activeJob, commitJob]);

  const sloperLabel = translateSloperFabric3d(
    locale,
    `sf3d.sloper.${sloperId}.name` as SloperFabric3dKey,
  );
  const fabricLabel = translateSloperFabric3d(
    locale,
    `sf3d.fabric.${fabricPresetId}.name` as SloperFabric3dKey,
  );

  const displayMetrics = isReady && activeJob?.metrics ? activeJob.metrics : liveRestDeformed.metrics;
  const elapsedMs = activeJob
    ? (isRunning ? Math.max(0, nowTs - activeJob.startedAt) : (activeJob.elapsedMs ?? Math.max(0, activeJob.updatedAt - activeJob.startedAt)))
    : 0;
  const elapsedSec = (elapsedMs / 1000).toFixed(1);

  const stageSteps =
    (activeJob?.engineTier ?? engineTier) === "fast_3d_only"
      ? PROGRESS_STAGES_FAST
      : PROGRESS_STAGES_FULL;
  const currentStageIdx = activeJob ? stageSteps.indexOf(activeJob.stage) : -1;

  const showProgressStrip =
    isRunning || activeJob?.stage === "failed" || activeJob?.stage === "cancelled";

  const hasPhotoOutput = Boolean(isReady && activeJob?.tryonPhotoUrl);
  const hasTriViewOutput = Boolean(isReady && activeJob?.sloperPngUrl);
  const showOutputCapsule = Boolean(isReady && (hasPhotoOutput || hasTriViewOutput));

  const formatCardPill = (card: Card) => {
    if (isSatellite(card.data)) return card.id;
    const base = stepLabel(card.data.kind);
    const multi = (kindCounts[card.data.kind] ?? 0) > 1 || card.index > 0;
    return multi ? `${base} ${variantLetter(card.index)}` : base;
  };

  return (
    <>
      {selected && (
        <div className="fc-context-bar">
          <span className="fc-verdict">{t(fitReading(garment))}</span>
          {main && (
            <>
              <span className="fc-ctx-sep" />
              <button className="fc-ctx-btn" onClick={() => navigate("fabric")}>
                {t("road.tryon.adjustFabric")}
              </button>
              <button className="fc-ctx-btn" onClick={() => navigate("volume")}>
                {t("road.tryon.adjustVolume")}
              </button>
              <button className="fc-ctx-btn" onClick={() => navigate("details")}>
                {t("road.tryon.adjustDetails")}
              </button>
              <button className="fc-ctx-btn is-cta" data-review-look="" onClick={review}>
                {t("road.tryon.approve")}
              </button>
            </>
          )}
        </div>
      )}

      <div
        className="fc-media fc-media-3d fc-tryon-card"
        data-fit-preview="true"
        data-tryon-stage={activeJob?.stage ?? "idle"}
        onPointerDown={(e) => {
          if ((e.target as Element).closest(".fc-tryon-inputs, .fc-tryon-runner, .fc-tryon-capsule")) {
            e.stopPropagation();
          }
        }}
      >
        {/* Upstream Multi-Input Bar */}
        <div className="fc-tryon-inputs" data-tryon-inputs="true">
          <div className="fc-tryon-input-pills">
            {inputCards.length > 0
              ? inputCards.map((card) => (
                  <span key={card.id} className="fc-tryon-input-pill" data-wired-input={card.id}>
                    <span>{formatCardPill(card)}</span>
                    {onToggleInput && inputCards.length > 1 ? (
                      <button
                        type="button"
                        className="fc-tryon-pill-remove"
                        aria-label={formatCardPill(card)}
                        onClick={() => onToggleInput(card.id)}
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    ) : null}
                  </span>
                ))
              : INPUT_STEPS.map((step) => (
                  <span key={step} className="fc-tryon-input-pill" data-wired-input={step}>
                    <span>{stepLabel(step)}</span>
                  </span>
                ))}
          </div>

          {(road && onToggleInput) || onAddInputNode ? (
            <button
              type="button"
              className={`fc-tryon-wire-toggle${pickerOpen ? " is-open" : ""}`}
              data-tryon-wire-toggle="true"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen((prev) => !prev)}
            >
              <Plus size={13} aria-hidden="true" />
              <span>{tx("canvasDag.tryon.wireToggle")}</span>
              {pickerOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          ) : null}
        </div>

        {/* Inline Collapsible Upstream Multi-Input Picker (in-card, zero portals) */}
        {pickerOpen && (
          <div
            className="fc-tryon-wire-drawer"
            data-tryon-wire-drawer="true"
            role="group"
            aria-label={tx("canvasDag.tryon.wirePickerLabel")}
            onWheel={(e) => e.stopPropagation()}
          >
            {allUpstreamCards.length > 0 && onToggleInput ? (
              <div className="fc-tryon-wire-grid">
                {allUpstreamCards.map((card) => {
                  const active = wiredIdSet.has(card.id);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      className={`fc-tryon-wire-chip${active ? " is-wired" : ""}`}
                      data-tryon-input-toggle={card.id}
                      aria-pressed={active}
                      onClick={() => onToggleInput(card.id)}
                    >
                      {active ? <Check size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
                      <span>{formatCardPill(card)}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {onAddInputNode ? (
              <div className="fc-tryon-add-upstream">
                {(["fabric", "volume", "details"] as const).map((step) => (
                  <button
                    key={step}
                    type="button"
                    className="fc-tryon-quick-add"
                    data-tryon-add-step={step}
                    onClick={() => {
                      setPickerOpen(false);
                      onAddInputNode(step);
                    }}
                  >
                    <Plus size={12} aria-hidden="true" />
                    <span>{tx("canvasDag.tryon.addUpstream", { step: stepLabel(step) })}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )}

        {/* Hero Visual Stage: Real Photo Try-On / Real 3D Tri-View / Immediate 0ms Interactive 3D Sloper */}
        <div className="fc-tryon-stage">
          <div className="fc-tryon-live-tag">
            <span>{tx("canvasDag.tryon.liveBadge", { sloper: sloperLabel, fabric: fabricLabel })}</span>
          </div>

          {outputView === "photo" && hasPhotoOutput && activeJob?.tryonPhotoUrl ? (
            <img
              src={activeJob.tryonPhotoUrl}
              alt={tx("canvasDag.tryon.viewPhoto")}
              className="fc-tryon-output-img"
              data-tryon-output="photo"
            />
          ) : outputView === "triview" && hasTriViewOutput && activeJob?.sloperPngUrl ? (
            <img
              src={activeJob.sloperPngUrl}
              alt={tx("canvasDag.tryon.viewTriView")}
              className="fc-tryon-output-img is-contain"
              data-tryon-output="triview"
            />
          ) : (
            <LiveSloperStage
              sloperId={sloperId}
              presetId={fabricPresetId}
              grainDeg={grainDeg}
              tier={effectiveTier}
              ariaLabel={tx("canvasDag.tryon.stageAria", {
                sloper: sloperLabel,
                fabric: fabricLabel,
              })}
              hintText={tx("canvasDag.tryon.dragRotateHint")}
            />
          )}

          {/* SINGLE frosted bottom glass capsule (only when real outputs are ready to switch) */}
          {showOutputCapsule ? (
            <div
              className="fc-tryon-capsule"
              role="group"
              aria-label={tx("canvasDag.tryon.capsuleAria")}
              data-tryon-capsule="true"
            >
              {hasPhotoOutput ? (
                <button
                  type="button"
                  className={`fc-tryon-cap-btn${outputView === "photo" ? " is-active" : ""}`}
                  data-tryon-view="photo"
                  onClick={() => setOutputView("photo")}
                >
                  {tx("canvasDag.tryon.viewPhoto")}
                </button>
              ) : null}
              {hasTriViewOutput ? (
                <button
                  type="button"
                  className={`fc-tryon-cap-btn${outputView === "triview" ? " is-active" : ""}`}
                  data-tryon-view="triview"
                  onClick={() => setOutputView("triview")}
                >
                  {tx("canvasDag.tryon.viewTriView")}
                </button>
              ) : null}
              <button
                type="button"
                className={`fc-tryon-cap-btn${outputView === "live3d" ? " is-active" : ""}`}
                data-tryon-view="live3d"
                onClick={() => setOutputView("live3d")}
              >
                {tx("canvasDag.tryon.viewInteractive3d")}
              </button>
            </div>
          ) : null}
        </div>

        {/* Truthful D7 Wall-Clock Progress Strip (auto-hides once ready!) */}
        {showProgressStrip ? (
          <div
            className={`fc-tryon-progress${activeJob?.stage === "failed" ? " is-failed" : ""}`}
            data-tryon-progress="true"
            role="status"
          >
            {activeJob?.stage === "failed" ? (
              <div className="fc-tryon-progress-row">
                <span className="fc-tryon-status-err">
                  <AlertCircle size={14} aria-hidden="true" />
                  <span>{tx("canvasDag.tryon.stage.failed")}</span>
                </span>
              </div>
            ) : activeJob?.stage === "cancelled" ? (
              <div className="fc-tryon-progress-row">
                <span className="fc-tryon-status-muted">
                  {tx("canvasDag.tryon.stage.cancelled")}
                </span>
              </div>
            ) : (
              <>
                <div className="fc-tryon-milestones">
                  {stageSteps.map((st, idx) => {
                    const doneStep = currentStageIdx > idx;
                    const currentStep = currentStageIdx === idx;
                    return (
                      <span
                        key={st}
                        className={`fc-tryon-ms${doneStep ? " is-done" : ""}${currentStep ? " is-current" : ""}`}
                      >
                        {tx(`canvasDag.tryon.stage.${st}` as CanvasDagKey)}
                      </span>
                    );
                  })}
                </div>
                <div className="fc-tryon-progress-meta">
                  <span className="fc-tryon-elapsed">
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                    <span>{tx("canvasDag.tryon.elapsed", { seconds: elapsedSec })}</span>
                  </span>
                  <button
                    type="button"
                    className="fc-tryon-cancel-btn"
                    data-tryon-cancel="true"
                    onClick={handleCancelTryOn}
                  >
                    <Square size={12} aria-hidden="true" />
                    <span>{tx("canvasDag.tryon.cancel")}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        ) : null}

        {/* Engine Toggle + Run CTA + Quiet Measured Metrics Footer */}
        <div className="fc-tryon-runner">
          <div className="fc-tryon-runner-row">
            <div className="fc-tryon-engine-toggle" role="group">
              <button
                type="button"
                className={`fc-tryon-eng-btn${engineTier === "fast_3d_plus_photo" ? " is-active" : ""}`}
                data-tryon-engine="fast_3d_plus_photo"
                disabled={isRunning}
                onClick={() => setEngineTier("fast_3d_plus_photo")}
              >
                {tx("canvasDag.tryon.enginePhoto")}
              </button>
              <button
                type="button"
                className={`fc-tryon-eng-btn${engineTier === "fast_3d_only" ? " is-active" : ""}`}
                data-tryon-engine="fast_3d_only"
                disabled={isRunning}
                onClick={() => setEngineTier("fast_3d_only")}
              >
                {tx("canvasDag.tryon.engineFast3d")}
              </button>
            </div>

            <button
              type="button"
              className={`fc-tryon-run-btn${isOutdated ? " is-outdated" : ""}`}
              data-run-tryon="true"
              disabled={starting || isRunning}
              onClick={() => void handleRunTryOn()}
            >
              {starting || isRunning ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : isReady ? (
                <RefreshCw size={14} aria-hidden="true" />
              ) : (
                <Play size={14} aria-hidden="true" />
              )}
              <span>
                {isOutdated
                  ? tx("canvasDag.tryon.runOutdated")
                  : isReady
                    ? tx("canvasDag.tryon.runRerun")
                    : tx("canvasDag.tryon.runStart")}
              </span>
            </button>
          </div>

          <div className="fc-tryon-metrics" data-tryon-metrics="true">
            <span>{tx("canvasDag.tryon.metricHem", { cm: displayMetrics.hemWidthCm })}</span>
            <span>{tx("canvasDag.tryon.metricDrop", { cm: displayMetrics.verticalDropCm })}</span>
            <span>{tx("canvasDag.tryon.metricFolds", { count: displayMetrics.foldCount })}</span>
            <span>
              {tx("canvasDag.tryon.metricDrape", {
                pct: Math.round(displayMetrics.drapeRatio * 100),
              })}
            </span>
            {"clearanceCm" in displayMetrics && typeof displayMetrics.clearanceCm === "number" ? (
              <span>
                {tx("canvasDag.tryon.metricClearance", { cm: displayMetrics.clearanceCm })}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

function DetailTile({ inputs }: Pick<ResultProps, "inputs">) {
  const { t } = useI18n();
  const image = currentViews(inputs).plates[0]?.imageUrl;
  const zone = Object.keys(inputs.volume.ratios).at(-1) as Zone | undefined;
  const ratio = zone ? inputs.volume.ratios[zone] : undefined;
  const tier = fabricTier(inputs.fabric);
  const [preview, setPreview] = useState("");
  useEffect(() => {
    let closed = false;
    setPreview("");
    if (!image && zone && ratio) {
      void renderLocal3dThumbnailDataUrl({ zone, ratio, fabricTier: tier, mode: "quick" })
        .then(({ dataUrl }) => {
          if (!closed) setPreview(dataUrl);
        })
        .catch(() => {});
    }
    return () => {
      closed = true;
    };
  }, [image, zone, ratio, tier]);
  return image || preview ? (
    <img src={image || preview} className="fc-img" alt={t("road.views.detail")} />
  ) : (
    <img src={inputs.photo.image} className="fc-img fc-detail-crop" alt={t("road.views.front")} />
  );
}

export function SendCard({ selected, main, garment, inputs, delivery }: ResultProps) {
  const { t, locale } = useI18n();
  const { exporting, gallery, pack } = delivery;
  const tx = useCallback(
    (key: CanvasDagKey, params?: Record<string, string | number>) =>
      translateCanvasDag(t, locale, key, params),
    [t, locale],
  );

  return (
    <>
      {selected && main && (
        <div className="fc-context-bar">
          <button
            className="fc-ctx-btn is-cta"
            disabled={exporting}
            onClick={() => void pack(false)}
          >
            {exporting ? <Loader2 className="animate-spin" size={15} /> : <Download size={15} />}
            {t(exporting ? "road.send.exporting" : "road.option.draft")}
          </button>
          {gallery ? (
            <a
              className="fc-ctx-btn"
              data-send-lookbook-link="true"
              href={gallery}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={15} />
              {tx("canvasDag.send.openLookbookInline")}
            </a>
          ) : (
            <button
              type="button"
              className="fc-ctx-btn"
              disabled={exporting}
              onClick={() => void pack(true)}
            >
              {exporting ? (
                <Loader2 className="animate-spin" size={15} />
              ) : (
                <ExternalLink size={15} />
              )}
              {exporting ? tx("canvasDag.send.preparingLookbook") : t("road.send.lookbook")}
            </button>
          )}
        </div>
      )}
      <div className="fc-media">
        <div className="fc-lookbook">
          <div className="fc-lookbook-tall">
            <img src={garment.frontImage} alt={t("road.views.front")} className="fc-img" />
          </div>
          <div className="fc-lookbook-tall">
            {garment.backImage ? (
              <img src={garment.backImage} alt={t("road.views.back")} className="fc-img" />
            ) : (
              <div className="fc-empty-media">{t("road.views.missing")}</div>
            )}
          </div>
          <div className="fc-lookbook-sq">
            <img src={fabricUrl(inputs.fabric)} alt={t("road.step.fabric")} className="fc-img" />
          </div>
          <div className="fc-lookbook-sq">
            <DetailTile inputs={inputs} />
          </div>
        </div>
        {gallery ? (
          <a
            className="fc-send-inline-link"
            href={gallery}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={14} aria-hidden="true" />
            <span>{tx("canvasDag.send.openLookbookInline")}</span>
          </a>
        ) : null}
      </div>
    </>
  );
}
