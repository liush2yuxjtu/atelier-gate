import { TechnicalFlat } from "../elements/TechnicalFlat";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Columns2,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Square,
  Wind,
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
import { deriveGarmentDefaultRgb, useLiveFabricSnapshot } from "../../lib/liveFabricSnapshot";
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
  SEND_SLOT_ORDER,
  TRYON_CONTROL_LOCKS,
  buildGraphLineageSnapshot,
  currentViews,
  fabricTier,
  isOutput,
  isSatellite,
  resolveSendInputs,
  resolveSendSlotLedger,
  resolveTryOnInputs,
  sameLook,
  variantLetter,
  type Card,
  type Choices,
  type GraphLineageSnapshot,
  type Input,
  type LiveGraphConflict,
  type LiveGraphEvaluation,
  type NodeExcludeReason,
  type Road,
  type SendSlotId,
  type SendSlotLedgerEntry,
  type Step,
  type TryOnControlLock,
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
  controlLocks: readonly TryOnControlLock[];
  controlNote: string;
  avoidNote: string;
  liveGraphHash?: string;
}): string {
  const viewSet = currentViews(params.choices);
  const sig = JSON.stringify({
    ids: [...params.inputCardIds].sort(),
    liveGraphHash: params.liveGraphHash ?? "",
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
    controlLocks: [...params.controlLocks].sort(),
    controlNote: params.controlNote.trim(),
    avoidNote: params.avoidNote.trim(),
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

export type ExportSlotAssets = {
  fabricImageUrl?: string;
  tryonImageUrl?: string;
};

export function useExport(
  garment: GarmentPackage,
  inputs: Choices,
  graphLineage?: GraphLineageSnapshot,
  sendLedger?: SendSlotLedgerEntry[],
  slotAssets?: ExportSlotAssets,
) {
  const { locale } = useI18n();
  const pending = useRef<AbortController | null>(null);
  const [exporting, setExporting] = useState(false);
  const [failed, setFailed] = useState(false);
  const ledgerSig = sendLedger
    ? sendLedger
        .map((e) => `${e.slotId}:${e.status}:${e.sourceNodeIds.join(",")}:${e.assetUrl ?? ""}`)
        .join("|")
    : "";
  const revision = garment.designIntent?.history?.at(-1);
  const lineageHash = [revision?.at, garment.designIntent?.seal, locale, JSON.stringify(garment.intentSignals)].join(":") + `${graphLineage?.liveGraphHash ?? ""}#${ledgerSig}`;
  const [galleryRecord, setGalleryRecord] = useState<{
    inputs: Choices;
    hash: string;
    url: string;
  } | null>(null);
  const gallery =
    galleryRecord && sameLook(galleryRecord.inputs, inputs) && galleryRecord.hash === lineageHash
      ? galleryRecord.url
      : "";
  const [exported, setExported] = useState<{ inputs: Choices; hash: string } | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const done = !!exported && sameLook(exported.inputs, inputs) && exported.hash === lineageHash;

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
      const tryonFromLedger = sendLedger?.find((e) => e.slotId === "tryon")?.assetUrl;
      const resolvedTryonUrl = slotAssets?.tryonImageUrl || tryonFromLedger || undefined;
      const resolvedSlotAssets: ExportSlotAssets = {
        fabricImageUrl: slotAssets?.fabricImageUrl ?? fabricUrl(inputs.fabric),
        ...(resolvedTryonUrl ? { tryonImageUrl: resolvedTryonUrl } : {}),
      };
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
          ...(graphLineage ? { graphLineage } : {}),
          ...(sendLedger ? { deliveryLedger: sendLedger } : {}),
          slotAssets: resolvedSlotAssets,
        }),
      });
      if (!res.ok) throw new Error("Export unavailable");
      const receipt: HandoffPackReceipt = await res.json();
      if (controller.signal.aborted) return;
      if (preview) {
        if (!receipt.galleryUrl) throw new Error("Missing gallery");
        // Surface a real inline anchor link rather than opening a popup window
        setGalleryRecord({ url: receipt.galleryUrl, inputs, hash: lineageHash });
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
        setExported({ inputs, hash: lineageHash });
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
  garment?: GarmentPackage;
  hasExplicitFabric?: boolean;
  sloperId: SloperId;
  presetId: SloperPresetId;
  grainDeg: SloperGrainDeg;
  tier: FabricElasticityTier;
  ariaLabel: string;
  hintText: string;
}

