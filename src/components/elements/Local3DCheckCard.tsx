import {
  Check,
  ChevronDown,
  Flame,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LOCAL_CHECK_SEAM_TOLERANCE_CM,
  LOCAL_CHECK_ZONES,
  LOCAL_CHECK_ZONE_PRESETS,
  validateLocalCheck,
} from "../../../shared/garment-spec.mjs";
import { useI18n, type MessageKey } from "../../lib/i18n";
import {
  initLocal3dEngine,
  renderLocal3dThumbnailDataUrl,
  renderLocal3dToCanvas,
  type Local3dMode,
  type Local3dRenderResult,
} from "../../lib/local3dEngine";
import type {
  FabricElasticityTier,
  GarmentPackage,
  LocalCheckMode,
  LocalCheckReceipt,
  LocalCheckStatus,
} from "../../lib/types";
import "../../styles/local-3d-check.css";

type PresetZoneId = (typeof LOCAL_CHECK_ZONES)[number];

export interface Local3DCheckCardProps {
  garment: GarmentPackage;
  fabricTier: FabricElasticityTier;
  lockedChecks: LocalCheckReceipt[];
  externalZone?: string | null;
  onLockCheck: (receipt: LocalCheckReceipt) => void;
  onRemoveCheck?: (zone: string) => void;
}

const DEFAULT_CAMERA_BY_ZONE: Record<PresetZoneId, readonly [number, number]> = {
  "flare-sleeve": [0.3, 0.24],
  "pleated-collar": [0.34, 0.42],
  "local-pleat": [0.35, 0.2],
  "hem-drape": [0.28, 0.22],
  "elastic-cuff": [0.28, 0.24],
};

const ZONE_LABEL_KEYS: Record<PresetZoneId, MessageKey> = {
  "flare-sleeve": "l3d.zone.flare-sleeve",
  "pleated-collar": "l3d.zone.pleated-collar",
  "local-pleat": "l3d.zone.local-pleat",
  "hem-drape": "l3d.zone.hem-drape",
  "elastic-cuff": "l3d.zone.elastic-cuff",
};

const SWEEP_TIER_KEYS: readonly MessageKey[] = [
  "l3d.sweep.0",
  "l3d.sweep.1",
  "l3d.sweep.2",
  "l3d.sweep.3",
];

const FABRIC_TIER_KEYS: Record<FabricElasticityTier, MessageKey> = {
  none: "l3d.tier.none",
  slight: "l3d.tier.slight",
  medium: "l3d.tier.medium",
  high: "l3d.tier.high",
};

function clampRatio(value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  return Math.round(clamped * 10) / 10;
}

function parseEdgeInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function toReceiptMode(mode: Local3dMode): LocalCheckMode {
  return mode === "gpu-5mm" ? "gpu-5mm" : "quick";
}

/**
 * Compute D1 bare-probability uncertainty hints across the 4 sweep presets
 * from existing garment cues. Abstains honestly (returns null) when cues are
 * absent or top probability falls below the 45% floor, and suppresses 0%/100%
 * extremes symmetrically.
 */
