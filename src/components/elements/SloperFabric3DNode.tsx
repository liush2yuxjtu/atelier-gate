import {
  ArrowDown,
  ArrowLeftRight,
  Check,
  ChevronDown,
  Columns2,
  Hand,
  RotateCcw,
  Shield,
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
import { useI18n } from "../../lib/i18n";
import { translateCanvasDag, type CanvasDagKey } from "../../lib/i18n/slices/canvasDag";
import {
  translateSloperFabric3d,
  type SloperFabric3dKey,
} from "../../lib/i18n/slices/sloperFabric3d";
import { loadLv3dMesh, type MeshGeometry } from "../../lib/liteViewer3d";
import { deriveGarmentDefaultRgb, publishLiveFabricSnapshot } from "../../lib/liveFabricSnapshot";
import {
  buildProceduralMiaFallback,
  buildSloperReceipt,
  CAMERA_PRESET_ANGLES,
  createSloperDynamicState,
  createSloperStageRenderer,
  deformSloperForFabric,
  evaluateSloperBookAdvice,
  getFabricCatalogItem,
  getFabricsByTier,
  mat4LookAtLocal,
  mat4MulLocal,
  mat4PerspectiveLocal,
  matchSloperForGarment,
  pickContrastPreset,
  resolvePresetForFabricSelection,
  SLOPER_DEFINITIONS,
  SLOPER_IDS,
  stepSloperDynamics,
  triggerSloperPoke,
  triggerSloperWind,
  type SloperCameraPreset,
  type SloperDrapeMetrics,
  type SloperGrainDeg,
  type SloperId,
  type SloperPresetId,
  type SloperStageRenderer,
} from "../../lib/sloper3dFabricEngine";
import type {
  FabricChoice,
  FabricDrapeCompareReceipt,
  FabricElasticityTier,
  FabricSelection,
  GarmentPackage,
} from "../../lib/types";
import "../../styles/design-system-tokens.css";
import "../../styles/sloper-fabric-3d.css";

export interface SloperFabricApplyPayload {
  sloperId: SloperId;
  presetId: SloperPresetId;
  fabricClass: FabricChoice;
  tier: FabricElasticityTier;
  grainDeg: SloperGrainDeg;
  receipt: FabricDrapeCompareReceipt;
  metrics: SloperDrapeMetrics;
}

export interface SloperFabric3DNodeProps {
  garment: GarmentPackage;
  activeTier: FabricElasticityTier;
  activeFabric?: FabricSelection | null;
  initialSloperId?: SloperId;
  initialPresetId?: string;
  initialComparePresetId?: string;
  initialGrainDeg?: SloperGrainDeg;
  variant?: "full" | "visual" | "controls";
  dualMode?: boolean;
  onDualModeChange?: (dual: boolean) => void;
  onOpenControls?: () => void;
  onApplyFabric: (payload: SloperFabricApplyPayload) => void;
}

type TierFilter = "all" | FabricElasticityTier;

const TIER_FILTERS: readonly TierFilter[] = ["all", "none", "slight", "medium", "high"];
const CAMERA_PRESETS: readonly SloperCameraPreset[] = ["front", "angle45", "back"];
const CAMERA_PRESET_SHORT: Record<SloperCameraPreset, string> = {
  front: "0°",
  angle45: "45°",
  back: "180°",
};
const TIER_DOT_COUNT: Record<TierFilter, number> = {
  all: 0,
  none: 1,
  slight: 2,
  medium: 3,
  high: 4,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function isDarkTheme(): boolean {
  if (typeof document === "undefined") return false;
  const rootTheme = document.documentElement.dataset.theme;
  if (rootTheme === "dark") return true;
  if (rootTheme === "light") return false;
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);
}

export function SloperFabric3DNode({
  garment,
  activeTier,
  activeFabric,
  initialSloperId,
  initialPresetId,
  initialComparePresetId,
  initialGrainDeg,
  variant = "full",
  dualMode: dualModeProp,
  onDualModeChange,
  onOpenControls,
  onApplyFabric,
}: SloperFabric3DNodeProps) {
  const isVisual = variant === "visual";
  const isControls = variant === "controls";
  const isFull = !isVisual && !isControls;

  const { t, locale } = useI18n();
  const tr = useCallback(
    (key: SloperFabric3dKey, params?: Record<string, string | number>) =>
      translateSloperFabric3d(locale, key, params),
    [locale],
  );
  const txDag = useCallback(
    (key: CanvasDagKey, params?: Record<string, string | number>) =>
      translateCanvasDag(t, locale, key, params),
    [t, locale],
  );

  const autoSloper = useMemo(() => initialSloperId ?? matchSloperForGarment(garment), [garment, initialSloperId]);
  const autoPreset = useMemo(() => {
    if (initialPresetId) return getFabricCatalogItem(initialPresetId).presetId;
    return resolvePresetForFabricSelection(activeFabric ?? garment.garmentSpec?.fabric, garment.fabric, activeTier);
  }, [activeFabric, activeTier, garment.fabric, garment.garmentSpec?.fabric, initialPresetId]);

  const [sloperId, setSloperId] = useState<SloperId>(autoSloper);
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const [primaryPresetId, setPrimaryPresetId] = useState<SloperPresetId>(autoPreset);
  const [comparePresetId, setComparePresetId] = useState<SloperPresetId>(() =>
    initialComparePresetId
      ? getFabricCatalogItem(initialComparePresetId).presetId
      : pickContrastPreset(autoPreset),
  );
  const [localDualMode, setLocalDualMode] = useState<boolean>(Boolean(dualModeProp));
  const dualMode = dualModeProp ?? localDualMode;
  const setDualMode = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === "function" ? next(dualMode) : next;
      setLocalDualMode(resolved);
      onDualModeChange?.(resolved);
    },
    [dualMode, onDualModeChange],
  );
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const [grainDeg, setGrainDeg] = useState<SloperGrainDeg>(initialGrainDeg ?? 0);
  const [camPreset, setCamPreset] = useState<SloperCameraPreset>(variant === "visual" ? "angle45" : "front");
  const [windLevel, setWindLevel] = useState<0 | 1 | 2>(0);
  const [fineTuneOpen, setFineTuneOpen] = useState<boolean>(false);
  const [stiffnessBias, setStiffnessBias] = useState<number>(0);
  const [gravityBias, setGravityBias] = useState<number>(0);
  const [appliedSig, setAppliedSig] = useState<string | null>(null);
  const [avatarMesh, setAvatarMesh] = useState<MeshGeometry>(() => buildProceduralMiaFallback());

  const windOn = windLevel > 0;
  const windLevelRef = useRef<0 | 1 | 2>(windLevel);
  windLevelRef.current = windLevel;

  // Sync sloper & preset when user switches garments
  const garmentIdRef = useRef<string>(garment.id);
  useEffect(() => {
    if (garmentIdRef.current !== garment.id) {
      garmentIdRef.current = garment.id;
      const nextSloper = initialSloperId ?? matchSloperForGarment(garment);
      const nextPreset = initialPresetId
        ? getFabricCatalogItem(initialPresetId).presetId
        : resolvePresetForFabricSelection(activeFabric ?? garment.garmentSpec?.fabric, garment.fabric, activeTier);
      setSloperId(nextSloper);
      setPrimaryPresetId(nextPreset);
      setComparePresetId(pickContrastPreset(nextPreset));
      setAppliedSig(null);
    }
  }, [activeFabric, activeTier, garment, initialPresetId, initialSloperId]);

  // Live sync when external controls node updates parent Fabric state
  useEffect(() => {
    if (initialSloperId) {
      setSloperId(initialSloperId);
    }
  }, [initialSloperId]);

  useEffect(() => {
    if (initialPresetId) {
      setPrimaryPresetId(getFabricCatalogItem(initialPresetId).presetId);
    }
  }, [initialPresetId]);

  useEffect(() => {
    if (initialComparePresetId) {
      setComparePresetId(getFabricCatalogItem(initialComparePresetId).presetId);
    }
  }, [initialComparePresetId]);

  useEffect(() => {
    if (initialGrainDeg !== undefined) {
      setGrainDeg(initialGrainDeg);
    }
  }, [initialGrainDeg]);

  // Load real 165cm Mia LV3D avatar once (cached in liteViewer3d) when 3D stage is mounted
  useEffect(() => {
    if (isControls) return;
    let alive = true;
    loadLv3dMesh("mia_avatar_lite.bin")
      .then((mesh) => {
        if (alive) setAvatarMesh(mesh);
      })
      .catch(() => {
        // Keep clean procedural alabaster Mia fallback
      });
    return () => {
      alive = false;
    };
  }, [isControls]);

  const buildTunedFabric = useCallback(
    (presetId: SloperPresetId, nextStiffness: number, nextGravity: number) => {
      const base = getFabricCatalogItem(presetId);
      if (nextStiffness === 0 && nextGravity === 0) return base;
      const p = base.physics;
      const sNorm = nextStiffness / 30;
      const bendingFactor = Math.pow(3.2, sNorm);
      const gravityScale = 1 + nextGravity / 100;
      const stretchScale = 1 / Math.pow(gravityScale, 1.4);
      const gsm = Math.round(clamp(p.weight * gravityScale, 45, 760));
      return {
        ...base,
        physics: {
          ...p,
          bendingWarpRatio: clamp(p.bendingWarpRatio * bendingFactor, 25, 28000),
          bendingWeftRatio: clamp(p.bendingWeftRatio * bendingFactor, 25, 26000),
          bendingBiasRatio: clamp(p.bendingBiasRatio * bendingFactor, 25, 27000),
          bucklingRatio: clamp(p.bucklingRatio * (1 + sNorm * 0.3), 0.05, 0.95),
          weight: gsm,
          stretchWarpRatio: clamp(p.stretchWarpRatio * stretchScale, 8000, 950000),
          stretchWeftRatio: clamp(p.stretchWeftRatio * stretchScale, 6000, 900000),
          shearing: clamp(p.shearing * stretchScale, 7000, 420000),
        },
      };
    },
    [],
  );

  const primaryFabric = useMemo(() => getFabricCatalogItem(primaryPresetId), [primaryPresetId]);
  const tunedPrimaryFabric = useMemo(() => {
    const base = buildTunedFabric(primaryPresetId, stiffnessBias, gravityBias);
    const hasExplicit = Boolean(initialPresetId || activeFabric || appliedSig);
    const defaultRgb = deriveGarmentDefaultRgb(garment, hasExplicit);
    if (!defaultRgb) return base;
    return {
      ...base,
      swatchHex: "#26262e",
      optical: {
        ...base.optical,
        color: defaultRgb,
        sheen: Math.max(base.optical.sheen, 0.42),
      },
    };
  }, [buildTunedFabric, primaryPresetId, stiffnessBias, gravityBias, initialPresetId, activeFabric, appliedSig, garment]);
  const compareFabric = useMemo(() => getFabricCatalogItem(comparePresetId), [comparePresetId]);
  const visibleFabrics = useMemo(() => getFabricsByTier(tierFilter), [tierFilter]);
  const sloperDef = SLOPER_DEFINITIONS[sloperId];

  // Rest-pose metrics for quiet readout & receipt
  const primaryRest = useMemo(
    () => deformSloperForFabric(sloperId, tunedPrimaryFabric, grainDeg),
    [sloperId, tunedPrimaryFabric, grainDeg],
  );
  const compareRest = useMemo(
    () => deformSloperForFabric(sloperId, compareFabric, grainDeg),
    [sloperId, compareFabric, grainDeg],
  );

  const bookAdvice = useMemo(
    () => evaluateSloperBookAdvice(sloperId, dualMode ? [tunedPrimaryFabric, compareFabric] : [tunedPrimaryFabric]),
    [sloperId, tunedPrimaryFabric, compareFabric, dualMode],
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const primaryCanvasRef = useRef<HTMLCanvasElement>(null);
  const compareCanvasRef = useRef<HTMLCanvasElement>(null);
  const primaryRendererRef = useRef<SloperStageRenderer | null>(null);
  const compareRendererRef = useRef<SloperStageRenderer | null>(null);

  const initialCamAngles = CAMERA_PRESET_ANGLES[variant === "visual" ? "angle45" : "front"];
  const camRef = useRef({
    yaw: initialCamAngles.yaw,
    pitch: initialCamAngles.pitch,
    dist: sloperDef.cameraDist,
    targetY: sloperDef.cameraTargetY,
  });
  const lastSnapSigRef = useRef<string>("");

  // Update camera framing cleanly when sloper changes
  useEffect(() => {
    camRef.current.dist = sloperDef.cameraDist;
    camRef.current.targetY = sloperDef.cameraTargetY;
  }, [sloperDef.cameraDist, sloperDef.cameraTargetY]);

  const dynPrimaryRef = useRef(createSloperDynamicState());
  const dynCompareRef = useRef(createSloperDynamicState());
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number>(0);

  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  const renderFrameRef = useRef<() => void>(() => {});
  renderFrameRef.current = () => {
    const dark = isDarkTheme();
    const { yaw, pitch, dist, targetY } = camRef.current;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const eye: [number, number, number] = [
      dist * cp * Math.sin(yaw),
      targetY + dist * sp,
      -0.02 + dist * cp * Math.cos(yaw),
    ];
    const target: [number, number, number] = [0, targetY, -0.02];
    const grainRad = (grainDeg * Math.PI) / 180;

    const renderSlot = (
      canvas: HTMLCanvasElement | null,
      renderer: SloperStageRenderer | null,
      fabricItem: typeof primaryFabric,
      dyn: ReturnType<typeof createSloperDynamicState>,
      restGeo: ReturnType<typeof deformSloperForFabric>,
    ) => {
      if (!canvas || !renderer) return;
      const cw = Math.max(1, canvas.clientWidth);
      const ch = Math.max(1, canvas.clientHeight);
      const aspect = cw / ch;
      const proj = mat4PerspectiveLocal(0.56, aspect, 0.05, 16.0);
      const mvp = mat4MulLocal(proj, mat4LookAtLocal(eye, target, [0, 1, 0]));
      const garmentGeo = dyn.settled
        ? restGeo
        : deformSloperForFabric(sloperId, fabricItem, grainDeg, dyn);

      canvas.dataset.camYaw = yaw.toFixed(3);
      canvas.dataset.camDist = dist.toFixed(3);

      renderer.render({
        mvp,
        camPos: eye,
        dark,
        avatar: avatarMesh,
        garment: garmentGeo,
        optical: fabricItem.optical,
        grainRad,
      });

      if (isVisual && canvas === primaryCanvasRef.current && dyn.settled && cw >= 64 && ch >= 64) {
        const snapSig = `${garment.id}:${sloperId}:${fabricItem.presetId}:${fabricItem.swatchHex}:${grainDeg}:${yaw.toFixed(2)}:${avatarMesh.pos.length}`;
        if (lastSnapSigRef.current !== snapSig) {
          lastSnapSigRef.current = snapSig;
          try {
            const url = canvas.toDataURL("image/png");
            if (url && url.startsWith("data:image/png;base64,") && url.length > 256) {
              publishLiveFabricSnapshot(garment.id, url);
              publishLiveFabricSnapshot(`${garment.id}:${fabricItem.presetId}`, url);
            }
          } catch {
            // Ignore canvas capture errors in restricted contexts
          }
        }
      }
    };

    renderSlot(
      primaryCanvasRef.current,
      primaryRendererRef.current,
      tunedPrimaryFabric,
      dynPrimaryRef.current,
      primaryRest,
    );
    if (dualMode) {
      renderSlot(
        compareCanvasRef.current,
        compareRendererRef.current,
        compareFabric,
        dynCompareRef.current,
        compareRest,
      );
    }
  };

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const wakeLoop = useCallback(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    if (rafIdRef.current !== null) return;
    lastFrameTsRef.current = performance.now();

    const tick = (now: number) => {
      rafIdRef.current = null;
      if (typeof document !== "undefined" && document.hidden) return;
      const dt = Math.min(1 / 24, Math.max(1 / 240, (now - lastFrameTsRef.current) / 1000));
      lastFrameTsRef.current = now;

      const level = windLevelRef.current;
      const primaryDynPhysics =
        level === 2
          ? { ...tunedPrimaryFabric.physics, weight: Math.max(55, tunedPrimaryFabric.physics.weight * 0.42) }
          : tunedPrimaryFabric.physics;
      const compareDynPhysics =
        level === 2
          ? { ...compareFabric.physics, weight: Math.max(55, compareFabric.physics.weight * 0.42) }
          : compareFabric.physics;

      const activeA = stepSloperDynamics(dynPrimaryRef.current, primaryDynPhysics, dt);
      const activeB = dualMode
        ? stepSloperDynamics(dynCompareRef.current, compareDynPhysics, dt)
        : false;
      renderFrameRef.current();

      if (activeA || activeB) {
        rafIdRef.current = requestAnimationFrame(tick);
      }
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [compareFabric.physics, dualMode, tunedPrimaryFabric.physics]);

  // Mount & dispose WebGL renderers cleanly (skip when controls-only)
  useEffect(() => {
    if (isControls) return;
    const primaryCanvas = primaryCanvasRef.current;
    if (primaryCanvas) {
      primaryRendererRef.current = createSloperStageRenderer(primaryCanvas);
    }
    const compareCanvas = dualMode ? compareCanvasRef.current : null;
    if (compareCanvas) {
      compareRendererRef.current = createSloperStageRenderer(compareCanvas);
    }

    renderFrameRef.current();

    const stage = stageRef.current;
    const resizeObs =
      typeof ResizeObserver !== "undefined" && stage
        ? new ResizeObserver(() => renderFrameRef.current())
        : null;
    if (stage && resizeObs) resizeObs.observe(stage);

    return () => {
      stopLoop();
      resizeObs?.disconnect();
      primaryRendererRef.current?.dispose();
      primaryRendererRef.current = null;
      compareRendererRef.current?.dispose();
      compareRendererRef.current = null;
    };
  }, [dualMode, isControls, stopLoop]);

  // Re-render on state changes without running idle RAF
  useEffect(() => {
    if (isControls) return;
    renderFrameRef.current();
  }, [avatarMesh, sloperId, primaryRest, compareRest, grainDeg, dualMode, isControls]);

  // MacBook Air Thermal / Idle WebGL Hygiene: pause RAF when tab is hidden
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVis = () => {
      if (document.hidden) {
        stopLoop();
      } else if (windOn || !dynPrimaryRef.current.settled || (dualMode && !dynCompareRef.current.settled)) {
        wakeLoop();
      } else {
        renderFrameRef.current();
      }
    };
    const mq = typeof window !== "undefined" ? window.matchMedia?.("(prefers-color-scheme: dark)") : null;
    const onTheme = () => renderFrameRef.current();
    document.addEventListener("visibilitychange", onVis);
    mq?.addEventListener?.("change", onTheme);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      mq?.removeEventListener?.("change", onTheme);
    };
  }, [dualMode, stopLoop, wakeLoop, windOn]);

  // Non-passive wheel zoom on canvases (prevents outer canvas leak)
  useEffect(() => {
    const canvases = [primaryCanvasRef.current, dualMode ? compareCanvasRef.current : null].filter(
      (el): el is HTMLCanvasElement => Boolean(el),
    );
    const onWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const delta = clamp(event.deltaY, -120, 120);
      const factor = 1 + delta * 0.0018;
      camRef.current.dist = clamp(camRef.current.dist * factor, 1.05, 3.25);
      renderFrameRef.current();
    };
    for (const c of canvases) {
      c.addEventListener("wheel", onWheel, { passive: false });
    }
    return () => {
      for (const c of canvases) {
        c.removeEventListener("wheel", onWheel);
      }
    };
  }, [dualMode]);

  function handleSelectCamera(preset: SloperCameraPreset) {
    setCamPreset(preset);
    camRef.current.yaw = CAMERA_PRESET_ANGLES[preset].yaw;
    camRef.current.pitch = CAMERA_PRESET_ANGLES[preset].pitch;
    renderFrameRef.current();
  }

  function handleResetCamera() {
    setCamPreset("front");
    camRef.current = {
      yaw: CAMERA_PRESET_ANGLES.front.yaw,
      pitch: CAMERA_PRESET_ANGLES.front.pitch,
      dist: sloperDef.cameraDist,
      targetY: sloperDef.cameraTargetY,
    };
    renderFrameRef.current();
  }

  const emitApply = useCallback(
    (overrides?: {
      sloperId?: SloperId;
      primaryPresetId?: SloperPresetId;
      comparePresetId?: SloperPresetId;
      grainDeg?: SloperGrainDeg;
      stiffnessBias?: number;
      gravityBias?: number;
      dualMode?: boolean;
    }) => {
      const nextSloper = overrides?.sloperId ?? sloperId;
      const nextPrimaryId = overrides?.primaryPresetId ?? primaryPresetId;
      const nextCompareId = overrides?.comparePresetId ?? comparePresetId;
      const nextGrain = overrides?.grainDeg ?? grainDeg;
      const nextStiff = overrides?.stiffnessBias ?? stiffnessBias;
      const nextGrav = overrides?.gravityBias ?? gravityBias;
      const nextDual = overrides?.dualMode ?? dualMode;

      const nextPrimaryFab = buildTunedFabric(nextPrimaryId, nextStiff, nextGrav);
      const nextCompareFab = getFabricCatalogItem(nextCompareId);
      const nextPrimaryRest = deformSloperForFabric(nextSloper, nextPrimaryFab, nextGrain);
      const nextCompareRest = deformSloperForFabric(nextSloper, nextCompareFab, nextGrain);

      const pName = tr(`sf3d.fabric.${nextPrimaryFab.presetId}.name` as SloperFabric3dKey);
      const cName = tr(`sf3d.fabric.${nextCompareFab.presetId}.name` as SloperFabric3dKey);
      const receipt = buildSloperReceipt({
        sloperId: nextSloper,
        primaryPresetId: nextPrimaryFab.presetId,
        primaryLabel: pName,
        primaryMetrics: nextPrimaryRest.metrics,
        comparePresetId: nextDual ? nextCompareFab.presetId : null,
        compareLabel: nextDual ? cName : undefined,
        compareMetrics: nextDual ? nextCompareRest.metrics : null,
        grainDeg: nextGrain,
      });
      const sig = `${nextSloper}:${nextPrimaryFab.presetId}:${nextGrain}:${nextStiff}:${nextGrav}`;
      setAppliedSig(sig);
      onApplyFabric({
        sloperId: nextSloper,
        presetId: nextPrimaryFab.presetId,
        fabricClass: nextPrimaryFab.fabricClass,
        tier: nextPrimaryFab.tier,
        grainDeg: nextGrain,
        receipt,
        metrics: nextPrimaryRest.metrics,
      });
    },
    [
      buildTunedFabric,
      comparePresetId,
      dualMode,
      grainDeg,
      gravityBias,
      onApplyFabric,
      primaryPresetId,
      sloperId,
      stiffnessBias,
      tr,
    ],
  );

  function handleSetWindLevel(nextLevel: 0 | 1 | 2) {
    setWindLevel(nextLevel);
    windLevelRef.current = nextLevel;
    if (isControls) {
      emitApply();
      return;
    }
    const active = nextLevel > 0;
    triggerSloperWind(dynPrimaryRef.current, active);
    triggerSloperWind(dynCompareRef.current, active);
    if (nextLevel === 2) {
      dynPrimaryRef.current.velX += 0.14;
      dynPrimaryRef.current.velZ += 0.18;
      if (dualMode) {
        dynCompareRef.current.velX += 0.14;
        dynCompareRef.current.velZ += 0.18;
      }
    }
    wakeLoop();
  }

  function handleToggleWind() {
    handleSetWindLevel(windLevel > 0 ? 0 : 1);
  }

  function handleResetFeel() {
    setStiffnessBias(0);
    setGravityBias(0);
    setAppliedSig(null);
    setWindLevel(0);
    windLevelRef.current = 0;
    if (isControls) {
      emitApply({ stiffnessBias: 0, gravityBias: 0 });
      return;
    }
    triggerSloperWind(dynPrimaryRef.current, false);
    triggerSloperWind(dynCompareRef.current, false);
    wakeLoop();
  }

  function handlePoke(angle = Math.PI * 0.48, vPos = 0.74) {
    triggerSloperPoke(dynPrimaryRef.current, tunedPrimaryFabric.physics, angle, vPos);
    if (dualMode) {
      triggerSloperPoke(dynCompareRef.current, compareFabric.physics, angle, vPos);
    }
    wakeLoop();
  }

  function handleSelectSwatch(presetId: SloperPresetId) {
    if (dualMode && activeSlot === 1) {
      setComparePresetId(presetId);
      if (isControls) emitApply({ comparePresetId: presetId });
    } else {
      setPrimaryPresetId(presetId);
      setAppliedSig(null);
      if (isControls) emitApply({ primaryPresetId: presetId });
    }
  }

  function handleSwapSlots() {
    const nextPrimary = comparePresetId;
    const nextCompare = primaryPresetId;
    setPrimaryPresetId(nextPrimary);
    setComparePresetId(nextCompare);
    setAppliedSig(null);
    if (isControls) emitApply({ primaryPresetId: nextPrimary, comparePresetId: nextCompare });
  }

  function handleApply() {
    emitApply();
  }

  function onCanvasPointerDown(slot: 0 | 1, event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 && event.pointerType !== "touch") return;
    event.stopPropagation();
    if (dualMode) setActiveSlot(slot);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  }

  function onCanvasPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (dragRef.current.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const dx = event.clientX - dragRef.current.lastX;
    const dy = event.clientY - dragRef.current.lastY;
    dragRef.current.lastX = event.clientX;
    dragRef.current.lastY = event.clientY;
    if (Math.hypot(event.clientX - dragRef.current.startX, event.clientY - dragRef.current.startY) > 5) {
      dragRef.current.moved = true;
    }
    camRef.current.yaw -= dx * 0.0095;
    camRef.current.pitch = clamp(camRef.current.pitch + dy * 0.0065, -0.32, 0.72);
    renderFrameRef.current();
  }

  function onCanvasPointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (dragRef.current.pointerId !== event.pointerId) return;
    const wasTap = !dragRef.current.moved;
    dragRef.current.pointerId = null;
    if (wasTap) {
      const rect = event.currentTarget.getBoundingClientRect();
      const relX = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5;
      const relY = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.65;
      const pokeAngle = camRef.current.yaw + (relX - 0.5) * 1.4 + Math.PI * 0.5;
      handlePoke(pokeAngle, clamp(relY, 0.30, 0.94));
    }
  }

  const currentSig = `${sloperId}:${primaryFabric.presetId}:${grainDeg}:${stiffnessBias}:${gravityBias}`;
  const isApplied = appliedSig === currentSig;
  const hasFeelTuning = stiffnessBias !== 0 || gravityBias !== 0 || windLevel > 0;
  const activeSwatchId = dualMode && activeSlot === 1 ? comparePresetId : primaryPresetId;

  const deltaFolds = Math.abs(primaryRest.metrics.foldCount - compareRest.metrics.foldCount);
  const deltaWidth = Math.abs(primaryRest.metrics.hemWidthCm - compareRest.metrics.hemWidthCm).toFixed(1);
  const deltaDrop = Math.abs(primaryRest.metrics.verticalDropCm - compareRest.metrics.verticalDropCm).toFixed(1);

  const primaryName = tr(`sf3d.fabric.${primaryFabric.presetId}.name` as SloperFabric3dKey);
  const compareName = tr(`sf3d.fabric.${compareFabric.presetId}.name` as SloperFabric3dKey);
  const sloperName = tr(`sf3d.sloper.${sloperId}.name` as SloperFabric3dKey);
  const primaryOpticalKind =
    primaryFabric.optical.alpha < 0.85
      ? "sheer"
      : primaryFabric.optical.sheen >= 0.7
        ? "satin"
        : primaryFabric.optical.fuzz >= 0.7
          ? "plush"
          : "matte";

  const rootClassName = isVisual
    ? "sf3d-root sf3d-visual"
    : isControls
      ? "sf3d-root sf3d-controls"
      : "sf3d-root";

  return (
    <section
      className={rootClassName}
      data-sloper-fabric-3d="true"
      data-variant={variant}
      data-sloper-id={sloperId}
      data-preset-id={primaryPresetId}
      data-layout-mode={dualMode ? "dual" : "single"}
      data-grain-deg={grainDeg}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Top Slim Editorial Bar: Sloper Selector + 4 Stretch Tiers (+ Primary CTA in Full Mode) */}
      {!isVisual ? (
        <header className={isControls ? "sf3d-ctrl-section sf3d-ctrl-head" : "sf3d-topbar"}>
          <label className="sf3d-sloper-select" aria-label={tr("sf3d.sloperLabel")}>
            <select
              value={sloperId}
              data-sloper-select="true"
              onChange={(e) => {
                const nextSloper = e.target.value as SloperId;
                setSloperId(nextSloper);
                setAppliedSig(null);
                if (isControls) emitApply({ sloperId: nextSloper });
              }}
            >
              {SLOPER_IDS.map((id) => (
                <option key={id} value={id}>
                  {tr(`sf3d.sloper.${id}.name` as SloperFabric3dKey)}
                </option>
              ))}
            </select>
            <ChevronDown className="sf3d-chevron" aria-hidden="true" />
          </label>

          {!isControls ? (
            <>
              <div className="sf3d-tier-pills" role="group" aria-label={tr("sf3d.tierGroupLabel")}>
                {TIER_FILTERS.map((tier) => {
                  const tierLabel = tr(`sf3d.tier.${tier}` as SloperFabric3dKey);
                  const dotCount = TIER_DOT_COUNT[tier];
                  const tierTooltip =
                    tier !== "all"
                      ? `${tierLabel} · ${tr(`sf3d.tierRange.${tier}` as SloperFabric3dKey)}`
                      : tierLabel;
                  return (
                    <button
                      key={tier}
                      type="button"
                      className="sf3d-tier-pill"
                      data-tier-filter={tier}
                      aria-pressed={tierFilter === tier}
                      title={tierTooltip}
                      onClick={() => setTierFilter(tier)}
                    >
                      {dotCount > 0 ? (
                        <span className="sf3d-tier-dots" aria-hidden="true">
                          {Array.from({ length: dotCount }, (_, i) => (
                            <span key={i} className="sf3d-tier-dot" />
                          ))}
                        </span>
                      ) : null}
                      <span>{tierLabel}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className={`sf3d-apply-cta${isApplied ? " is-applied" : ""}`}
                data-apply-fabric-cta="true"
                onClick={handleApply}
              >
                {isApplied ? <Check className="sf3d-icon" aria-hidden="true" /> : null}
                <span>{isApplied ? tr("sf3d.appliedCta") : tr("sf3d.applyCta")}</span>
              </button>
            </>
          ) : null}
        </header>
      ) : null}

      {/* Tier Filter Row (Controls Mode: visual stretch dots + 1-word label, range in title) */}
      {isControls ? (
        <div className="sf3d-ctrl-section sf3d-ctrl-tiers" role="group" aria-label={tr("sf3d.tierGroupLabel")}>
          {TIER_FILTERS.map((tier) => {
            const tierLabel = tr(`sf3d.tier.${tier}` as SloperFabric3dKey);
            const dotCount = TIER_DOT_COUNT[tier];
            const tierTooltip =
              tier !== "all"
                ? `${tierLabel} · ${tr(`sf3d.tierRange.${tier}` as SloperFabric3dKey)}`
                : tierLabel;
            return (
              <button
                key={tier}
                type="button"
                className="sf3d-tier-pill"
                data-tier-filter={tier}
                aria-pressed={tierFilter === tier}
                title={tierTooltip}
                onClick={() => setTierFilter(tier)}
              >
                {dotCount > 0 ? (
                  <span className="sf3d-tier-dots" aria-hidden="true">
                    {Array.from({ length: dotCount }, (_, i) => (
                      <span key={i} className="sf3d-tier-dot" />
                    ))}
                  </span>
                ) : null}
                <span>{tierLabel}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* 15-Fabric Swatch Selector & Micro-Tuner (Full & Controls) */}
      {!isVisual ? (
        <div className={isControls ? "sf3d-ctrl-section sf3d-ctrl-swatches" : "sf3d-swatch-rail"}>
          <div className={isControls ? "sf3d-ctrl-swatch-wrap" : "sf3d-swatch-rail-row"}>
            {dualMode ? (
              <div className="sf3d-slot-bar" role="group">
                <button
                  type="button"
                  className="sf3d-slot-pill"
                  aria-pressed={activeSlot === 0}
                  onClick={() => setActiveSlot(0)}
                >
                  {tr("sf3d.slotPrimary")}
                </button>
                <button
                  type="button"
                  className="sf3d-slot-pill"
                  aria-pressed={activeSlot === 1}
                  onClick={() => setActiveSlot(1)}
                >
                  {tr("sf3d.slotCompare")}
                </button>
                <button
                  type="button"
                  className="sf3d-slot-swap"
                  onClick={handleSwapSlots}
                  aria-label={tr("sf3d.swapSlots")}
                  title={tr("sf3d.swapSlots")}
                >
                  <ArrowLeftRight className="sf3d-icon" aria-hidden="true" />
                </button>
              </div>
            ) : null}

            <div
              className={isControls ? "sf3d-swatch-grid" : "sf3d-swatch-strip"}
              role="listbox"
              aria-label={tr("sf3d.swatchGroupLabel")}
            >
              {visibleFabrics.map((item) => {
                const isSelected = item.presetId === activeSwatchId;
                const fabName = tr(`sf3d.fabric.${item.presetId}.name` as SloperFabric3dKey);
                const fabFeel = tr(`sf3d.fabric.${item.presetId}.feel` as SloperFabric3dKey);
                const opticalKind =
                  item.optical.alpha < 0.85
                    ? "sheer"
                    : item.optical.sheen >= 0.7
                      ? "satin"
                      : item.optical.fuzz >= 0.7
                        ? "plush"
                        : "matte";
                return (
                  <button
                    key={item.presetId}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-fabric-swatch={item.presetId}
                    className={`sf3d-swatch-pill${isSelected ? " is-active" : ""}`}
                    title={`${fabName} · ${fabFeel}`}
                    onClick={() => handleSelectSwatch(item.presetId)}
                  >
                    <span
                      className="sf3d-swatch-dot"
                      data-optical={opticalKind}
                      style={{ backgroundColor: item.swatchHex }}
                      aria-hidden="true"
                    />
                    <span className="sf3d-swatch-name">{fabName}</span>
                    {isFull ? (
                      <span
                        className="sf3d-swatch-stock"
                        title={tr("sf3d.stockCount", { count: item.stockCount })}
                      >
                        {tr("sf3d.stockCompact", { count: item.stockCount })}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {isFull ? (
              <button
                type="button"
                className={`sf3d-finetune-toggle${fineTuneOpen ? " is-open" : ""}${hasFeelTuning ? " has-tuning" : ""}`}
                data-sloper-finetune-toggle="true"
                aria-expanded={fineTuneOpen}
                onClick={() => setFineTuneOpen((prev) => !prev)}
              >
                <SlidersHorizontal className="sf3d-icon" aria-hidden="true" />
                <span>{txDag("canvasDag.sloper.fineTune")}</span>
              </button>
            ) : null}
          </div>

          {fineTuneOpen || isControls ? (
            <div
              className={isControls ? "sf3d-ctrl-tuner" : "sf3d-finetune-panel"}
              data-sloper-finetune-panel="true"
            >
              <label className="sf3d-finetune-slider" title={txDag("canvasDag.sloper.stiffness")}>
                <span className="sf3d-finetune-head">
                  <Shield className="sf3d-icon sf3d-tuner-icon" aria-hidden="true" />
                  <strong className="sf3d-finetune-val">
                    {stiffnessBias > 0 ? `+${stiffnessBias}%` : `${stiffnessBias}%`}
                  </strong>
                </span>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={5}
                  value={stiffnessBias}
                  data-sloper-stiffness-slider="true"
                  aria-label={txDag("canvasDag.sloper.stiffness")}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    setStiffnessBias(nextVal);
                    setAppliedSig(null);
                    if (isControls) emitApply({ stiffnessBias: nextVal });
                  }}
                />
              </label>

              <label className="sf3d-finetune-slider" title={txDag("canvasDag.sloper.gravity")}>
                <span className="sf3d-finetune-head">
                  <ArrowDown className="sf3d-icon sf3d-tuner-icon" aria-hidden="true" />
                  <strong className="sf3d-finetune-val">
                    {gravityBias > 0 ? `+${gravityBias}%` : `${gravityBias}%`}
                  </strong>
                </span>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={5}
                  value={gravityBias}
                  data-sloper-gravity-slider="true"
                  aria-label={txDag("canvasDag.sloper.gravity")}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    setGravityBias(nextVal);
                    setAppliedSig(null);
                    if (isControls) emitApply({ gravityBias: nextVal });
                  }}
                />
              </label>

              <div className="sf3d-finetune-wind" title={txDag("canvasDag.sloper.windLevel")}>
                <Wind className="sf3d-icon sf3d-tuner-icon" aria-hidden="true" />
                <div className="sf3d-wind-seg" role="group" aria-label={txDag("canvasDag.sloper.windLevel")}>
                  {([
                    [0, "canvasDag.sloper.windOff"],
                    [1, "canvasDag.sloper.windSoft"],
                    [2, "canvasDag.sloper.windStrong"],
                  ] as const).map(([lvl, key]) => {
                    const lvlLabel = txDag(key);
                    return (
                      <button
                        key={lvl}
                        type="button"
                        className={`sf3d-wind-btn${windLevel === lvl ? " is-active" : ""}`}
                        data-sloper-wind-level={String(lvl)}
                        aria-pressed={windLevel === lvl}
                        aria-label={lvlLabel}
                        title={lvlLabel}
                        onClick={() => handleSetWindLevel(lvl)}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                className="sf3d-reset-feel sf3d-reset-icon-only"
                data-sloper-reset-feel="true"
                disabled={!hasFeelTuning}
                aria-label={txDag("canvasDag.sloper.resetFeel")}
                title={txDag("canvasDag.sloper.resetFeel")}
                onClick={handleResetFeel}
              >
                <RotateCcw className="sf3d-icon" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Bottom Action Row (Controls Mode): 0°/45° grain + Columns2 1/2 + Apply CTA */}
      {isControls ? (
        <div className="sf3d-ctrl-section sf3d-ctrl-footer">
          <div className="sf3d-ctrl-toggles">
            <button
              type="button"
              className="sf3d-tier-pill sf3d-num-pill"
              data-grain-toggle="true"
              aria-pressed={grainDeg === 45}
              aria-label={grainDeg === 0 ? tr("sf3d.grain0") : tr("sf3d.grain45")}
              title={grainDeg === 0 ? tr("sf3d.grain0") : tr("sf3d.grain45")}
              onClick={() => {
                const nextGrain: SloperGrainDeg = grainDeg === 0 ? 45 : 0;
                setGrainDeg(nextGrain);
                setAppliedSig(null);
                emitApply({ grainDeg: nextGrain });
              }}
            >
              {grainDeg === 0 ? "0°" : "45°"}
            </button>

            <button
              type="button"
              className="sf3d-tier-pill sf3d-num-pill"
              data-dual-toggle="true"
              aria-pressed={dualMode}
              aria-label={dualMode ? tr("sf3d.modeDual") : tr("sf3d.modeSingle")}
              title={dualMode ? tr("sf3d.modeDual") : tr("sf3d.modeSingle")}
              onClick={() => {
                const nextDual = !dualMode;
                setDualMode(nextDual);
                setActiveSlot(0);
                emitApply({ dualMode: nextDual });
              }}
            >
              <Columns2 className="sf3d-icon" aria-hidden="true" />
              <span>{dualMode ? "2" : "1"}</span>
            </button>
          </div>

          <button
            type="button"
            className={`sf3d-apply-cta${isApplied ? " is-applied" : ""}`}
            data-apply-fabric-cta="true"
            onClick={handleApply}
          >
            <Check className="sf3d-icon" aria-hidden="true" />
            <span>{isApplied ? tr("sf3d.appliedCta") : tr("sf3d.applyCta")}</span>
          </button>
        </div>
      ) : null}

      {/* Hero 3D Alabaster Studio Stage (Full & Visual) */}
      {!isControls ? (
        <div
          ref={stageRef}
          className={`sf3d-stage${dualMode ? " is-dual" : ""}${isVisual ? " sf3d-stage-visual" : ""}`}
        >
          <div
            className={`sf3d-pane${dualMode && activeSlot === 0 ? " is-focused" : ""}`}
            data-sloper-pane="primary"
          >
            {isFull ? (
              <div className="sf3d-pane-caption">
                <strong className="sf3d-pane-title">{primaryName}</strong>
                <span className="sf3d-pane-sub">
                  {tr(`sf3d.fabric.${primaryFabric.presetId}.feel` as SloperFabric3dKey)}
                  {" · "}
                  {tr("sf3d.stockCount", { count: primaryFabric.stockCount })}
                </span>
              </div>
            ) : null}
            <canvas
              ref={primaryCanvasRef}
              className="sf3d-canvas"
              role="img"
              aria-label={tr("sf3d.viewportAria", {
                sloper: sloperName,
                fabric: primaryName,
                grain: grainDeg,
              })}
              onDoubleClick={handleResetCamera}
              onPointerDown={(e) => onCanvasPointerDown(0, e)}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={onCanvasPointerUp}
              onPointerCancel={onCanvasPointerUp}
              onLostPointerCapture={onCanvasPointerUp}
            />
          </div>

          {dualMode ? (
            <div
              className={`sf3d-pane${activeSlot === 1 ? " is-focused" : ""}`}
              data-sloper-pane="compare"
            >
              {isFull ? (
                <div className="sf3d-pane-caption">
                  <strong className="sf3d-pane-title">{compareName}</strong>
                  <span className="sf3d-pane-sub">
                    {tr(`sf3d.fabric.${compareFabric.presetId}.feel` as SloperFabric3dKey)}
                    {" · "}
                    {tr("sf3d.stockCount", { count: compareFabric.stockCount })}
                  </span>
                </div>
              ) : null}
              <canvas
                ref={compareCanvasRef}
                className="sf3d-canvas"
                role="img"
                aria-label={tr("sf3d.viewportAria", {
                  sloper: sloperName,
                  fabric: compareName,
                  grain: grainDeg,
                })}
                onDoubleClick={handleResetCamera}
                onPointerDown={(e) => onCanvasPointerDown(1, e)}
                onPointerMove={onCanvasPointerMove}
                onPointerUp={onCanvasPointerUp}
                onPointerCancel={onCanvasPointerUp}
                onLostPointerCapture={onCanvasPointerUp}
              />
            </div>
          ) : null}

          {/* Single Frosted Floating Bottom Glass Capsule (DESIGN.md Single-Capsule Law) */}
          <div className="sf3d-capsule-wrap">
            <div
              className={`sf3d-capsule${isVisual ? " sf3d-capsule-compact" : ""}`}
              data-sloper-capsule="true"
              role="toolbar"
              aria-label={tr("sf3d.capsuleAria")}
            >
              {isVisual ? (
                <>
                  <span
                    className="sf3d-capsule-swatch"
                    data-optical={primaryOpticalKind}
                    style={{ backgroundColor: primaryFabric.swatchHex }}
                    title={primaryName}
                    aria-label={primaryName}
                  />
                  <span className="sf3d-capsule-div" aria-hidden="true" />
                </>
              ) : null}

              {CAMERA_PRESETS.map((preset) => {
                const viewLabel = tr(`sf3d.view.${preset}` as SloperFabric3dKey);
                return (
                  <button
                    key={preset}
                    type="button"
                    data-cam-preset={preset}
                    aria-pressed={camPreset === preset}
                    aria-label={viewLabel}
                    title={viewLabel}
                    onClick={() => handleSelectCamera(preset)}
                  >
                    {isVisual ? CAMERA_PRESET_SHORT[preset] : viewLabel}
                  </button>
                );
              })}

              {isVisual ? (
                <>
                  <span className="sf3d-capsule-div" aria-hidden="true" />
                  <button
                    type="button"
                    className="sf3d-capsule-trigger"
                    data-spawn-controls="fabric"
                    aria-label={txDag("canvasDag.visual.tuneFabric")}
                    title={txDag("canvasDag.visual.tuneFabric")}
                    onClick={() => onOpenControls?.()}
                  >
                    <SlidersHorizontal className="sf3d-icon" aria-hidden="true" />
                    <span>{txDag("canvasDag.visual.tuneFabric")}</span>
                  </button>
                </>
              ) : (
                <>
                  <span className="sf3d-capsule-div" aria-hidden="true" />

                  <button
                    type="button"
                    data-wind-toggle="true"
                    aria-pressed={windOn}
                    onClick={handleToggleWind}
                  >
                    <Wind className="sf3d-icon" aria-hidden="true" />
                    <span>{tr("sf3d.wind")}</span>
                  </button>

                  <button
                    type="button"
                    data-poke-trigger="true"
                    onClick={() => handlePoke()}
                  >
                    <Hand className="sf3d-icon" aria-hidden="true" />
                    <span>{tr("sf3d.poke")}</span>
                  </button>

                  <span className="sf3d-capsule-div" aria-hidden="true" />

                  <button
                    type="button"
                    data-grain-toggle="true"
                    aria-pressed={grainDeg === 45}
                    onClick={() => setGrainDeg((prev) => (prev === 0 ? 45 : 0))}
                  >
                    {grainDeg === 0 ? tr("sf3d.grain0") : tr("sf3d.grain45")}
                  </button>

                  <span className="sf3d-capsule-div" aria-hidden="true" />

                  <button
                    type="button"
                    data-dual-toggle="true"
                    aria-pressed={dualMode}
                    onClick={() => {
                      setDualMode((prev) => !prev);
                      setActiveSlot(0);
                    }}
                  >
                    {dualMode ? (
                      <Square className="sf3d-icon" aria-hidden="true" />
                    ) : (
                      <Columns2 className="sf3d-icon" aria-hidden="true" />
                    )}
                    <span>{dualMode ? tr("sf3d.modeSingle") : tr("sf3d.modeDual")}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Quiet Studio Footer: Live Metrics / Dual Delta + Collapsed Pattern Notes (Full Only) */}
      {isFull ? (
        <footer className="sf3d-footer">
          <div className="sf3d-metrics" data-sloper-metrics="true">
            {dualMode ? (
              <span>
                {tr("sf3d.dualDelta", {
                  folds: deltaFolds,
                  width: deltaWidth,
                  drop: deltaDrop,
                })}
              </span>
            ) : (
              <>
                <span>{tr("sf3d.metricHem", { cm: primaryRest.metrics.hemWidthCm.toFixed(1) })}</span>
                <span>{tr("sf3d.metricDrop", { cm: primaryRest.metrics.verticalDropCm.toFixed(1) })}</span>
                <span>{tr("sf3d.metricFolds", { count: primaryRest.metrics.foldCount })}</span>
                <span>{tr("sf3d.metricDrape", { pct: Math.round(primaryRest.metrics.drapeRatio * 100) })}</span>
              </>
            )}
          </div>

          {bookAdvice.length > 0 ? (
            <details className="sf3d-book-notes">
              <summary>{tr("sf3d.bookToggle")}</summary>
              <ul>
                {bookAdvice.map((entry, idx) => {
                  const fabName = tr(`sf3d.fabric.${entry.presetId}.name` as SloperFabric3dKey);
                  const pageStr = entry.pages
                    .map((pg) => tr("sf3d.bookPage", { volume: pg.volume, page: pg.page }))
                    .join(" · ");
                  const msg =
                    entry.id === "sleeve_cap_ease_by_thickness" && entry.easeCm
                      ? tr("sf3d.advice.sleeve_cap_ease_by_thickness", {
                          fabric: fabName,
                          min: entry.easeCm[0],
                          max: entry.easeCm[1],
                        })
                      : tr(`sf3d.advice.${entry.id}` as SloperFabric3dKey, { fabric: fabName });
                  return (
                    <li key={`${entry.id}-${entry.presetId}-${idx}`}>
                      <span>{msg}</span>
                      <span className="sf3d-book-ref">{pageStr}</span>
                    </li>
                  );
                })}
              </ul>
            </details>
          ) : null}
        </footer>
      ) : null}
    </section>
  );
}