function LiveSloperStage({
  garment,
  hasExplicitFabric = false,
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
  const baseFabricItem = useMemo(() => getFabricCatalogItem(presetId), [presetId]);
  const fabricItem = useMemo(() => {
    const defaultRgb = deriveGarmentDefaultRgb(garment, hasExplicitFabric);
    if (!defaultRgb) return baseFabricItem;
    return {
      ...baseFabricItem,
      optical: {
        ...baseFabricItem.optical,
        color: defaultRgb,
        sheen: Math.max(baseFabricItem.optical.sheen, 0.42),
      },
    };
  }, [baseFabricItem, garment, hasExplicitFabric]);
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
  onOpenControls?: () => void;
  onToggleInput?: (inputCardId: string) => void;
  onUpdateJob?: (job: TryOnJobResult | null) => void;
  onUpdateTryOnConfig?: (patch: {
    controlLocks?: TryOnControlLock[];
    controlNote?: string;
    avoidNote?: string;
  }) => void;
  onSelectConflictWinner?: (step: Input["kind"], winnerId: string) => void;
  onAddInputNode?: (kind: Step) => void;
};

export type TryOnControlsNodePanelProps = {
  node?: Card;
  road?: Road;
  garment: GarmentPackage;
  inputs: Choices;
  navigate: (kind: Step) => void;
  onToggleInput?: (inputCardId: string) => void;
  onUpdateJob?: (job: TryOnJobResult | null) => void;
  onUpdateTryOnConfig?: (patch: {
    controlLocks?: TryOnControlLock[];
    controlNote?: string;
    avoidNote?: string;
  }) => void;
  onSelectConflictWinner?: (step: Input["kind"], winnerId: string) => void;
  onAddInputNode?: (kind: Step) => void;
};

type SendCardProps = ResultProps & {
  node?: Card;
  road?: Road;
  hoveredSendSlot?: SendSlotId | null;
  onHoverSendSlot?: (slot: SendSlotId | null) => void;
  onFocusNode?: (nodeId: string) => void;
  onSelectConflictWinner?: (step: Input["kind"], winnerId: string) => void;
};

function BranchConflictBar({
  conflicts,
  road,
  locked,
  stepLabel,
  tx,
  onSelectConflictWinner,
}: {
  conflicts: readonly LiveGraphConflict[];
  road?: Road;
  locked?: boolean;
  stepLabel: (step: Step) => string;
  tx: (key: CanvasDagKey, params?: Record<string, string | number>) => string;
  onSelectConflictWinner?: (step: Input["kind"], winnerId: string) => void;
}) {
  if (conflicts.length === 0) return null;

  const formatLabel = (cardId: string, fallbackStep: Input["kind"]) => {
    const card = road?.cards.find((c) => c.id === cardId);
    if (!card || isSatellite(card.data)) {
      return `${stepLabel(fallbackStep)} ${cardId}`;
    }
    return `${stepLabel(card.data.kind)} ${variantLetter(card.index)}`;
  };

  return (
    <div
      className="fc-conflict-bar"
      data-branch-conflicts="true"
      role="region"
      aria-label={tx("canvasDag.lineage.conflictTitle", { step: stepLabel(conflicts[0].step) })}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {conflicts.map((conflict) => (
        <div
          key={conflict.step}
          className="fc-conflict-row"
          data-conflict-step={conflict.step}
          data-conflict-winner={conflict.winnerId}
          data-conflict-resolution={conflict.reason}
        >
          <span className="fc-conflict-title">
            {tx("canvasDag.lineage.conflictTitle", { step: stepLabel(conflict.step) })}
          </span>
          <div className="fc-conflict-chips">
            {conflict.liveCardIds.map((cardId) => {
              const isWinner = cardId === conflict.winnerId;
              const label = formatLabel(cardId, conflict.step);
              return (
                <button
                  key={cardId}
                  type="button"
                  className={`fc-conflict-chip${isWinner ? " is-active" : ""}`}
                  data-conflict-pick={`${conflict.step}:${cardId}`}
                  data-conflict-reason={isWinner ? conflict.reason : undefined}
                  aria-pressed={isWinner}
                  disabled={!onSelectConflictWinner || Boolean(locked)}
                  title={
                    isWinner
                      ? `${label} · ${tx("canvasDag.lineage.conflictActive")}`
                      : tx("canvasDag.lineage.conflictSwitch", { label })
                  }
                  onClick={() => onSelectConflictWinner?.(conflict.step, cardId)}
                >
                  {isWinner ? <Check size={12} aria-hidden="true" /> : null}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

type TryOnSplitBase = "reference" | "previous";

type TryOnUiSyncState = {
  engineTier: TryOnEngineTier;
  selectedVersionId: string | null;
  splitBase: TryOnSplitBase;
};

const tryOnUiStore = new Map<string, TryOnUiSyncState>();
const tryOnUiListeners = new Map<string, Set<() => void>>();
const activeTryOnPollers = new Set<string>();

function readTryOnUiSync(key: string, defaultEngine: TryOnEngineTier): TryOnUiSyncState {
  return (
    tryOnUiStore.get(key) ?? {
      engineTier: defaultEngine,
      selectedVersionId: null,
      splitBase: "reference",
    }
  );
}

function patchTryOnUiSync(
  key: string,
  defaultEngine: TryOnEngineTier,
  patch: Partial<TryOnUiSyncState>,
) {
  const prev = readTryOnUiSync(key, defaultEngine);
  const next: TryOnUiSyncState = { ...prev, ...patch };
  tryOnUiStore.set(key, next);
  tryOnUiListeners.get(key)?.forEach((fn) => fn());
}

function useTryOnUiSync(key: string, defaultEngine: TryOnEngineTier) {
  const [state, setState] = useState<TryOnUiSyncState>(() =>
    readTryOnUiSync(key, defaultEngine),
  );
  useEffect(() => {
    setState(readTryOnUiSync(key, defaultEngine));
    let listeners = tryOnUiListeners.get(key);
    if (!listeners) {
      listeners = new Set();
      tryOnUiListeners.set(key, listeners);
    }
    const listener = () => setState(readTryOnUiSync(key, defaultEngine));
    listeners.add(listener);
    return () => {
      listeners?.delete(listener);
      if (listeners && listeners.size === 0) tryOnUiListeners.delete(key);
    };
  }, [key, defaultEngine]);

  const setEngineTier = useCallback(
    (engineTier: TryOnEngineTier) => patchTryOnUiSync(key, defaultEngine, { engineTier }),
    [key, defaultEngine],
  );
  const setSelectedVersionId = useCallback(
    (selectedVersionId: string | null) =>
      patchTryOnUiSync(key, defaultEngine, { selectedVersionId }),
    [key, defaultEngine],
  );
  const setSplitBase = useCallback(
    (splitBase: TryOnSplitBase) => patchTryOnUiSync(key, defaultEngine, { splitBase }),
    [key, defaultEngine],
  );

  return {
    ...state,
    setEngineTier,
    setSelectedVersionId,
    setSplitBase,
  };
}

function mergeReadyHistory(
  lists: Array<readonly TryOnJobResult[] | undefined>,
  single?: TryOnJobResult | null,
): TryOnJobResult[] {
  const seen = new Set<string>();
  const combined: TryOnJobResult[] = [];
  const pushIfReady = (item: TryOnJobResult | null | undefined) => {
    if (!item || item.stage !== "ready" || seen.has(item.jobId)) return;
    seen.add(item.jobId);
    combined.push(item);
  };
  pushIfReady(single);
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) pushIfReady(item);
  }
  return combined.slice(0, 6);
}

function useTryOnController({
  node,
  road,
  garment,
  inputs,
  onUpdateJob,
  onUpdateTryOnConfig,
}: {
  node?: Card;
  road?: Road;
  garment: GarmentPackage;
  inputs: Choices;
  onUpdateJob?: (job: TryOnJobResult | null) => void;
  onUpdateTryOnConfig?: (patch: {
    controlLocks?: TryOnControlLock[];
    controlNote?: string;
    avoidNote?: string;
  }) => void;
}) {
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

  const resolved = useMemo(() => {
    if (road && node) return resolveTryOnInputs(road, node);
    return {
      choices: inputs,
      inputCards: [] as Card[],
      excludedCards: [] as Array<{ card: Card; reason: NodeExcludeReason }>,
      conflicts: [] as LiveGraphConflict[],
      evaluation: null as LiveGraphEvaluation | null,
    };
  }, [road, node, inputs]);

  const effectiveChoices = resolved.choices;
  const inputCards = resolved.inputCards;
  const excludedCards = resolved.excludedCards;
  const conflicts = resolved.conflicts;
  const evaluation = resolved.evaluation;
  const noPhotoPath = Boolean(road && node && evaluation && evaluation.sourcePhotoIds.length === 0);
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
  const persistedHistory: readonly TryOnJobResult[] =
    node?.data.kind === "tryon" && Array.isArray(node.data.jobHistory)
      ? node.data.jobHistory
      : [];
  const persistedControlLocks: readonly TryOnControlLock[] | undefined =
    node?.data.kind === "tryon" ? node.data.controlLocks : undefined;
  const persistedControlNote: string | undefined =
    node?.data.kind === "tryon" ? node.data.controlNote : undefined;
  const persistedAvoidNote: string | undefined =
    node?.data.kind === "tryon" ? node.data.avoidNote : undefined;

  const [localJob, setLocalJob] = useState<TryOnJobResult | null>(persistedJob);
  const [localReadyHistory, setLocalReadyHistory] = useState<TryOnJobResult[]>(() =>
    mergeReadyHistory([persistedHistory], persistedJob),
  );
  const [localControlLocks, setLocalControlLocks] = useState<TryOnControlLock[]>(() =>
    persistedControlLocks ? [...persistedControlLocks] : [...TRYON_CONTROL_LOCKS],
  );
  const [localControlNote, setLocalControlNote] = useState<string>(
    () => persistedControlNote ?? "",
  );
  const [localAvoidNote, setLocalAvoidNote] = useState<string>(() => persistedAvoidNote ?? "");

  useEffect(() => {
    setLocalJob(persistedJob);
    if (persistedJob?.stage === "ready") {
      setLocalReadyHistory((prev) => mergeReadyHistory([persistedHistory, prev], persistedJob));
    }
  }, [persistedJob, persistedHistory]);

  useEffect(() => {
    if (persistedControlLocks !== undefined) {
      setLocalControlLocks([...persistedControlLocks]);
    }
  }, [persistedControlLocks]);

  useEffect(() => {
    if (persistedControlNote !== undefined) {
      setLocalControlNote(persistedControlNote);
    }
  }, [persistedControlNote]);

  useEffect(() => {
    if (persistedAvoidNote !== undefined) {
      setLocalAvoidNote(persistedAvoidNote);
    }
  }, [persistedAvoidNote]);

  const activeJob = persistedJob ?? localJob;
  const activeControlLocks: readonly TryOnControlLock[] =
    persistedControlLocks ?? localControlLocks;
  const activeControlNote = persistedControlNote ?? localControlNote;
  const activeAvoidNote = persistedAvoidNote ?? localAvoidNote;

  const jobHistory = useMemo(
    () => mergeReadyHistory([persistedHistory, localReadyHistory], activeJob),
    [persistedHistory, localReadyHistory, activeJob],
  );

  const syncKey = node?.id ?? "tryon";
  const defaultEngine: TryOnEngineTier = activeJob?.engineTier ?? "fast_3d_plus_photo";
  const {
    engineTier,
    selectedVersionId,
    splitBase,
    setEngineTier,
    setSelectedVersionId,
    setSplitBase,
  } = useTryOnUiSync(syncKey, defaultEngine);

  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [starting, setStarting] = useState(false);

  const updateTryOnConfig = useCallback(
    (patch: {
      controlLocks?: TryOnControlLock[];
      controlNote?: string;
      avoidNote?: string;
    }) => {
      if (patch.controlLocks !== undefined) setLocalControlLocks(patch.controlLocks);
      if (patch.controlNote !== undefined) setLocalControlNote(patch.controlNote);
      if (patch.avoidNote !== undefined) setLocalAvoidNote(patch.avoidNote);
      onUpdateTryOnConfig?.(patch);
    },
    [onUpdateTryOnConfig],
  );

  const toggleTryOnLock = useCallback(
    (lock: TryOnControlLock) => {
      const exists = activeControlLocks.includes(lock);
      const next = TRYON_CONTROL_LOCKS.filter((item) =>
        item === lock ? !exists : activeControlLocks.includes(item),
      );
      updateTryOnConfig({ controlLocks: next });
    },
    [activeControlLocks, updateTryOnConfig],
  );

  const inputCardIds = useMemo(
    () =>
      road && node
        ? inputCards.map((c) => c.id)
        : inputCards.length > 0
          ? inputCards.map((c) => c.id)
          : ["photo", "views", "fabric", "volume", "details"],
    [road, node, inputCards],
  );

  const liveGraphHash = evaluation?.liveGraphHash ?? "";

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
        controlLocks: activeControlLocks,
        controlNote: activeControlNote,
        avoidNote: activeAvoidNote,
        liveGraphHash,
      }),
    [
      inputCardIds,
      effectiveChoices,
      sloperId,
      fabricPresetId,
      effectiveTier,
      grainDeg,
      engineTier,
      activeControlLocks,
      activeControlNote,
      activeAvoidNote,
      liveGraphHash,
    ],
  );

  const commitJob = useCallback(
    (next: TryOnJobResult | null) => {
      setLocalJob(next);
      if (next?.stage === "ready") {
        setLocalReadyHistory((prev) => mergeReadyHistory([prev], next));
        setSelectedVersionId(null);
      }
      onUpdateJob?.(next);
    },
    [onUpdateJob, setSelectedVersionId],
  );

  const isRunning = Boolean(activeJob && RUNNING_STAGES.has(activeJob.stage));
  const isReady = activeJob?.stage === "ready";
  const latestReadyJob: TryOnJobResult | null =
    activeJob?.stage === "ready" ? activeJob : (jobHistory[0] ?? null);
  const displayedJob: TryOnJobResult | null = useMemo(() => {
    if (selectedVersionId) {
      const matched = jobHistory.find((item) => item.jobId === selectedVersionId);
      if (matched) return matched;
    }
    return latestReadyJob;
  }, [selectedVersionId, jobHistory, latestReadyJob]);

  const isDisplayedReady = displayedJob?.stage === "ready";
  const isOutdated = Boolean(
    latestReadyJob && latestReadyJob.inputHash !== currentInputHash,
  );

  // Poll GET /api/tryon-jobs?id=<jobId> every 800ms while job is in-flight (deduped per jobId)
  const activeJobId = activeJob?.jobId ?? null;
  const activeJobStage = activeJob?.stage ?? null;
  useEffect(() => {
    if (!activeJobId || !activeJobStage || !RUNNING_STAGES.has(activeJobStage)) return;
    if (activeTryOnPollers.has(activeJobId)) return;
    activeTryOnPollers.add(activeJobId);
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
      activeTryOnPollers.delete(activeJobId);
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
    if (starting || isRunning || noPhotoPath) return;
    setStarting(true);
    const startedAt = Date.now();
    const graphLineage = road && node ? buildGraphLineageSnapshot(road, node.id) : undefined;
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
          controlLocks: [...activeControlLocks],
          controlNote: activeControlNote.trim(),
          avoidNote: activeAvoidNote.trim(),
          ...(graphLineage ? { graphLineage } : {}),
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
    activeAvoidNote,
    activeControlLocks,
    activeControlNote,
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
    node,
    noPhotoPath,
    road,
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

  const displayMetrics =
    isDisplayedReady && displayedJob?.metrics
      ? displayedJob.metrics
      : liveRestDeformed.metrics;
  const elapsedMs = activeJob
    ? (isRunning
        ? Math.max(0, nowTs - activeJob.startedAt)
        : (activeJob.elapsedMs ?? Math.max(0, activeJob.updatedAt - activeJob.startedAt)))
    : 0;
  const elapsedSec = (elapsedMs / 1000).toFixed(1);

  const stageSteps =
    (activeJob?.engineTier ?? engineTier) === "fast_3d_only"
      ? PROGRESS_STAGES_FAST
      : PROGRESS_STAGES_FULL;
  const currentStageIdx = activeJob ? stageSteps.indexOf(activeJob.stage) : -1;

  const volumeManifestSummary = useMemo(() => {
    const parts: string[] = [];
    if (effectiveChoices.volume.dials.length > 0) {
      parts.push(
        ...effectiveChoices.volume.dials
          .slice(0, 2)
          .map((d) => `${d.label} ${d.valueCm}cm`),
      );
    }
    const ratioEntries = Object.entries(effectiveChoices.volume.ratios);
    if (ratioEntries.length > 0) {
      parts.push(
        ...ratioEntries
          .slice(0, 2)
          .map(([zone, val]) => `${t(`road.volume.zone.${zone}` as MessageKey)} ×${val}`),
      );
    }
    if (parts.length === 0) {
      parts.push(t(`road.volume.zone.${effectiveChoices.volume.zone}` as MessageKey));
    }
    return parts.join(" · ");
  }, [effectiveChoices.volume, t]);

  const detailsManifestSummary = useMemo(() => {
    const d = effectiveChoices.details;
    const parts: string[] = [];
    if (d.sized) {
      parts.push(`${t(`road.details.fit.${d.fit}` as MessageKey)} ${d.size}`);
    }
    if (d.closure) {
      parts.push(t(`closure.${d.closure}` as MessageKey));
    }
    if (d.crafts.length > 0) {
      parts.push(`${t("road.details.modeCrafts")} ×${d.crafts.length}`);
    }
    if (parts.length === 0) {
      parts.push(t(`road.details.finish.${d.quality}` as MessageKey));
    }
    return parts.join(" · ");
  }, [effectiveChoices.details, t]);

  const locksManifestSummary = useMemo(() => {
    const countLabel = `${activeControlLocks.length}/${TRYON_CONTROL_LOCKS.length}`;
    if (activeControlLocks.length === 0) return countLabel;
    const labels = activeControlLocks
      .map((lock) => tx(`canvasDag.tryon.lock.${lock}` as CanvasDagKey))
      .join(" · ");
    return `${countLabel} · ${labels}`;
  }, [activeControlLocks, tx]);

  const formatCardPill = useCallback(
    (card: Card) => {
      if (isSatellite(card.data)) return card.id;
      const base = stepLabel(card.data.kind);
      const multi = (kindCounts[card.data.kind] ?? 0) > 1 || card.index > 0;
      return multi ? `${base} ${variantLetter(card.index)}` : base;
    },
    [kindCounts, stepLabel],
  );

  return {
    t,
    tx,
    stepLabel,
    inputCards,
    excludedCards,
    conflicts,
    noPhotoPath,
    wiredIdSet,
    allUpstreamCards,
    formatCardPill,
    sloperId,
    fabricPresetId,
    grainDeg,
    effectiveTier,
    sloperLabel,
    fabricLabel,
    displayMetrics,
    activeJob,
    jobHistory,
    displayedJob,
    isRunning,
    isReady,
    isDisplayedReady,
    isOutdated,
    starting,
    elapsedSec,
    stageSteps,
    currentStageIdx,
    activeControlLocks,
    activeControlNote,
    activeAvoidNote,
    toggleTryOnLock,
    updateTryOnConfig,
    engineTier,
    setEngineTier,
    selectedVersionId,
    setSelectedVersionId,
    splitBase,
    setSplitBase,
    handleRunTryOn,
    handleCancelTryOn,
    volumeManifestSummary,
    detailsManifestSummary,
    locksManifestSummary,
  };
}

export function TryOnCard({
  selected,
  main,
  garment,
  inputs,
  navigate,
  review,
  node,
  road,
  onOpenControls,
  onUpdateJob,
  onUpdateTryOnConfig,
}: TryOnCardProps) {
  const ctrl = useTryOnController({
    node,
    road,
    garment,
    inputs,
    onUpdateJob,
    onUpdateTryOnConfig,
  });
  const {
    t,
    tx,
    noPhotoPath,
    sloperId,
    fabricPresetId,
    grainDeg,
    effectiveTier,
    sloperLabel,
    fabricLabel,
    activeJob,
    jobHistory,
    displayedJob,
    isRunning,
    isReady,
    isDisplayedReady,
    isOutdated,
    starting,
    elapsedSec,
    stageSteps,
    currentStageIdx,
    splitBase,
    handleRunTryOn,
    handleCancelTryOn,
  } = ctrl;

  const [outputView, setOutputView] = useState<TryOnOutputView>("live3d");
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const splitStageRef = useRef<HTMLDivElement>(null);
  const splitDraggingRef = useRef<number | null>(null);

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

  // Keep output view aligned when user selects a historical version from TryOnControlsNodePanel
  useEffect(() => {
    if (!ctrl.selectedVersionId || !displayedJob) return;
    setOutputView((prev) => {
      if (prev === "photo" && displayedJob.tryonPhotoUrl) return "photo";
      if (prev === "triview" && displayedJob.sloperPngUrl) return "triview";
      if (displayedJob.tryonPhotoUrl) return "photo";
      if (displayedJob.sloperPngUrl) return "triview";
      return "live3d";
    });
  }, [ctrl.selectedVersionId, displayedJob]);

  // If selected view no longer has a real asset on the displayed run, fall back gracefully
  useEffect(() => {
    if (outputView === "photo" && !displayedJob?.tryonPhotoUrl) {
      setOutputView(displayedJob?.sloperPngUrl ? "triview" : "live3d");
    } else if (outputView === "triview" && !displayedJob?.sloperPngUrl) {
      setOutputView("live3d");
    }
  }, [outputView, displayedJob?.tryonPhotoUrl, displayedJob?.sloperPngUrl]);

  const hasPhotoOutput = Boolean(isDisplayedReady && displayedJob?.tryonPhotoUrl);
  const hasTriViewOutput = Boolean(isDisplayedReady && displayedJob?.sloperPngUrl);
  const showViewSwitchers = Boolean(isDisplayedReady && (hasPhotoOutput || hasTriViewOutput));

  const activeOutputUrl =
    outputView === "photo" && hasPhotoOutput
      ? displayedJob?.tryonPhotoUrl
      : outputView === "triview" && hasTriViewOutput
        ? displayedJob?.sloperPngUrl
        : undefined;
  const canSplitCompare = Boolean(
    isDisplayedReady && activeOutputUrl && (outputView === "photo" || outputView === "triview"),
  );
  const isSplitActive = splitOpen && canSplitCompare && Boolean(activeOutputUrl);

  const prevRunImageUrl = useMemo(() => {
    if (!displayedJob || jobHistory.length < 2) return undefined;
    const idx = jobHistory.findIndex((item) => item.jobId === displayedJob.jobId);
    const orderedOthers =
      idx >= 0
        ? [...jobHistory.slice(idx + 1), ...jobHistory.slice(0, idx).reverse()]
        : jobHistory.filter((item) => item.jobId !== displayedJob.jobId);
    for (const candidate of orderedOthers) {
      const img =
        outputView === "triview"
          ? (candidate.sloperPngUrl ?? candidate.tryonPhotoUrl)
          : (candidate.tryonPhotoUrl ?? candidate.sloperPngUrl);
      if (img) return img;
    }
    return undefined;
  }, [displayedJob, jobHistory, outputView]);

  const effectiveSplitBase: TryOnSplitBase =
    splitBase === "previous" && prevRunImageUrl ? "previous" : "reference";
  const compareBaseUrl =
    effectiveSplitBase === "previous" && prevRunImageUrl
      ? prevRunImageUrl
      : garment.frontImage;

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const rect = splitStageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setSplitPct(pct);
  }, []);

  return (
    <>
      {selected && (
        <div className="fc-context-bar">
          <span className="fc-verdict">{t(fitReading(garment))}</span>
          {main && (
            <>
              <span className="fc-ctx-sep" />
              <button type="button" className="fc-ctx-btn" onClick={() => navigate("fabric")}>
                {t("road.tryon.adjustFabric")}
              </button>
              <button type="button" className="fc-ctx-btn" onClick={() => navigate("volume")}>
                {t("road.tryon.adjustVolume")}
              </button>
              <button type="button" className="fc-ctx-btn" onClick={() => navigate("details")}>
                {t("road.tryon.adjustDetails")}
              </button>
              <button type="button" className="fc-ctx-btn is-cta" data-review-look="" onClick={review}>
                {t("road.tryon.approve")}
              </button>
            </>
          )}
        </div>
      )}

      <div
        className="fc-media fc-media-3d fc-media-pure fc-tryon-card"
        data-fit-preview="true"
        data-tryon-stage={activeJob?.stage ?? "idle"}
        onPointerDown={(e) => {
          if (
            (e.target as Element).closest(
              ".fc-tryon-split, .fc-tryon-capsule, .fc-tryon-progress-float",
            )
          ) {
            e.stopPropagation();
          }
        }}
      >
        <div className="fc-tryon-stage">
          {isSplitActive && activeOutputUrl ? (
            <div
              ref={splitStageRef}
              className="fc-tryon-split"
              data-tryon-split="true"
              onPointerDown={(e) => {
                if ((e.target as Element).closest("input")) return;
                e.stopPropagation();
                splitDraggingRef.current = e.pointerId;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateSplitFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (splitDraggingRef.current !== e.pointerId) return;
                e.stopPropagation();
                updateSplitFromClientX(e.clientX);
              }}
              onPointerUp={(e) => {
                if (splitDraggingRef.current === e.pointerId) {
                  splitDraggingRef.current = null;
                }
              }}
              onPointerCancel={(e) => {
                if (splitDraggingRef.current === e.pointerId) {
                  splitDraggingRef.current = null;
                }
              }}
              onLostPointerCapture={() => {
                splitDraggingRef.current = null;
              }}
            >
              <img
                src={activeOutputUrl}
                alt={tx("canvasDag.tryon.compareCurrent")}
                className={`fc-tryon-output-img${outputView === "triview" ? " is-contain" : ""}`}
                data-tryon-output={outputView}
                draggable={false}
              />
              <div
                className="fc-tryon-split-overlay"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <img
                  src={compareBaseUrl}
                  alt={tx(
                    effectiveSplitBase === "previous"
                      ? "canvasDag.tryon.comparePrev"
                      : "canvasDag.tryon.compareRef",
                  )}
                  className={`fc-tryon-output-img${outputView === "triview" && effectiveSplitBase === "previous" ? " is-contain" : ""}`}
                  draggable={false}
                />
              </div>
              <span className="fc-tryon-split-tag is-left">
                {tx(
                  effectiveSplitBase === "previous"
                    ? "canvasDag.tryon.comparePrev"
                    : "canvasDag.tryon.compareRef",
                )}
              </span>
              <span className="fc-tryon-split-tag is-right">
                {tx("canvasDag.tryon.compareCurrent")}
              </span>
              <div
                className="fc-tryon-split-divider"
                style={{ left: `${splitPct}%` }}
                aria-hidden="true"
              >
                <span className="fc-tryon-split-handle">
                  <Columns2 size={14} />
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(splitPct)}
                className="fc-tryon-split-range"
                data-tryon-split-slider="true"
                aria-label={tx("canvasDag.tryon.compareSplit")}
                onChange={(e) => setSplitPct(Number(e.target.value))}
              />
            </div>
          ) : outputView === "photo" && hasPhotoOutput && displayedJob?.tryonPhotoUrl ? (
            <img
              src={displayedJob.tryonPhotoUrl}
              alt={tx("canvasDag.tryon.viewPhoto")}
              className="fc-tryon-output-img"
              data-tryon-output="photo"
            />
          ) : outputView === "triview" && hasTriViewOutput && displayedJob?.sloperPngUrl ? (
            <img
              src={displayedJob.sloperPngUrl}
              alt={tx("canvasDag.tryon.viewTriView")}
              className="fc-tryon-output-img is-contain"
              data-tryon-output="triview"
            />
          ) : (
            <LiveSloperStage
              garment={garment}
              hasExplicitFabric={Boolean(
                inputs.fabric.sloperPresetId ||
                  inputs.fabric.swatch ||
                  inputs.fabric.drape?.selectedPresetId,
              )}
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

          {/* Slim transient frosted progress strip — ONLY while isRunning; auto-hides when ready */}
          {isRunning ? (
            <div
              className="fc-tryon-progress fc-tryon-progress-float"
              data-tryon-progress="true"
              role="status"
            >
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
            </div>
          ) : null}

          {/* ONE quiet frosted bottom glass capsule */}
          <div
            className="fc-pure-capsule fc-tryon-capsule"
            role="group"
            aria-label={tx("canvasDag.tryon.capsuleAria")}
            data-tryon-capsule="true"
          >
            <button
              type="button"
              className={`fc-pure-cap-btn is-primary${isOutdated ? " is-outdated" : ""}`}
              data-run-tryon="true"
              disabled={starting || isRunning || noPhotoPath}
              onClick={() => void handleRunTryOn()}
            >
              {starting || isRunning ? (
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              ) : isReady || jobHistory.length > 0 ? (
                <RefreshCw size={13} aria-hidden="true" />
              ) : (
                <Play size={13} aria-hidden="true" />
              )}
              <span>
                {isOutdated
                  ? tx("canvasDag.tryon.runOutdated")
                  : isReady || jobHistory.length > 0
                    ? tx("canvasDag.tryon.runRerun")
                    : tx("canvasDag.tryon.runStart")}
              </span>
            </button>

            {showViewSwitchers ? (
              <>
                <span className="fc-pure-cap-div" aria-hidden="true" />
                {hasPhotoOutput ? (
                  <button
                    type="button"
                    className={`fc-pure-cap-btn${outputView === "photo" ? " is-active" : ""}`}
                    data-tryon-view="photo"
                    onClick={() => setOutputView("photo")}
                  >
                    {tx("canvasDag.tryon.viewPhoto")}
                  </button>
                ) : null}
                {hasTriViewOutput ? (
                  <button
                    type="button"
                    className={`fc-pure-cap-btn${outputView === "triview" ? " is-active" : ""}`}
                    data-tryon-view="triview"
                    onClick={() => setOutputView("triview")}
                  >
                    {tx("canvasDag.tryon.viewTriView")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`fc-pure-cap-btn${outputView === "live3d" ? " is-active" : ""}`}
                  data-tryon-view="live3d"
                  onClick={() => {
                    setOutputView("live3d");
                    setSplitOpen(false);
                  }}
                >
                  {tx("canvasDag.tryon.viewInteractive3d")}
                </button>
                {canSplitCompare ? (
                  <button
                    type="button"
                    className={`fc-pure-cap-btn${isSplitActive ? " is-active" : ""}`}
                    data-tryon-split-toggle="true"
                    aria-pressed={isSplitActive}
                    onClick={() => setSplitOpen((prev) => !prev)}
                  >
                    <Columns2 size={13} aria-hidden="true" />
                    <span>
                      {tx(isSplitActive ? "canvasDag.tryon.compareExit" : "canvasDag.tryon.compareSplit")}
                    </span>
                  </button>
                ) : null}
              </>
            ) : null}

            <span className="fc-pure-cap-div" aria-hidden="true" />
            <button
              type="button"
              className="fc-pure-cap-btn is-icon-only"
              data-spawn-controls="tryon"
              aria-label={tx("canvasDag.visual.tuneTryOn")}
              title={tx("canvasDag.visual.tuneTryOn")}
              onClick={() => onOpenControls?.()}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export function TryOnControlsNodePanel({
  node,
  road,
  garment,
  inputs,
  navigate,
  onToggleInput,
  onUpdateJob,
  onUpdateTryOnConfig,
  onSelectConflictWinner,
  onAddInputNode,
}: TryOnControlsNodePanelProps) {
  const ctrl = useTryOnController({
    node,
    road,
    garment,
    inputs,
    onUpdateJob,
    onUpdateTryOnConfig,
  });
  const {
    tx,
    stepLabel,
    inputCards,
    excludedCards,
    conflicts,
    noPhotoPath,
    wiredIdSet,
    allUpstreamCards,
    formatCardPill,
    grainDeg,
    sloperLabel,
    fabricLabel,
    displayMetrics,
    activeJob,
    jobHistory,
    displayedJob,
    isRunning,
    isReady,
    isOutdated,
    starting,
    elapsedSec,
    activeControlLocks,
    activeControlNote,
    activeAvoidNote,
    toggleTryOnLock,
    updateTryOnConfig,
    engineTier,
    setEngineTier,
    setSelectedVersionId,
    splitBase,
    setSplitBase,
    handleRunTryOn,
    handleCancelTryOn,
    volumeManifestSummary,
    detailsManifestSummary,
  } = ctrl;

  const hasPreviousRun = jobHistory.length >= 2;
  const effectiveSplitBase: TryOnSplitBase =
    splitBase === "previous" && hasPreviousRun ? "previous" : "reference";

  return (
    <div
      className="fc-ctrl-panel fc-ctrl-tryon"
      data-tryon-controls-panel="true"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* 1. Diamond Conflict Resolution Bar */}
      {conflicts.length > 0 ? (
        <div className="fc-ctrl-section">
          <BranchConflictBar
            conflicts={conflicts}
            road={road}
            locked={node?.locked}
            stepLabel={stepLabel}
            tx={tx}
            onSelectConflictWinner={onSelectConflictWinner}
          />
        </div>
      ) : null}

      {/* 2. Wired Inputs, Excluded Count & Multi-Input Toggles */}
      <div
        className="fc-ctrl-section"
        role="group"
        aria-label={tx("canvasDag.tryon.wirePickerLabel")}
        data-tryon-inputs="true"
      >
        <div className="fc-ctrl-row-head">
          <span className="fc-dock-label">
            {tx("canvasDag.tryon.inputsLabel", {
              count: road && node ? inputCards.length : INPUT_STEPS.length,
            })}
          </span>
          {noPhotoPath ? (
            <span className="fc-excluded-note" data-tryon-no-photo="true">
              {tx("canvasDag.lineage.reason.no_input_source")}
            </span>
          ) : null}
          {excludedCards.length > 0 ? (
            <span className="fc-excluded-note" data-excluded-count={excludedCards.length}>
              {tx("canvasDag.lineage.excludedCount", { count: excludedCards.length })}
            </span>
          ) : null}
        </div>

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
                onClick={() => onAddInputNode(step)}
              >
                <Plus size={12} aria-hidden="true" />
                <span>{tx("canvasDag.tryon.addUpstream", { step: stepLabel(step) })}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* 3. 5 Try-On Control Locks + Director Note & Avoid Inputs */}
      <div
        className="fc-ctrl-section"
        role="group"
        aria-label={tx("canvasDag.tryon.controlsToggle")}
      >
        <span className="fc-dock-label">
          <Lock size={13} aria-hidden="true" />
          <span>{tx("canvasDag.tryon.controlsToggle")}</span>
        </span>
        <div className="fc-tryon-lock-grid">
          {TRYON_CONTROL_LOCKS.map((lock) => {
            const locked = activeControlLocks.includes(lock);
            return (
              <button
                key={lock}
                type="button"
                className={`fc-lock-chip${locked ? " is-active" : ""}`}
                data-tryon-lock={lock}
                aria-pressed={locked}
                onClick={() => toggleTryOnLock(lock)}
              >
                {locked ? <Lock size={12} aria-hidden="true" /> : null}
                <span>{tx(`canvasDag.tryon.lock.${lock}` as CanvasDagKey)}</span>
              </button>
            );
          })}
        </div>
        <input
          type="text"
          className="fc-input fc-dock-input"
          data-tryon-note-input="true"
          value={activeControlNote}
          aria-label={tx("canvasDag.tryon.notePlaceholder")}
          placeholder={tx("canvasDag.tryon.notePlaceholder")}
          onChange={(e) => updateTryOnConfig({ controlNote: e.target.value })}
        />
        <input
          type="text"
          className="fc-input fc-dock-input"
          data-tryon-avoid-input="true"
          value={activeAvoidNote}
          aria-label={tx("canvasDag.tryon.avoidPlaceholder")}
          placeholder={tx("canvasDag.tryon.avoidPlaceholder")}
          onChange={(e) => updateTryOnConfig({ avoidNote: e.target.value })}
        />
      </div>

      {/* 4. 3-Row Icon-Led Live Input Manifest with Icon Jump-to-Edit Links */}
      <div className="fc-ctrl-section" data-tryon-manifest="true">
        <div className="fc-tryon-manifest-row">
          <span className="fc-tryon-manifest-icon" title={tx("canvasDag.tryon.manifestSloper")}>
            <Layers size={14} aria-hidden="true" />
          </span>
          <span className="fc-tryon-manifest-v">{`${sloperLabel} · ${fabricLabel} · ${grainDeg}°`}</span>
          <button
            type="button"
            className="fc-tryon-manifest-edit is-icon-only"
            aria-label={tx("canvasDag.tryon.jumpEdit")}
            title={tx("canvasDag.tryon.jumpEdit")}
            onClick={() => navigate("fabric")}
          >
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>
        <div className="fc-tryon-manifest-row">
          <span className="fc-tryon-manifest-icon" title={tx("canvasDag.tryon.manifestVolume")}>
            <Wind size={14} aria-hidden="true" />
          </span>
          <span className="fc-tryon-manifest-v">{volumeManifestSummary}</span>
          <button
            type="button"
            className="fc-tryon-manifest-edit is-icon-only"
            aria-label={tx("canvasDag.tryon.jumpEdit")}
            title={tx("canvasDag.tryon.jumpEdit")}
            onClick={() => navigate("volume")}
          >
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>
        <div className="fc-tryon-manifest-row">
          <span className="fc-tryon-manifest-icon" title={tx("canvasDag.tryon.manifestDetails")}>
            <SlidersHorizontal size={14} aria-hidden="true" />
          </span>
          <span className="fc-tryon-manifest-v">{detailsManifestSummary}</span>
          <button
            type="button"
            className="fc-tryon-manifest-edit is-icon-only"
            aria-label={tx("canvasDag.tryon.jumpEdit")}
            title={tx("canvasDag.tryon.jumpEdit")}
            onClick={() => navigate("details")}
          >
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 5. Engine Tier Switcher, Run/Cancel, Version History, Split Baseline & Drape Metrics */}
      <div className="fc-ctrl-section">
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

          {isRunning ? (
            <button
              type="button"
              className="fc-tryon-cancel-btn"
              data-tryon-cancel="true"
              onClick={handleCancelTryOn}
            >
              <Square size={12} aria-hidden="true" />
              <span>{`${tx("canvasDag.tryon.cancel")} · ${tx("canvasDag.tryon.elapsed", { seconds: elapsedSec })}`}</span>
            </button>
          ) : (
            <button
              type="button"
              className={`fc-tryon-run-btn${isOutdated ? " is-outdated" : ""}`}
              data-run-tryon="true"
              disabled={starting || noPhotoPath}
              onClick={() => void handleRunTryOn()}
            >
              {starting ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : isReady || jobHistory.length > 0 ? (
                <RefreshCw size={14} aria-hidden="true" />
              ) : (
                <Play size={14} aria-hidden="true" />
              )}
              <span>
                {isOutdated
                  ? tx("canvasDag.tryon.runOutdated")
                  : isReady || jobHistory.length > 0
                    ? tx("canvasDag.tryon.runRerun")
                    : tx("canvasDag.tryon.runStart")}
              </span>
            </button>
          )}
        </div>

        {activeJob?.stage === "failed" ? (
          <div className="fc-tryon-status-err" role="status">
            <AlertCircle size={14} aria-hidden="true" />
            <span>{tx("canvasDag.tryon.stage.failed")}</span>
          </div>
        ) : activeJob?.stage === "cancelled" ? (
          <div className="fc-tryon-status-muted" role="status">
            {tx("canvasDag.tryon.stage.cancelled")}
          </div>
        ) : null}

        {jobHistory.length >= 1 ? (
          <div className="fc-ctrl-history-row" data-tryon-history="true">
            <div className="fc-tryon-version-strip" role="group" aria-label={tx("canvasDag.tryon.historyLabel")}>
              <span className="fc-tryon-history-label">{tx("canvasDag.tryon.historyLabel")}</span>
              {jobHistory.map((job, idx) => {
                const isCurrent = displayedJob?.jobId === job.jobId;
                const versionNum = jobHistory.length - idx;
                return (
                  <button
                    key={job.jobId}
                    type="button"
                    className={`fc-tryon-ver-chip${isCurrent ? " is-active" : ""}`}
                    data-tryon-version={job.jobId}
                    aria-pressed={isCurrent}
                    onClick={() => setSelectedVersionId(job.jobId)}
                  >
                    {tx("canvasDag.tryon.runVersion", { n: versionNum })}
                  </button>
                );
              })}
            </div>

            <div className="fc-tryon-split-base-bar" role="group" aria-label={tx("canvasDag.tryon.compareSplit")}>
              <button
                type="button"
                className={`fc-dock-seg-btn${effectiveSplitBase === "reference" ? " is-active" : ""}`}
                data-tryon-split-base="reference"
                aria-pressed={effectiveSplitBase === "reference"}
                onClick={() => setSplitBase("reference")}
              >
                {tx("canvasDag.tryon.compareRef")}
              </button>
              <button
                type="button"
                className={`fc-dock-seg-btn${effectiveSplitBase === "previous" ? " is-active" : ""}`}
                data-tryon-split-base="previous"
                aria-pressed={effectiveSplitBase === "previous"}
                disabled={!hasPreviousRun}
                onClick={() => setSplitBase("previous")}
              >
                {tx("canvasDag.tryon.comparePrev")}
              </button>
            </div>
          </div>
        ) : null}

        <div className="fc-tryon-metrics" data-tryon-metrics="true">
          <span>{tx("canvasDag.tryon.metricHem", { cm: displayMetrics.hemWidthCm })}</span>
          <span>{tx("canvasDag.tryon.metricDrop", { cm: displayMetrics.verticalDropCm })}</span>
          <span>{tx("canvasDag.tryon.metricFolds", { count: displayMetrics.foldCount })}</span>
          <span>
            {tx("canvasDag.tryon.metricDrape", {
              pct: Math.round(displayMetrics.drapeRatio * 100),
            })}
          </span>
        </div>
      </div>
    </div>
  );
}

function DetailTile({
  inputs,
  assetUrl,
}: Pick<ResultProps, "inputs"> & { assetUrl?: string }) {
  const { t } = useI18n();
  const image = assetUrl || currentViews(inputs).plates[0]?.imageUrl;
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
    <TechnicalFlat src={image || preview} className="fc-img fc-send-slot-flat" alt={t("road.views.detail")} />
  ) : inputs.photo.image ? (
    <img src={inputs.photo.image} className="fc-img fc-detail-crop" alt={t("road.views.front")} draggable={false} />
  ) : (
    <span className="fc-send-slot-placeholder" aria-hidden="true">
      <ImageIcon size={18} strokeWidth={1.6} />
    </span>
  );
}

function SlotMissingSilhouette({ slotId }: { slotId: "back" | "tryon" }) {
  if (slotId === "back") {
    return (
      <span className="fc-send-slot-placeholder is-silhouette" aria-hidden="true">
        <svg viewBox="0 0 64 88" width="44" height="60" fill="none">
          <path
            d="M21 16 C25 22 39 22 43 16 L50 22 L47 36 L42 35 L43 52 L48 80 L16 80 L21 52 L22 35 L17 36 L14 22 Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="3.5 3"
            strokeLinejoin="round"
          />
          <path
            d="M32 21 L32 45"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeDasharray="2 2.5"
            opacity="0.6"
          />
        </svg>
      </span>
    );
  }
  return (
    <span className="fc-send-slot-placeholder is-silhouette" aria-hidden="true">
      <svg viewBox="0 0 64 88" width="44" height="60" fill="none">
        <circle cx="32" cy="14" r="5.5" stroke="currentColor" strokeWidth="1.4" opacity="0.7" />
        <path
          d="M21 25 C25 29 39 29 43 25 L49 38 L44 40 L41 33 L42 52 L47 80 L17 80 L22 52 L23 33 L20 40 L15 38 Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="3.5 3"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function fallbackStepForSlot(slotId: SendSlotId): Step {
  switch (slotId) {
    case "front":
      return "photo";
    case "back":
      return "views";
    case "fabric":
      return "fabric";
    case "tryon":
      return "tryon";
    case "detail":
      return "details";
  }
}

export function SendCard({
  selected,
  main,
  garment,
  inputs,
  navigate,
  delivery,
  node,
  road,
  hoveredSendSlot,
  onHoverSendSlot,
  onFocusNode,
  onSelectConflictWinner,
}: SendCardProps) {
  const { t, locale } = useI18n();
  const { exporting, gallery, pack } = delivery;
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
  const sendResolved = useMemo(
    () => (road && node ? resolveSendInputs(road, node) : null),
    [road, node],
  );
  const effectiveInputs = sendResolved?.choices ?? inputs;
  const conflicts = sendResolved?.conflicts ?? [];
  const excludedCards = sendResolved?.excludedCards ?? [];
  const showLineageBar = conflicts.length > 0 || excludedCards.length > 0;
  const slotLedger = useMemo<SendSlotLedgerEntry[]>(() => {
    if (road && node) return resolveSendSlotLedger(road, node, garment);
    return SEND_SLOT_ORDER.map((slotId) => {
      const hasAsset =
        slotId === "front"
          ? Boolean(garment.frontImage)
          : slotId === "back"
            ? Boolean(garment.backImage)
            : slotId === "fabric" || slotId === "detail";
      const zipPath =
        slotId === "front"
          ? "images/01_reference_front.jpg"
          : slotId === "back"
            ? "images/02_reference_back.jpg"
            : slotId === "fabric"
              ? "images/03_fabric_drape.webp"
              : slotId === "tryon"
                ? "images/05_tryon_look.png"
                : "images/04_design_detail.svg";
      return {
        slotId,
        sourceNodeIds: [],
        wired: true,
        hasAsset,
        status: hasAsset ? "ready" : "missing_asset",
        zipPath,
      };
    });
  }, [road, node, garment]);

  const livePresetSnap = useLiveFabricSnapshot(
    effectiveInputs.fabric.sloperPresetId
      ? `${garment.id}:${effectiveInputs.fabric.sloperPresetId}`
      : "",
  );
  const liveGarmentSnap = useLiveFabricSnapshot(garment.id);
  const realFabricSnapshot = livePresetSnap || liveGarmentSnap;

  const renderSlotVisual = (entry: SendSlotLedgerEntry) => {
    switch (entry.slotId) {
      case "front": {
        const src = garment.frontImage || entry.assetUrl || "";
        return src ? (
          <img src={src} alt="" className="fc-img" draggable={false} />
        ) : (
          <span className="fc-send-slot-placeholder" aria-hidden="true">
            <ImageIcon size={18} strokeWidth={1.6} />
          </span>
        );
      }
      case "back": {
        const src = garment.backImage || entry.assetUrl || "";
        return src ? (
          <img src={src} alt="" className="fc-img" draggable={false} />
        ) : (
          <SlotMissingSilhouette slotId="back" />
        );
      }
      case "fabric":
        return realFabricSnapshot ? (
          <img
            src={realFabricSnapshot}
            alt=""
            className="fc-img"
            draggable={false}
          />
        ) : (
          <SlotMissingSilhouette slotId="tryon" />
        );
      case "tryon":
        return entry.assetUrl ? (
          <img src={entry.assetUrl} alt="" className="fc-img" draggable={false} />
        ) : (
          <SlotMissingSilhouette slotId="tryon" />
        );
      case "detail":
        return <DetailTile inputs={effectiveInputs} assetUrl={entry.assetUrl} />;
    }
  };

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
      <div className="fc-media fc-media-pure fc-send-card">
        {showLineageBar ? (
          <div
            className="fc-send-lineage-bar"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <BranchConflictBar
              conflicts={conflicts}
              road={road}
              locked={node?.locked}
              stepLabel={stepLabel}
              tx={tx}
              onSelectConflictWinner={onSelectConflictWinner}
            />
            {excludedCards.length > 0 ? (
              <div className="fc-send-lineage-meta">
                <span className="fc-excluded-note" data-excluded-count={excludedCards.length}>
                  {tx("canvasDag.lineage.excludedCount", { count: excludedCards.length })}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="fc-lookbook fc-send-ledger" data-send-ledger="true">
          {slotLedger.map((entry) => {
            const slotName = tx(`canvasDag.send.slot.${entry.slotId}` as CanvasDagKey);
            const statusText = tx(`canvasDag.send.status.${entry.status}` as CanvasDagKey);
            const slotAria = tx("canvasDag.send.slotAria", {
              slot: slotName,
              status: statusText,
            });
            const isHighlighted = hoveredSendSlot === entry.slotId;
            return (
              <button
                key={entry.slotId}
                type="button"
                className={`fc-send-slot${isHighlighted ? " is-highlighted" : ""}`}
                data-send-slot={entry.slotId}
                data-slot-status={entry.status}
                data-slot-sources={entry.sourceNodeIds.join(",")}
                aria-label={slotAria}
                title={`${slotAria} · ${entry.zipPath}`}
                onMouseEnter={() => onHoverSendSlot?.(entry.slotId)}
                onMouseLeave={() => onHoverSendSlot?.(null)}
                onFocus={() => onHoverSendSlot?.(entry.slotId)}
                onBlur={() => onHoverSendSlot?.(null)}
                onClick={() => {
                  const primarySourceId = entry.sourceNodeIds[0];
                  if (primarySourceId && onFocusNode) {
                    onFocusNode(primarySourceId);
                  } else {
                    navigate(fallbackStepForSlot(entry.slotId));
                  }
                }}
              >
                {renderSlotVisual(entry)}
                <span className="fc-send-slot-caption" aria-hidden="true">{slotName}</span>
                <span
                  className="fc-send-slot-dot"
                  data-slot-dot={entry.status}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
        <div
          className="fc-send-footer"
          data-send-capsule="true"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="fc-pure-cap-btn is-primary"
            disabled={exporting}
            aria-label={t("road.option.draft")}
            title={t("road.option.draft")}
            onClick={() => void pack(false)}
          >
            {exporting ? (
              <Loader2 className="animate-spin" size={13} aria-hidden="true" />
            ) : (
              <Download size={13} aria-hidden="true" />
            )}
            <span>{exporting ? `${tx("canvasDag.visual.draftShort")}…` : tx("canvasDag.visual.draftShort")}</span>
          </button>
          <span className="fc-pure-cap-div" aria-hidden="true" />
          {gallery ? (
            <a
              className="fc-pure-cap-btn"
              data-send-lookbook-link="true"
              href={gallery}
              target="_blank"
              rel="noreferrer"
              aria-label={t("road.send.lookbook")}
              title={t("road.send.lookbook")}
            >
              <ExternalLink size={13} aria-hidden="true" />
              <span>{tx("canvasDag.visual.bookShort")}</span>
            </a>
          ) : (
            <button
              type="button"
              className="fc-pure-cap-btn"
              disabled={exporting}
              aria-label={t("road.send.lookbook")}
              title={t("road.send.lookbook")}
              onClick={() => void pack(true)}
            >
              {exporting ? (
                <Loader2 className="animate-spin" size={13} aria-hidden="true" />
              ) : (
                <ExternalLink size={13} aria-hidden="true" />
              )}
              <span>{exporting ? `${tx("canvasDag.visual.bookShort")}…` : tx("canvasDag.visual.bookShort")}</span>
            </button>
          )}
        </div>
      </div>
    </>
  );
}