function computeSweepHints(
  zone: PresetZoneId,
  sweeps: readonly number[],
  garment: GarmentPackage,
  fabricTier: FabricElasticityTier,
): Record<string, number> | null {
  if (!garment.frontImage) return null;

  let targetRatio: number | null = null;
  let signalStrength = 0;

  if (zone === "flare-sleeve") {
    if (garment.sleeveCut === "bell_flare") {
      targetRatio = 2.5;
      signalStrength = 2.6;
    } else if (garment.sleeveCut === "bishop_puff") {
      targetRatio = 2.1;
      signalStrength = 2.2;
    } else if (garment.sleeveCut === "dolman") {
      targetRatio = 1.9;
      signalStrength = 1.8;
    } else if (garment.garmentSpec?.feel?.fullnessRatio) {
      targetRatio = garment.garmentSpec.feel.fullnessRatio;
      signalStrength = 1.7;
    }
  } else if (zone === "elastic-cuff") {
    if (garment.cuffFinish === "elastic_gather") {
      targetRatio = fabricTier === "high" ? 1.8 : 2.2;
      signalStrength = 2.5;
    } else if (garment.garmentSpec?.feel?.cuffContractionRatio && garment.garmentSpec.feel.cuffContractionRatio < 0.95) {
      targetRatio = garment.garmentSpec.feel.cuffContractionRatio <= 0.75 ? 2.5 : 1.9;
      signalStrength = 2.0;
    }
  } else if (zone === "pleated-collar" || zone === "local-pleat") {
    if (garment.ruchingStyle && garment.ruchingStyle !== "smooth") {
      const density = Number.isFinite(garment.ruchingDensity) ? garment.ruchingDensity : 55;
      const minSweep = sweeps[0] ?? 1.3;
      const maxSweep = sweeps[sweeps.length - 1] ?? 2.6;
      targetRatio = minSweep + ((Math.max(10, Math.min(95, density)) - 10) / 85) * (maxSweep - minSweep);
      signalStrength = 2.1;
    }
  } else if (zone === "hem-drape") {
    if (garment.silhouette === "draped") {
      targetRatio = 1.9;
      signalStrength = 2.3;
    } else if (garment.silhouette === "architectural") {
      targetRatio = 2.2;
      signalStrength = 2.0;
    } else if (garment.silhouette === "skimming") {
      targetRatio = 1.5;
      signalStrength = 1.8;
    }
  }

  if (targetRatio === null || signalStrength <= 0) return null;

  const weights = sweeps.map((r) => Math.exp(-Math.pow((r - targetRatio) * signalStrength, 2)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return null;

  const probs = weights.map((w) => w / total);
  const topProb = Math.max(...probs);
  if (topProb < 0.45) return null;

  const map: Record<string, number> = {};
  sweeps.forEach((r, idx) => {
    // Symmetric extreme suppression: omit <= 12% and cap displayed hint <= 92%
    const pct = Math.min(92, Math.round(probs[idx] * 100));
    if (pct >= 14) {
      map[r.toFixed(1)] = pct;
    }
  });
  return Object.keys(map).length > 0 ? map : null;
}

export function Local3DCheckCard({
  garment,
  fabricTier,
  lockedChecks,
  externalZone,
  onLockCheck,
  onRemoveCheck,
}: Local3DCheckCardProps) {
  const { t } = useI18n();

  const lockedByZone = useMemo(() => {
    const map = new Map<string, LocalCheckReceipt>();
    for (const item of lockedChecks) {
      map.set(item.zone, item);
    }
    return map;
  }, [lockedChecks]);

  const [zone, setZone] = useState<PresetZoneId>(() => {
    if (externalZone && (LOCAL_CHECK_ZONES as readonly string[]).includes(externalZone)) {
      return externalZone as PresetZoneId;
    }
    const firstLocked = LOCAL_CHECK_ZONES.find((z) => lockedChecks.some((c) => c.zone === z));
    return firstLocked ?? "flare-sleeve";
  });

  useEffect(() => {
    if (externalZone && (LOCAL_CHECK_ZONES as readonly string[]).includes(externalZone)) {
      setZone(externalZone as PresetZoneId);
    }
  }, [externalZone]);

  const preset = LOCAL_CHECK_ZONE_PRESETS[zone];
  const existingLock = lockedByZone.get(zone);

  const [ratio, setRatio] = useState<number>(() =>
    existingLock ? clampRatio(existingLock.ratio, preset.min, preset.max) : preset.defaultRatio,
  );
  const [mode, setMode] = useState<Local3dMode>(() =>
    existingLock ? existingLock.mode : preset.requires5mm ? "gpu-5mm" : "quick",
  );
  const [showStrain, setShowStrain] = useState(false);
  const [orbit, setOrbit] = useState<{ yaw: number; pitch: number } | null>(null);
  const [isOrbiting, setIsOrbiting] = useState(false);

  const [seamOpen, setSeamOpen] = useState(() =>
    Boolean(existingLock?.finishedEdgeCm != null || existingLock?.pairedEdgeCm != null),
  );
  const [finishedEdgeInput, setFinishedEdgeInput] = useState(() =>
    existingLock?.finishedEdgeCm != null ? String(existingLock.finishedEdgeCm) : "",
  );
  const [pairedEdgeInput, setPairedEdgeInput] = useState(() =>
    existingLock?.pairedEdgeCm != null ? String(existingLock.pairedEdgeCm) : "",
  );

  // Never auto-confirm: unlocked zones start as "guessed" until designer toggles or loads confirmed lock
  const [draftStatus, setDraftStatus] = useState<Exclude<LocalCheckStatus, "conflict">>(() =>
    existingLock?.status === "confirmed" ? "confirmed" : "guessed",
  );

  const renderParams = useMemo(() => ({ zone, ratio, fabricTier, mode, orbit, showStrain }),
    [zone, ratio, fabricTier, mode, orbit, showStrain]);
  const [engineReady, setEngineReady] = useState(false);
  const [renderedFrame, setRenderedFrame] = useState<{
    params: typeof renderParams;
    result: Local3dRenderResult;
  } | null>(null);
  const lastResult = renderedFrame?.params === renderParams ? renderedFrame.result : null;
  const [isRendering, setIsRendering] = useState(false);
  const [refImgError, setRefImgError] = useState(false);
  const [justLocked, setJustLocked] = useState(false);
  const [sweepThumbs, setSweepThumbs] = useState<Record<string, string>>({});

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stagePaneRef = useRef<HTMLDivElement | null>(null);
  const thumbCacheRef = useRef<Map<string, string>>(new Map());
  const thumbBatchIdRef = useRef(0);
  const orbitStartRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const renderingRef = useRef(false);
  const pendingRenderRef = useRef(false);
  const busyTimerRef = useRef<number | null>(null);
  const lockFlashTimerRef = useRef<number | null>(null);

  const renderParamsRef = useRef(renderParams);
  renderParamsRef.current = renderParams;

  useEffect(() => {
    setRefImgError(false);
  }, [garment.frontImage]);

  // Initialize local 3D engine once on mount
  useEffect(() => {
    let cancelled = false;
    void initLocal3dEngine()
      .catch(() => undefined)
      .then(() => {
        if (!cancelled) setEngineReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Switch zone while respecting elastic-cuff 5mm auto-activation & preserving locked receipts
  const handleSelectZone = useCallback(
    (nextZone: PresetZoneId) => {
      const nextPreset = LOCAL_CHECK_ZONE_PRESETS[nextZone];
      const nextLock = lockedByZone.get(nextZone);
      setZone(nextZone);
      setRatio(
        nextLock
          ? clampRatio(nextLock.ratio, nextPreset.min, nextPreset.max)
          : nextPreset.defaultRatio,
      );
      setMode(nextPreset.requires5mm ? "gpu-5mm" : nextLock ? nextLock.mode : "quick");
      setDraftStatus(nextLock?.status === "confirmed" ? "confirmed" : "guessed");
      const nextFin = nextLock?.finishedEdgeCm != null ? String(nextLock.finishedEdgeCm) : "";
      const nextPair = nextLock?.pairedEdgeCm != null ? String(nextLock.pairedEdgeCm) : "";
      setFinishedEdgeInput(nextFin);
      setPairedEdgeInput(nextPair);
      setSeamOpen(Boolean(nextFin || nextPair));
      setOrbit(null);
      setJustLocked(false);
    },
    [lockedByZone],
  );

  // Coalesced on-demand canvas render (zero idle RAF loop)
  const flushRender = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (renderingRef.current) {
      pendingRenderRef.current = true;
      return;
    }

    renderingRef.current = true;
    pendingRenderRef.current = false;

    if (busyTimerRef.current !== null) window.clearTimeout(busyTimerRef.current);
    busyTimerRef.current = window.setTimeout(() => setIsRendering(true), 120);

    try {
      const params = renderParamsRef.current;
      const result = await renderLocal3dToCanvas(canvas, {
        zone: params.zone,
        ratio: params.ratio,
        fabricTier: params.fabricTier,
        mode: params.mode,
        yaw: params.orbit?.yaw,
        pitch: params.orbit?.pitch,
        showStrain: params.showStrain,
      });
      setRenderedFrame({ params, result });
    } catch {
      // Keep previous frame intact on transient render error
    } finally {
      renderingRef.current = false;
      if (busyTimerRef.current !== null) {
        window.clearTimeout(busyTimerRef.current);
        busyTimerRef.current = null;
      }
      setIsRendering(false);
      if (pendingRenderRef.current) {
        pendingRenderRef.current = false;
        void flushRender();
      }
    }
  }, []);

  const scheduleRender = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
    }
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      void flushRender();
    });
  }, [flushRender]);

  // Render whenever visual parameters or engine readiness change
  useEffect(() => {
    if (!engineReady) return;
    scheduleRender();
  }, [engineReady, zone, ratio, fabricTier, mode, orbit, showStrain, scheduleRender]);

  // Crisp HiDPI backing store synchronization on container resize
  useEffect(() => {
    const container = stagePaneRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || typeof ResizeObserver === "undefined") return;

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.round(rect.width * dpr);
      const nextH = Math.round(rect.height * dpr);
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
        setRenderedFrame(null);
        if (engineReady) scheduleRender();
      }
    };

    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [engineReady, scheduleRender]);

  // Clean up timers & RAF on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) window.cancelAnimationFrame(rafIdRef.current);
      if (busyTimerRef.current !== null) window.clearTimeout(busyTimerRef.current);
      if (lockFlashTimerRef.current !== null) window.clearTimeout(lockFlashTimerRef.current);
    };
  }, []);

  // Generate & cache 4-up live sweep thumbnails (sequential <= 1 worker to keep MacBook Air cool)
  useEffect(() => {
    if (!engineReady) return;
    const batchId = ++thumbBatchIdRef.current;
    const sweeps = LOCAL_CHECK_ZONE_PRESETS[zone].sweeps;

    const initial: Record<string, string> = {};
    for (const sweepRatio of sweeps) {
      const cacheKey = `${zone}|${sweepRatio.toFixed(1)}|${fabricTier}|${mode}`;
      const cached = thumbCacheRef.current.get(cacheKey);
      if (cached) initial[sweepRatio.toFixed(1)] = cached;
    }
    setSweepThumbs(initial);

    let cancelled = false;
    (async () => {
      for (const sweepRatio of sweeps) {
        if (cancelled || thumbBatchIdRef.current !== batchId) return;
        const key = sweepRatio.toFixed(1);
        const cacheKey = `${zone}|${key}|${fabricTier}|${mode}`;
        if (thumbCacheRef.current.has(cacheKey)) continue;
        try {
          const { dataUrl } = await renderLocal3dThumbnailDataUrl({
            zone,
            ratio: sweepRatio,
            fabricTier,
            mode,
            width: 240,
            height: 180,
          });
          if (cancelled || thumbBatchIdRef.current !== batchId) return;
          thumbCacheRef.current.set(cacheKey, dataUrl);
          setSweepThumbs((prev) => ({ ...prev, [key]: dataUrl }));
        } catch {
          // Ignore individual thumbnail failure
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [engineReady, zone, fabricTier, mode]);

  // Orbit pointer handlers on 3D stage (seeded from per-zone hero angle for zero-jump drag)
  const handleStagePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.stopPropagation();
      if ((event.target as HTMLElement).closest("button")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const [defYaw, defPitch] = DEFAULT_CAMERA_BY_ZONE[zone];
      const baseYaw = orbit ? orbit.yaw : defYaw;
      const basePitch = orbit ? orbit.pitch : defPitch;
      orbitStartRef.current = { x: event.clientX, y: event.clientY, yaw: baseYaw, pitch: basePitch };
      setIsOrbiting(true);
    },
    [zone, orbit],
  );

  const handleStagePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const start = orbitStartRef.current;
    if (!start) return;
    event.stopPropagation();
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    setOrbit({
      yaw: start.yaw + dx * 0.011,
      pitch: Math.max(-0.85, Math.min(0.85, start.pitch + dy * 0.0085)),
    });
  }, []);

  const handleStagePointerEnd = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!orbitStartRef.current) return;
    orbitStartRef.current = null;
    setIsOrbiting(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  const handleResetView = useCallback(() => {
    setOrbit(null);
  }, []);

  const isOrbited = orbit !== null;

  // Live Wang Shifu split-edge parity & elastic 5mm validation
  const parsedFinished = parseEdgeInput(finishedEdgeInput);
  const parsedPaired = parseEdgeInput(pairedEdgeInput);

  const validation = useMemo(
    () =>
      validateLocalCheck({
        zone,
        ratio,
        status: draftStatus,
        mode: toReceiptMode(mode),
        precisionMm: lastResult?.precisionMm,
        finishedEdgeCm: parsedFinished,
        pairedEdgeCm: parsedPaired,
      }),
    [zone, ratio, draftStatus, mode, lastResult?.precisionMm, parsedFinished, parsedPaired],
  );

  const hasBothEdges =
    parsedFinished !== null &&
    parsedPaired !== null &&
    Number.isFinite(parsedFinished) &&
    Number.isFinite(parsedPaired);
  const hasOneEdgeOnly =
    (parsedFinished !== null && parsedPaired === null) ||
    (parsedFinished === null && parsedPaired !== null);
  const seamInvalidNumber =
    validation.reason === "invalid_finished_edge" || validation.reason === "invalid_paired_edge";
  const seamMismatch = validation.reason === "seam_length_mismatch";
  const elasticNeeds5mm = validation.reason === "elastic_requires_5mm";
  const seamAligned = hasBothEdges && validation.seamDeltaCm !== null && !seamMismatch && !seamInvalidNumber;

  // D1 bare-probability uncertainty hints across the 4 sweep presets
  const sweepHints = useMemo(
    () => computeSweepHints(zone, preset.sweeps, garment, fabricTier),
    [zone, preset.sweeps, garment, fabricTier],
  );

  const activeConfidencePct = useMemo(() => {
    if (!sweepHints) return null;
    const matched = sweepHints[ratio.toFixed(1)];
    if (matched !== undefined) return matched;
    const values = Object.values(sweepHints);
    return values.length > 0 ? Math.max(...values) : null;
  }, [sweepHints, ratio]);

  const lockedCount = useMemo(
    () => LOCAL_CHECK_ZONES.filter((z) => lockedByZone.has(z)).length,
    [lockedByZone],
  );

  const scrubberPct = useMemo(() => {
    const span = preset.max - preset.min;
    if (span <= 0) return 50;
    return Math.max(0, Math.min(100, ((ratio - preset.min) / span) * 100));
  }, [ratio, preset.min, preset.max]);

  const handleStepRatio = useCallback(
    (delta: number) => {
      setRatio((prev) => clampRatio(prev + delta, preset.min, preset.max));
      setJustLocked(false);
    },
    [preset.min, preset.max],
  );

  const handleLock = useCallback(() => {
    const canvas = canvasRef.current;
    if (!validation.ok || !lastResult || !canvas || renderingRef.current) return;
    let receiptImageDataUrl: string;
    try {
      receiptImageDataUrl = canvas.toDataURL("image/png");
    } catch {
      return;
    }
    if (!receiptImageDataUrl.startsWith("data:image/png;base64,")) return;

    const receipt: LocalCheckReceipt = {
      id: existingLock?.id ?? `local-${zone}-${Date.now()}`,
      zone,
      label: t(ZONE_LABEL_KEYS[zone]),
      ratio: Number(ratio.toFixed(1)),
      finishedEdgeCm: parsedFinished,
      pairedEdgeCm: parsedPaired,
      fabricTier,
      mode: toReceiptMode(mode),
      backend: lastResult.backend,
      precisionMm: lastResult.precisionMm,
      status: draftStatus,
      confidencePct: draftStatus === "guessed" ? activeConfidencePct : null,
      sourceFile: null,
      pieceName: null,
      receiptImageDataUrl,
      receiptPath: null,
      receiptSha256: null,
      verifiedAt: new Date().toISOString(),
    };

    onLockCheck(receipt);
    setJustLocked(true);
    if (lockFlashTimerRef.current !== null) window.clearTimeout(lockFlashTimerRef.current);
    lockFlashTimerRef.current = window.setTimeout(() => setJustLocked(false), 1400);
  }, [
    validation.ok,
    existingLock?.id,
    zone,
    t,
    ratio,
    parsedFinished,
    parsedPaired,
    fabricTier,
    mode,
    lastResult,
    draftStatus,
    activeConfidencePct,
    onLockCheck,
  ]);

  const showElasticNotice = zone === "elastic-cuff" && mode === "gpu-5mm";
  const showEscalateNotice =
    !showElasticNotice &&
    mode === "quick" &&
    (zone === "elastic-cuff" || lastResult?.verdict === "ESCALATE_5MM_PHYSICS");

  return (
    <section
      className="l3d-card"
      data-local-3d-card="true"
      data-scrollable="true"
      aria-label={t("l3d.ariaCard")}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* 1. Top Editorial Zone Strip */}
      <div
        className="l3d-zone-strip"
        role="tablist"
        aria-label={t("l3d.ariaZones")}
      >
        {LOCAL_CHECK_ZONES.map((z) => {
          const isActive = z === zone;
          const locked = lockedByZone.get(z);
          return (
            <button
              key={z}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-local-3d-zone-tab={z}
              className={`l3d-zone-pill${isActive ? " is-active" : ""}${locked ? " is-locked" : ""}`}
              onClick={() => handleSelectZone(z)}
            >
              {locked ? (
                <span className="l3d-zone-lock-dot" aria-hidden="true">
                  <Check size={9} strokeWidth={3} />
                </span>
              ) : null}
              <span>{t(ZONE_LABEL_KEYS[z])}</span>
              {locked ? (
                <span className="l3d-zone-lock-ratio">{locked.ratio.toFixed(1)}×</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* 2. Hero Side-by-Side Split Stage (45% Reference Photo <-> 55% Live 3D Stage) */}
      <div className="l3d-hero-stage">
        <div className="l3d-ref-pane">
          {garment.frontImage && !refImgError ? (
            <img
              src={garment.frontImage}
              alt={t("l3d.refAlt")}
              className="l3d-ref-img"
              draggable={false}
              onError={() => setRefImgError(true)}
            />
          ) : (
            <div className="l3d-ref-empty" aria-hidden="true">
              <svg width="56" height="72" viewBox="0 0 56 72" fill="none">
                <path
                  d="M18 14h20l10 12-7 8-5-4v30H20V30l-5 4-7-8 10-12Z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          )}
          <span className="l3d-pane-caption">{t("l3d.refCaption")}</span>
        </div>

        <div
          ref={stagePaneRef}
          className={`l3d-canvas-pane${isOrbiting ? " is-orbiting" : ""}`}
          data-local-3d-stage="true"
          data-local-3d-zone={zone}
          data-local-3d-ratio={ratio.toFixed(1)}
          data-local-3d-mode={mode}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerEnd}
          onPointerCancel={handleStagePointerEnd}
          onDoubleClick={handleResetView}
        >
          <canvas
            ref={canvasRef}
            width={640}
            height={480}
            className="l3d-canvas"
            aria-label={t("l3d.ariaStage")}
          />

          {/* Top-right two minimal floating pills */}
          <div className="l3d-stage-float" onPointerDown={(e) => e.stopPropagation()}>
            <div
              className="l3d-float-pill"
              role="group"
              aria-label={t("l3d.ariaPrecision")}
            >
              <button
                type="button"
                className="l3d-mode-btn"
                data-local-3d-mode-btn="quick"
                aria-pressed={mode === "quick"}
                onClick={() => {
                  setMode("quick");
                  setJustLocked(false);
                }}
              >
                {t("l3d.modeQuick")}
              </button>
              <button
                type="button"
                className="l3d-mode-btn"
                data-local-3d-mode-btn="gpu-5mm"
                aria-pressed={mode === "gpu-5mm"}
                onClick={() => {
                  setMode("gpu-5mm");
                  setJustLocked(false);
                }}
              >
                5mm
              </button>
            </div>

            <div className="l3d-float-pill">
              <span className="l3d-tier-chip">
                <span className={`l3d-tier-dot tier-${fabricTier}`} aria-hidden="true" />
                <span>{t(FABRIC_TIER_KEYS[fabricTier])}</span>
              </span>
              <span className="l3d-float-sep" aria-hidden="true" />
              <button
                type="button"
                className="l3d-icon-btn"
                data-local-3d-strain-toggle="true"
                aria-pressed={showStrain}
                onClick={() => setShowStrain((v) => !v)}
              >
                <Flame size={11} aria-hidden="true" />
                <span>{t("l3d.tension")}</span>
              </button>
              <button
                type="button"
                className={`l3d-icon-btn is-reset${isOrbited ? " is-orbited" : ""}`}
                data-local-3d-reset-view="true"
                aria-label={t("l3d.resetView")}
                title={t("l3d.resetView")}
                onClick={handleResetView}
              >
                <RotateCcw size={11} aria-hidden="true" />
              </button>
            </div>
          </div>

          {showElasticNotice ? (
            <div className="l3d-stage-notice" role="status">
              <span>{t("l3d.elasticNotice")}</span>
            </div>
          ) : showEscalateNotice ? (
            <div className="l3d-stage-notice" role="status">
              <button
                type="button"
                className="l3d-stage-notice-btn"
                onClick={() => setMode("gpu-5mm")}
              >
                {t("l3d.escalateNotice")}
              </button>
            </div>
          ) : (
            <span className="l3d-pane-caption">{t("l3d.liveCaption")}</span>
          )}

          {isRendering ? <span className="l3d-stage-busy-dot" aria-hidden="true" /> : null}
        </div>
      </div>

      {/* 3. 4-Up Live 3D Sweep Quick-Pick Strip */}
      <div
        className="l3d-sweep-grid"
        role="group"
        aria-label={t("l3d.ariaSweeps")}
      >
        {preset.sweeps.map((sweepRatio, index) => {
          const key = sweepRatio.toFixed(1);
          const isMatched = Math.abs(ratio - sweepRatio) < 0.049;
          const thumbUrl = sweepThumbs[key];
          const hintPct = sweepHints?.[key];
          const tierWord = t(SWEEP_TIER_KEYS[index] ?? "l3d.sweep.1");

          return (
            <button
              key={key}
              type="button"
              data-local-3d-sweep={key}
              aria-pressed={isMatched}
              className={`l3d-sweep-tile${isMatched ? " is-active" : ""}${hintPct !== undefined ? " is-hinted" : ""}`}
              onClick={() => {
                setRatio(sweepRatio);
                setJustLocked(false);
              }}
            >
              <div className="l3d-sweep-thumb-wrap">
                {thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt={`${key}× ${tierWord}`}
                    className="l3d-sweep-thumb"
                    draggable={false}
                  />
                ) : (
                  <span className="l3d-sweep-skeleton" aria-hidden="true" />
                )}
                {hintPct !== undefined && !isMatched ? (
                  <>
                    <span className="l3d-hint-pct" aria-hidden="true">
                      {hintPct}%
                    </span>
                    <span className="l3d-hint-bar" aria-hidden="true">
                      <span className="l3d-hint-bar-fill" style={{ width: `${hintPct}%` }} />
                    </span>
                  </>
                ) : null}
              </div>
              <div className="l3d-sweep-meta">
                <strong className="l3d-sweep-ratio">{key}×</strong>
                <span className="l3d-sweep-tier">{tierWord}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 4. Single Continuous 0.1x Studio Scrubber */}
      <div className="l3d-scrubber">
        <div className="l3d-scrubber-readout">
          <span className="l3d-scrubber-label">{t("l3d.fullness")}</span>
          <strong className="l3d-scrubber-value" data-local-3d-readout="true">
            {ratio.toFixed(1)}×
          </strong>
        </div>

        <div className="l3d-scrubber-track-wrap">
          <input
            type="range"
            className="l3d-range"
            data-local-3d-slider="true"
            aria-label={t("l3d.fullness")}
            min={preset.min}
            max={preset.max}
            step={preset.step}
            value={ratio}
            style={{ "--l3d-pct": `${scrubberPct.toFixed(1)}%` } as React.CSSProperties}
            onChange={(event) => {
              const next = clampRatio(Number(event.target.value), preset.min, preset.max);
              setRatio(next);
              setJustLocked(false);
            }}
          />
          <div className="l3d-scrubber-bounds" aria-hidden="true">
            <span>{preset.min.toFixed(1)}×</span>
            <span>{preset.max.toFixed(1)}×</span>
          </div>
        </div>

        <div className="l3d-nudge-group">
          <button
            type="button"
            className="l3d-nudge-btn"
            data-local-3d-nudge="minus"
            aria-label={t("l3d.decRatio")}
            disabled={ratio <= preset.min + 1e-6}
            onClick={() => handleStepRatio(-preset.step)}
          >
            <Minus size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="l3d-nudge-btn"
            data-local-3d-nudge="plus"
            aria-label={t("l3d.incRatio")}
            disabled={ratio >= preset.max - 1e-6}
            onClick={() => handleStepRatio(preset.step)}
          >
            <Plus size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 5. Optional Split-Edge Seam Parity Strip (Wang Shifu 26.5 cm rule) */}
      <div
        className={`l3d-seam-box${seamMismatch || seamInvalidNumber ? " is-error" : seamAligned ? " is-pass" : ""}`}
        data-local-3d-seam-box="true"
      >
        <button
          type="button"
          className="l3d-seam-toggle"
          data-local-3d-seam-toggle="true"
          aria-expanded={seamOpen}
          onClick={() => setSeamOpen((v) => !v)}
        >
          <span className="l3d-seam-toggle-left">
            <Ruler size={13} aria-hidden="true" />
            <span>{t("l3d.seamTitle")}</span>
          </span>
          <span className="l3d-seam-toggle-right">
            {seamAligned && validation.seamDeltaCm !== null ? (
              <span className="l3d-seam-pill is-pass">
                {t("l3d.seamAligned", { delta: validation.seamDeltaCm.toFixed(1) })}
              </span>
            ) : seamMismatch && validation.seamDeltaCm !== null ? (
              <span className="l3d-seam-pill is-warn">
                {t("l3d.seamGapShort", { delta: validation.seamDeltaCm.toFixed(1) })}
              </span>
            ) : null}
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={`l3d-seam-chevron${seamOpen ? " is-open" : ""}`}
            />
          </span>
        </button>

        {seamOpen ? (
          <div className="l3d-seam-body">
            <div className="l3d-seam-inputs">
              <label className="l3d-seam-field">
                <span>{t("l3d.upperEdge")}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0.1"
                  placeholder="26.5"
                  className="l3d-seam-input"
                  data-local-3d-edge="finished"
                  value={finishedEdgeInput}
                  onChange={(event) => {
                    setFinishedEdgeInput(event.target.value);
                    setJustLocked(false);
                  }}
                />
              </label>
              <label className="l3d-seam-field">
                <span>{t("l3d.lowerEdge")}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0.1"
                  placeholder="26.5"
                  className="l3d-seam-input"
                  data-local-3d-edge="paired"
                  value={pairedEdgeInput}
                  onChange={(event) => {
                    setPairedEdgeInput(event.target.value);
                    setJustLocked(false);
                  }}
                />
              </label>
            </div>

            {seamInvalidNumber ? (
              <div className="l3d-seam-feedback is-warn" role="alert">
                {t("l3d.seamInvalid")}
              </div>
            ) : seamMismatch && validation.seamDeltaCm !== null ? (
              <div className="l3d-seam-feedback is-warn" role="alert" data-local-3d-seam-error="true">
                {t("l3d.seamMismatch", {
                  delta: validation.seamDeltaCm.toFixed(1),
                  max: LOCAL_CHECK_SEAM_TOLERANCE_CM.toFixed(1),
                })}
              </div>
            ) : seamAligned && validation.seamDeltaCm !== null ? (
              <div className="l3d-seam-feedback is-pass" role="status">
                <Check size={13} aria-hidden="true" />
                <span>{t("l3d.seamAligned", { delta: validation.seamDeltaCm.toFixed(1) })}</span>
              </div>
            ) : hasOneEdgeOnly ? (
              <div className="l3d-seam-feedback is-muted">
                {t("l3d.seamNeedPair")}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* 6. Footer Sign-Off Bar */}
      <div className="l3d-footer">
        <div className="l3d-footer-left">
          <div
            className="l3d-status-toggle"
            role="group"
            data-local-3d-status={draftStatus}
            aria-label={t("l3d.ariaStatus")}
          >
            <button
              type="button"
              className="l3d-status-btn is-guessed"
              data-local-3d-status-btn="guessed"
              aria-pressed={draftStatus === "guessed"}
              onClick={() => {
                setDraftStatus("guessed");
                setJustLocked(false);
              }}
            >
              <span>{t("l3d.statusGuessed")}</span>
              {draftStatus === "guessed" && activeConfidencePct !== null ? (
                <span className="l3d-status-hint-pct">{activeConfidencePct}%</span>
              ) : null}
            </button>
            <button
              type="button"
              className="l3d-status-btn is-confirmed"
              data-local-3d-status-btn="confirmed"
              aria-pressed={draftStatus === "confirmed"}
              onClick={() => {
                setDraftStatus("confirmed");
                setJustLocked(false);
              }}
            >
              {draftStatus === "confirmed" ? <Check size={11} strokeWidth={2.8} aria-hidden="true" /> : null}
              <span>{t("l3d.statusConfirmed")}</span>
            </button>
          </div>

          <span className="l3d-locked-count" data-local-3d-locked-count={lockedCount}>
            {t("l3d.lockedCount", { count: lockedCount, total: LOCAL_CHECK_ZONES.length })}
          </span>

          {existingLock && onRemoveCheck ? (
            <button
              type="button"
              className="l3d-remove-btn"
              data-local-3d-remove-btn={zone}
              aria-label={t("l3d.removeLock")}
              title={t("l3d.removeLock")}
              onClick={() => onRemoveCheck(zone)}
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="l3d-footer-right">
          {elasticNeeds5mm ? (
            <span className="l3d-block-reason" role="alert">
              {t("l3d.elasticBlock")}
            </span>
          ) : null}

          <button
            type="button"
            className={`l3d-lock-cta${justLocked ? " is-just-locked" : ""}`}
            data-local-3d-lock-btn="true"
            disabled={!validation.ok || !lastResult}
            onClick={handleLock}
          >
            <Check size={14} strokeWidth={2.6} aria-hidden="true" />
            <span>
              {justLocked
                ? t("l3d.lockedCta", { ratio: ratio.toFixed(1) })
                : t("l3d.lockCta", { ratio: ratio.toFixed(1) })}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
