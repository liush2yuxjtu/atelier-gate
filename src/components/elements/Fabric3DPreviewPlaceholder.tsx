import { ArrowDown, Hand, Minus, Plus, RotateCcw, Sparkles, Wind } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  DRAPE_MAX_CORNER_DIFF_CM,
  evaluateL4CornerHeights,
  evaluateSameSloperTryOn,
  resolveSameSloperType,
} from "../../../shared/clo3d-cloth-test.mjs";
import {
  resolveClothPhysics,
  resolveFabricOptical,
  STUDIO_DYE_SWATCHES,
  type StudioDyeId,
} from "../../lib/fabricPhysicsPresets";
import { getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n } from "../../lib/i18n";
import {
  createClothStageRenderer,
  createGarmentStageRenderer,
  evaluateAtelierGateRedZoneReport,
  instantiateClothWasm,
  loadLv3dMesh,
  mat4LookAt,
  mat4Mul,
  mat4Perspective,
  projectPoint,
  publishAtelierGateAxReport,
  type ClothStageRenderer,
  type ClothWasmExports,
  type GarmentStageRenderer,
  type LiteViewerPluginInput,
  type MeshGeometry,
} from "../../lib/liteViewer3d";
import {
  attachSafariGestureZoom,
  classifyWheelIntent,
  createWheelGestureSession,
  getNavInputMode,
} from "../../lib/trackpadGestures";
import type {
  FabricChoice,
  FabricDrapeCompareReceipt,
  FabricElasticityTier,
  FabricSelection,
  GarmentFeel,
  GarmentPackage,
  SloperTryOnAudit,
  VolumeTier,
} from "../../lib/types";
import { DesignerFabricCompare } from "./DesignerFabricCompare";
import { MultiFabricDrapeStage } from "./MultiFabricDrapeStage";

const GRID_W = 25;
const GRID_H = 25;
const PTR_A = 131072;
const FIXED_DT = 1 / 60;
const FLOOR_Y = -0.273;
const CORNER_INDICES = [0, GRID_W - 1, GRID_H * GRID_W - 1, (GRID_H - 1) * GRID_W] as const;
const CORNER_LABELS = ["C1", "C2", "C3", "C4"] as const;
const TRYON_RIG_ID = 5;
const COMPARE_RIG_ID = 6;
const MULTI_DRAPE_RIG_ID = 7;

const RIGS = [
  { id: 0, key: "v2.preview.rig.drape" },
  { id: MULTI_DRAPE_RIG_ID, key: "v2.preview.rig.multiDrape" },
  { id: 1, key: "v2.preview.rig.hang" },
  { id: 4, key: "v2.preview.rig.ruching" },
  { id: 2, key: "v2.preview.rig.cantilever" },
  { id: TRYON_RIG_ID, key: "v2.preview.rig.tryon" },
  { id: COMPARE_RIG_ID, key: "v2.preview.rig.compare" },
] as const;

type TryOnAngle = "front" | "side" | "back";
const TRYON_YAW: Record<TryOnAngle, number> = {
  front: 0.18,
  side: 1.38,
  back: Math.PI - 0.16,
};

const SHADERS = [
  { id: 0, key: "v2.preview.view.fabric" },
  { id: 1, key: "v2.preview.view.strain" },
  { id: 2, key: "v2.preview.view.folds" },
] as const;

const GRAINS = [
  { id: 0, label: "0°", rad: 0 },
  { id: 1, label: "45°", rad: Math.PI / 4 },
  { id: 2, label: "90°", rad: Math.PI / 2 },
] as const;

interface TelemetrySnapshot {
  drapeRatio: number;
  cantileverDeg: number;
  ruchingPct: number;
  warpStrain: number;
  weftStrain: number;
  cornerHeightsCm: [number, number, number, number];
  digitalFolds: number;
  checksum: string;
}

interface ProjectedCornerPin {
  id: (typeof CORNER_LABELS)[number];
  x: number;
  y: number;
  heightCm: number;
}

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  drapeRatio: 0.62,
  cantileverDeg: 45,
  ruchingPct: 84,
  warpStrain: 0.8,
  weftStrain: 0.5,
  cornerHeightsCm: [12.0, 12.0, 12.0, 12.0],
  digitalFolds: 4,
  checksum: "init",
};

function measureClothL4(pos: Float32Array): {
  cornerHeightsCm: [number, number, number, number];
  digitalFolds: number;
} {
  const cornerHeightsCm = CORNER_INDICES.map((k) =>
    Math.round(Math.max(0, (pos[k * 3 + 1] - FLOOR_Y) * 100) * 100) / 100,
  ) as [number, number, number, number];

  // Sample constant rest-radius skirt ring (0.44) around cloth center to count top-down radial folds
  const bins = 72;
  const rads = new Float64Array(bins);
  for (let b = 0; b < bins; b++) {
    const th = (b / bins) * Math.PI * 2;
    const u = 0.5 + 0.44 * Math.cos(th);
    const v = 0.5 + 0.44 * Math.sin(th);
    const gx = u * (GRID_W - 1);
    const gy = v * (GRID_H - 1);
    const ix = Math.min(GRID_W - 2, Math.max(0, Math.floor(gx)));
    const iy = Math.min(GRID_H - 2, Math.max(0, Math.floor(gy)));
    const fx = gx - ix;
    const fy = gy - iy;
    const k00 = iy * GRID_W + ix;
    const k10 = k00 + 1;
    const k01 = k00 + GRID_W;
    const k11 = k01 + 1;
    const x =
      (1 - fx) * (1 - fy) * pos[k00 * 3] +
      fx * (1 - fy) * pos[k10 * 3] +
      (1 - fx) * fy * pos[k01 * 3] +
      fx * fy * pos[k11 * 3];
    const z =
      (1 - fx) * (1 - fy) * pos[k00 * 3 + 2] +
      fx * (1 - fy) * pos[k10 * 3 + 2] +
      (1 - fx) * fy * pos[k01 * 3 + 2] +
      fx * fy * pos[k11 * 3 + 2];
    rads[b] = Math.hypot(x, z);
  }
  let peaks = 0;
  for (let b = 0; b < bins; b++) {
    const prev = rads[(b - 1 + bins) % bins];
    const curr = rads[b];
    const next = rads[(b + 1) % bins];
    if (curr > prev && curr >= next) {
      let lv = curr;
      let rv = curr;
      for (let d = 1; d <= 5; d++) {
        lv = Math.min(lv, rads[(b - d + bins) % bins]);
        rv = Math.min(rv, rads[(b + d) % bins]);
      }
      if (curr - Math.max(lv, rv) >= 0.0008) peaks++;
    }
  }
  return { cornerHeightsCm, digitalFolds: Math.max(2, peaks) };
}

function smoothstepVal(edge0: number, edge1: number, x: number): number {
  const u = clampVal((x - edge0) / (edge1 - edge0), 0, 1);
  return u * u * (3 - 2 * u);
}

function morphSloperForTryOn(
  base: MeshGeometry,
  chestScale: number,
  waistScale: number,
  hipScale: number,
  lengthDeltaM: number,
  baseEaseNorm: number,
  accentuateStress: boolean,
): { pos: Float32Array; ease: Float32Array } {
  const nv = base.pos.length / 3;
  const pos = new Float32Array(base.pos.length);
  const ease = new Float32Array(nv);
  const cz = -0.022;
  const yMin = base.boundsMin[1];
  const yMax = base.boundsMax[1];
  const ySpan = Math.max(0.15, yMax - yMin);

  for (let i = 0; i < nv; i++) {
    const o = i * 3;
    const x = base.pos[o];
    const y = base.pos[o + 1];
    const z = base.pos[o + 2];
    const torsoMask = 1.0 - smoothstepVal(0.18, 0.25, Math.abs(x));
    const upperW = smoothstepVal(1.24, 1.44, y);
    const lowerW = 1.0 - smoothstepVal(1.06, 1.26, y);
    const midW = Math.max(0, 1.0 - upperW - lowerW);
    const radialScale = 1.0 + ((upperW * chestScale + midW * waistScale + lowerW * hipScale) - 1.0) * torsoMask;
    const hemMask = 1.0 - smoothstepVal(yMin, yMin + ySpan * 0.72, y);
    const dy = -lengthDeltaM * hemMask * torsoMask;
    const safeRadial = Math.max(1.008, radialScale);
    const nx = base.norm[o];
    const ny = base.norm[o + 1];
    const nz = base.norm[o + 2];
    const clearance = 0.0045;
    pos[o] = x * safeRadial + nx * clearance;
    pos[o + 1] = y + dy + ny * clearance * 0.35;
    pos[o + 2] = cz + (z - cz) * safeRadial + nz * clearance;

    // Emphasize bust/armhole stress zones cleanly when viewing stress/fit heatmap
    const bustZone = Math.exp(-((y - 1.38) ** 2) / 0.015) * torsoMask;
    const spread = baseEaseNorm < 0.15 ? 0.03 : 0.08;
    const localEase = accentuateStress
      ? clampVal(baseEaseNorm - bustZone * 0.14, 0.0, 0.96)
      : clampVal(baseEaseNorm + (1 - bustZone) * spread, 0.0, 0.96);
    ease[i] = localEase;
  }
  return { pos, ease };
}

function computeChecksum(pos: Float32Array): string {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i < pos.length; i += 15) {
    sx += pos[i];
    sy += pos[i + 1];
    sz += pos[i + 2];
  }
  return `${sx.toFixed(2)}:${sy.toFixed(2)}:${sz.toFixed(2)}`;
}

function defaultCameraForRig(rig: number) {
  if (rig === 0) return { yaw: 0.52, pitch: 0.44, dist: 0.78, targetY: -0.02, panX: 0, panY: 0 };
  if (rig === 1) return { yaw: 0.34, pitch: 0.16, dist: 0.82, targetY: 0.03, panX: 0, panY: 0 };
  if (rig === 2) return { yaw: 0.22, pitch: 0.28, dist: 0.80, targetY: -0.01, panX: 0, panY: 0 };
  return { yaw: 0.34, pitch: 0.20, dist: 0.78, targetY: 0.04, panX: 0, panY: 0 };
}

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function Fabric3DPreviewPlaceholder({
  selected,
  volumeTier,
  fabric,
  feel,
  fabricClass,
  garment,
  l4Ref,
  pluginConfig,
  onTestInspect,
  onL4Metrics,
  onTryOnReport,
  onSelectStretchTier,
  onSelectMultiDrape,
}: {
  selected: boolean;
  volumeTier: VolumeTier;
  fabric?: FabricSelection | null;
  feel?: GarmentFeel;
  fabricClass?: FabricChoice | null;
  garment?: GarmentPackage;
  l4Ref?: { realCornerCm: string; realFolds: string };
  pluginConfig?: LiteViewerPluginInput;
  onTestInspect?: (event: { kind: "rig" | "view" | "grain"; value: string }) => void;
  onL4Metrics?: (metrics: { cornerHeightsCm: [number, number, number, number]; digitalFolds: number }) => void;
  onTryOnReport?: (report: SloperTryOnAudit) => void;
  onSelectStretchTier?: (tier: FabricElasticityTier) => void;
  onSelectMultiDrape?: (presetId: string, receipt: FabricDrapeCompareReceipt) => void;
}) {
  const { t, locale } = useI18n();
  const stageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tryOnCanvasRef = useRef<HTMLCanvasElement>(null);

  const [rig, setRig] = useState<number>(0);
  const [viewMode, setViewMode] = useState<number>(0);
  const [grain, setGrain] = useState<number>(0);
  const [dye, setDye] = useState<StudioDyeId>("auto");
  const [wind, setWind] = useState(false);
  const [gravity, setGravity] = useState(true);
  const [hand, setHand] = useState(false);
  const [ready, setReady] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [cornerPins, setCornerPins] = useState<ProjectedCornerPin[]>([]);
  const [tryOnAngle, setTryOnAngle] = useState<TryOnAngle>("front");
  const [tryOnMeshes, setTryOnMeshes] = useState<{
    avatar: MeshGeometry | null;
    shirt: MeshGeometry | null;
    tee: MeshGeometry | null;
  }>({ avatar: null, shirt: null, tee: null });

  const garmentSpec = useMemo(() => (garment ? getGarmentSpec(garment) : null), [garment]);
  const garmentId = garment?.id ?? "default";
  const explicitCategory = garmentSpec?.measurements.category;
  const [lockedSloper, setLockedSloper] = useState<{ garmentId: string; sloper: "tshirt" | "shirt" }>(() => ({
    garmentId,
    sloper: resolveSameSloperType(
      explicitCategory,
      garment?.fabric ?? fabricClass,
      garmentSpec?.fabric?.prototypeRoute ?? fabric?.prototypeRoute,
    ),
  }));

  useEffect(() => {
    // Lock sloper type to the garment (or explicit measurement category); swapping fabrics keeps the SAME sloper
    if (explicitCategory === "tshirt" || explicitCategory === "shirt") {
      setLockedSloper((prev) =>
        prev.garmentId === garmentId && prev.sloper === explicitCategory
          ? prev
          : { garmentId, sloper: explicitCategory },
      );
      return;
    }
    setLockedSloper((prev) => {
      if (prev.garmentId === garmentId) return prev;
      return {
        garmentId,
        sloper: resolveSameSloperType(
          undefined,
          garment?.fabric ?? fabricClass,
          garmentSpec?.fabric?.prototypeRoute ?? fabric?.prototypeRoute,
        ),
      };
    });
  }, [garmentId, explicitCategory, garment?.fabric, fabricClass, garmentSpec?.fabric?.prototypeRoute, fabric?.prototypeRoute]);

  const sloperType = lockedSloper.sloper;
  const tryOnEval = useMemo(
    () =>
      evaluateSameSloperTryOn({
        sloperType,
        fabric: fabric ?? garmentSpec?.fabric ?? null,
        chestCm: garmentSpec?.measurements.pom.chest ?? null,
        waistCm: garmentSpec?.measurements.pom.waist ?? null,
        hipCm: garmentSpec?.measurements.pom.hip ?? null,
      }),
    [
      sloperType,
      fabric,
      garmentSpec?.fabric,
      garmentSpec?.measurements.pom.chest,
      garmentSpec?.measurements.pom.waist,
      garmentSpec?.measurements.pom.hip,
    ],
  );
  const l4Eval = useMemo(
    () =>
      evaluateL4CornerHeights({
        digitalCornersCm: telemetry.cornerHeightsCm,
        realCornerCm: l4Ref?.realCornerCm ?? "",
        realFolds: l4Ref?.realFolds ?? "",
        digitalFolds: telemetry.digitalFolds,
      }),
    [telemetry.cornerHeightsCm, telemetry.digitalFolds, l4Ref?.realCornerCm, l4Ref?.realFolds],
  );

  useEffect(() => {
    onL4Metrics?.({
      cornerHeightsCm: telemetry.cornerHeightsCm,
      digitalFolds: telemetry.digitalFolds,
    });
  }, [telemetry.cornerHeightsCm, telemetry.digitalFolds, onL4Metrics]);

  useEffect(() => {
    onTryOnReport?.({
      sloperType: tryOnEval.sloperType,
      strainPct: tryOnEval.strainPct,
      stressKpa: tryOnEval.stressKpa,
      tightPct: tryOnEval.tightPct,
      cantWearPct: tryOnEval.cantWearPct,
      status: tryOnEval.status,
    });
  }, [
    tryOnEval.sloperType,
    tryOnEval.strainPct,
    tryOnEval.stressKpa,
    tryOnEval.tightPct,
    tryOnEval.cantWearPct,
    tryOnEval.status,
    onTryOnReport,
  ]);

  const effectiveFeel: GarmentFeel = useMemo(
    () =>
      feel ?? {
        volumeTier,
        flareExpansionCm: 0,
        fullnessRatio: 1,
        cuffElasticTier: "loose",
        cuffContractionRatio: 1,
        interlining: { collarFuse: false, placketFuse: false, cuffFuse: false },
      },
    [feel, volumeTier],
  );

  const physics = useMemo(
    () => resolveClothPhysics(fabric, effectiveFeel, fabricClass),
    [fabric, effectiveFeel, fabricClass],
  );
  const optical = useMemo(
    () => resolveFabricOptical(fabric, fabricClass, dye),
    [fabric, fabricClass, dye],
  );

  const stateRef = useRef({
    rig,
    viewMode,
    grain,
    wind,
    gravity,
    hand,
    physics,
    optical,
    cam: defaultCameraForRig(0),
    activeUntil: 0,
    visible: true,
    mvp: null as Float32Array | null,
  });

  stateRef.current.rig = rig;
  stateRef.current.viewMode = viewMode;
  stateRef.current.grain = grain;
  stateRef.current.wind = wind;
  stateRef.current.gravity = gravity;
  stateRef.current.hand = hand;
  stateRef.current.physics = physics;
  stateRef.current.optical = optical;

  const simRef = useRef<{
    ex: ClothWasmExports;
    renderer: ClothStageRenderer;
    pos: Float32Array;
    norm: Float32Array;
    strain: Float32Array;
    curv: Float32Array;
    tel: Float32Array;
    initializedRig: number;
    initializedSize: number;
    wake: (durationMs?: number) => void;
    applyPhysics: (reinit: boolean, warmup?: number) => void;
    applyEnv: () => void;
    flick: () => void;
    reset: () => void;
  } | null>(null);

  const dragRef = useRef<{
    pointerId: number | null;
    mode: "orbit" | "pan" | "grab" | null;
    lastX: number;
    lastY: number;
    grabWorld: [number, number, number];
    grabDepth: number;
  }>({
    pointerId: null,
    mode: null,
    lastX: 0,
    lastY: 0,
    grabWorld: [0, 0, 0],
    grabDepth: 0.78,
  });
  const wheelSessionRef = useRef(createWheelGestureSession());
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    lastDist: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);

  // Boot WASM solver + WebGL/Canvas2D Lite Viewer renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let cancelled = false;
    let rafId = 0;
    let renderer: ClothStageRenderer | null = null;
    let darkMedia: MediaQueryList | null = null;
    let isDark = false;
    let lastTs = performance.now();
    let accum = 0;
    let frameCount = 0;

    const updateDark = () => {
      const rootTheme = document.documentElement.dataset.theme;
      isDark = rootTheme === "dark" || (!rootTheme && Boolean(darkMedia?.matches));
    };
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
      updateDark();
      darkMedia.addEventListener?.("change", updateDark);
    }

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              stateRef.current.visible = entries[0]?.isIntersecting ?? true;
              if (stateRef.current.visible) simRef.current?.wake(1800);
            },
            { threshold: 0.05 },
          )
        : null;
    observer?.observe(stage);

    const onVisibility = () => {
      if (!document.hidden) simRef.current?.wake(1800);
    };
    document.addEventListener("visibilitychange", onVisibility);

    (async () => {
      try {
        const ex = await instantiateClothWasm();
        if (cancelled) return;
        renderer = createClothStageRenderer(canvas, GRID_W, GRID_H, pluginConfig);

        const mem = ex.memory;
        const offPos = ex.cloth_offset_pos();
        const offNorm = ex.cloth_offset_norm();
        const offStrain = ex.cloth_offset_strain();
        const offCurv = ex.cloth_offset_curvature();
        const offTel = ex.cloth_offset_telemetry();

        const pos = new Float32Array(mem.buffer, PTR_A + offPos, GRID_W * GRID_H * 3);
        const norm = new Float32Array(mem.buffer, PTR_A + offNorm, GRID_W * GRID_H * 3);
        const strain = new Float32Array(mem.buffer, PTR_A + offStrain, GRID_W * GRID_H);
        const curv = new Float32Array(mem.buffer, PTR_A + offCurv, GRID_W * GRID_H);
        const tel = new Float32Array(mem.buffer, PTR_A + offTel, 9);

        const pushTelemetry = () => {
          const l4 = measureClothL4(pos);
          const next = {
            drapeRatio: tel[4] || 0.62,
            cantileverDeg: tel[5] || 0,
            ruchingPct: tel[6] || 84,
            warpStrain: tel[0] || 0,
            weftStrain: tel[1] || 0,
            cornerHeightsCm: l4.cornerHeightsCm,
            digitalFolds: l4.digitalFolds,
            checksum: computeChecksum(pos),
          };
          setTelemetry(next);
          if (renderer && renderer.hasPlugin("ax-red-zone-report")) {
            const fabricLabel =
              typeof fabric?.name === "string"
                ? fabric.name
                : fabric?.name?.[locale] || fabric?.name?.["zh-CN"] || "fabric-swatch";
            const axReport = evaluateAtelierGateRedZoneReport({
              garmentId: fabricLabel,
              engine: "atelier-gate-wasm",
              warpStrainPct: next.warpStrain,
              weftStrainPct: next.weftStrain,
              enabledPlugins: [...renderer.getEnabledPlugins()],
            });
            renderer.setAxRedZoneReport(axReport);
            publishAtelierGateAxReport("cloth", axReport);
          }
        };

        const applyEnv = () => {
          const s = stateRef.current;
          const g = s.gravity ? -9.81 : -0.65;
          const w = s.wind ? 2.15 : 0.08;
          ex.cloth_set_env(PTR_A, g, w * 0.88, s.wind ? 0.14 : 0.0, w * 0.48, s.wind ? 0.55 : 0.05);
        };

        const applyPhysics = (reinit: boolean, warmup = 56) => {
          const s = stateRef.current;
          const p = s.physics;
          if (reinit) {
            ex.cloth_init(PTR_A, GRID_W, GRID_H, s.rig, p.swatchSizeM);
            if (simRef.current) {
              simRef.current.initializedRig = s.rig;
              simRef.current.initializedSize = p.swatchSizeM;
            }
          }
          ex.cloth_set_physics(
            PTR_A,
            p.stretchWarpRatio, p.stretchWeftRatio, p.shearing,
            p.bendingWarpRatio, p.bendingWeftRatio, p.bendingBiasRatio,
            p.bucklingRatio, p.bucklingRatio, p.bucklingRatio,
            p.bucklingStiff, p.bucklingStiff, p.bucklingStiff,
            p.friction, p.friction,
            p.weight, p.thickness,
          );
          ex.cloth_set_modes(PTR_A, s.grain, 0, 0);
          ex.cloth_set_ruching(PTR_A, 0, p.ruchingRatio, p.ruchingStrength);
          applyEnv();
          if (reinit) {
            for (let i = 0; i < warmup; i++) ex.cloth_step(PTR_A, FIXED_DT);
            ex.cloth_reset_peaks(PTR_A);
          }
          pushTelemetry();
        };

        const renderFrame = () => {
          if (!renderer) return;
          const s = stateRef.current;
          const cw = Math.max(1, canvas.clientWidth);
          const ch = Math.max(1, canvas.clientHeight);
          const aspect = cw / ch;
          const proj = mat4Perspective(0.66, aspect, 0.05, 12.0);
          const cp = Math.cos(s.cam.pitch);
          const sp = Math.sin(s.cam.pitch);
          // Shift camera slightly right when desktop overlay panel sits on the right
          const baseTargetX = cw >= 740 ? 0.11 : 0.0;
          const targetX = baseTargetX + s.cam.panX;
          const targetY = s.cam.targetY + s.cam.panY;
          const eye: [number, number, number] = [
            targetX + s.cam.dist * cp * Math.sin(s.cam.yaw),
            targetY + s.cam.dist * sp,
            s.cam.dist * cp * Math.cos(s.cam.yaw),
          ];
          const mvp = mat4Mul(proj, mat4LookAt(eye, [targetX, targetY, 0], [0, 1, 0]));
          s.mvp = mvp;
          canvas.dataset.camDist = s.cam.dist.toFixed(3);
          canvas.dataset.camPan = `${s.cam.panX.toFixed(3)},${s.cam.panY.toFixed(3)}`;

          renderer.render({
            mvp,
            camPos: eye,
            rig: s.rig,
            viewModeInt: s.viewMode,
            dark: isDark,
            pos,
            norm,
            strain,
            curv,
            optical: s.optical,
            grainRad: GRAINS[s.grain]?.rad ?? 0,
          });

          if (s.rig === 0) {
            const nextPins: ProjectedCornerPin[] = [];
            for (let idx = 0; idx < CORNER_INDICES.length; idx++) {
              const k = CORNER_INDICES[idx];
              const pr = projectPoint(mvp, pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2], cw, ch);
              if (!pr) continue;
              const hCm = Math.round(Math.max(0, (pos[k * 3 + 1] - FLOOR_Y) * 100) * 100) / 100;
              nextPins.push({
                id: CORNER_LABELS[idx],
                x: clampVal(pr.sx, 48, Math.max(48, cw - 48)),
                y: clampVal(pr.sy, 58, Math.max(58, ch - 84)),
                heightCm: hCm,
              });
            }
            setCornerPins((prev) => {
              if (
                prev.length === nextPins.length &&
                prev.every(
                  (p, i) =>
                    Math.abs(p.x - nextPins[i].x) < 1.5 &&
                    Math.abs(p.y - nextPins[i].y) < 1.5 &&
                    Math.abs(p.heightCm - nextPins[i].heightCm) < 0.05,
                )
              ) {
                return prev;
              }
              return nextPins;
            });
          }
        };

        const tick = (now: number) => {
          rafId = 0;
          if (cancelled) return;
          const s = stateRef.current;
          if (document.hidden || !s.visible) return;

          const dtReal = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
          lastTs = now;
          accum += dtReal;
          let steps = 0;
          while (accum >= FIXED_DT && steps < 2) {
            ex.cloth_step(PTR_A, FIXED_DT);
            accum -= FIXED_DT;
            steps++;
          }

          renderFrame();
          if (steps > 0 && (++frameCount % 8 === 0 || dragRef.current.mode === "grab")) {
            pushTelemetry();
          }

          const keepRunning =
            s.wind ||
            !s.gravity ||
            dragRef.current.mode !== null ||
            now < s.activeUntil;
          if (!keepRunning) {
            pushTelemetry();
          } else {
            rafId = requestAnimationFrame(tick);
          }
        };

        const wake = (durationMs = 3600) => {
          stateRef.current.activeUntil = Math.max(stateRef.current.activeUntil, performance.now() + durationMs);
          if (!rafId && !cancelled && !document.hidden && stateRef.current.visible) {
            lastTs = performance.now();
            rafId = requestAnimationFrame(tick);
          }
        };

        const flick = () => {
          ex.cloth_impulse_flick(PTR_A, 0.34, 0.88, 0.42);
          for (let i = 0; i < 4; i++) ex.cloth_step(PTR_A, FIXED_DT);
          renderFrame();
          pushTelemetry();
          wake(4200);
        };

        const reset = () => {
          stateRef.current.cam = defaultCameraForRig(stateRef.current.rig);
          applyPhysics(true, 54);
          renderFrame();
          wake(3200);
        };

        simRef.current = {
          ex,
          renderer,
          pos,
          norm,
          strain,
          curv,
          tel,
          initializedRig: stateRef.current.rig,
          initializedSize: stateRef.current.physics.swatchSizeM,
          wake,
          applyPhysics,
          applyEnv,
          flick,
          reset,
        };

        applyPhysics(true, 96);
        renderFrame();
        setReady(true);
        wake(2800);

        const resizeObs =
          typeof ResizeObserver !== "undefined"
            ? new ResizeObserver(() => {
                renderFrame();
                wake(900);
              })
            : null;
        resizeObs?.observe(stage);

        return () => {
          resizeObs?.disconnect();
        };
      } catch {
        // Fallback stays quiet without console spam
      }
    })();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      darkMedia?.removeEventListener?.("change", updateDark);
      renderer?.dispose();
      simRef.current = null;
    };
  }, []);

  const prevRigRef = useRef<number>(rig);
  // React to rig / physics / grain / dye / viewMode / wind / gravity updates
  useEffect(() => {
    const wasNonSim =
      prevRigRef.current === TRYON_RIG_ID ||
      prevRigRef.current === COMPARE_RIG_ID ||
      prevRigRef.current === MULTI_DRAPE_RIG_ID;
    prevRigRef.current = rig;
    if (rig === TRYON_RIG_ID || rig === COMPARE_RIG_ID || rig === MULTI_DRAPE_RIG_ID) return;
    const sim = simRef.current;
    if (!sim) return;
    const needReinit =
      wasNonSim ||
      sim.initializedRig !== rig ||
      Math.abs(sim.initializedSize - physics.swatchSizeM) > 0.015;
    if (sim.initializedRig !== rig) {
      stateRef.current.cam = defaultCameraForRig(rig);
    }
    sim.applyPhysics(needReinit, wasNonSim ? 96 : 52);
    if (!needReinit) {
      sim.ex.cloth_impulse_flick(PTR_A, 0.09, 0.18, 0.08);
      for (let i = 0; i < 6; i++) sim.ex.cloth_step(PTR_A, FIXED_DT);
    }
    sim.wake(3800);
  }, [rig, physics, grain]);

  // Same-type sloper 3D try-on stage (reuses Mia avatar + locked shirt/tee sloper mesh)
  const tryOnCamRef = useRef({
    yaw: TRYON_YAW.front,
    pitch: 0.08,
    dist: 1.52,
    targetY: 1.35,
    panX: 0,
    panY: 0,
  });
  const tryOnRendererRef = useRef<GarmentStageRenderer | null>(null);
  const tryOnDragRef = useRef<{
    pointerId: number | null;
    mode: "orbit" | "pan" | null;
    lastX: number;
    lastY: number;
  }>({ pointerId: null, mode: null, lastX: 0, lastY: 0 });

  useEffect(() => {
    if (rig !== TRYON_RIG_ID) return;
    if (tryOnMeshes.avatar && tryOnMeshes.shirt && tryOnMeshes.tee) return;
    let alive = true;
    Promise.all([
      loadLv3dMesh("mia_avatar_lite.bin"),
      loadLv3dMesh("garment_shirt_lite.bin"),
      loadLv3dMesh("garment_tee_lite.bin"),
    ])
      .then(([avatar, shirt, tee]) => {
        if (alive) setTryOnMeshes({ avatar, shirt, tee });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [rig, tryOnMeshes.avatar, tryOnMeshes.shirt, tryOnMeshes.tee]);

  const activeTryOnMesh = sloperType === "tshirt" ? tryOnMeshes.tee : tryOnMeshes.shirt;
  const morphedTryOn = useMemo(() => {
    if (!activeTryOnMesh) return null;
    const pom = garmentSpec?.measurements.pom;
    const isTee = sloperType === "tshirt";
    const chestCm = pom?.chest ?? (isTee ? 92.5 : 100);
    const waistCm = pom?.waist ?? (isTee ? 74.5 : 86);
    const hipCm = pom?.hip ?? (isTee ? 98.5 : 103);
    const lengthCm = pom?.length ?? (isTee ? 58 : 63);
    const volBoost =
      volumeTier === "full_flare" ? 0.07 : volumeTier === "balloon" ? 0.04 : volumeTier === "soft_a" ? 0.02 : 0;
    const chestScale = clampVal(1.0 + (chestCm - 98) / 140, 0.88, 1.30);
    const waistScale = clampVal(1.0 + (waistCm - 86) / 135 + volBoost * 0.5, 0.88, 1.32);
    const hipScale = clampVal(1.0 + (hipCm - 102) / 145 + volBoost, 0.90, 1.38);
    const lengthDeltaM = clampVal((lengthCm - (isTee ? 58 : 62)) * 0.0085, -0.09, 0.14);
    return morphSloperForTryOn(
      activeTryOnMesh,
      chestScale,
      waistScale,
      hipScale,
      lengthDeltaM,
      tryOnEval.heatmapEaseNorm,
      viewMode === 2,
    );
  }, [activeTryOnMesh, garmentSpec?.measurements.pom, sloperType, volumeTier, tryOnEval.heatmapEaseNorm, viewMode]);

  const renderTryOnRef = useRef<() => void>(() => {});
  renderTryOnRef.current = () => {
    const canvas = tryOnCanvasRef.current;
    const renderer = tryOnRendererRef.current;
    if (!canvas || !renderer) return;
    const rootTheme = document.documentElement.dataset.theme;
    const isDark =
      rootTheme === "dark" ||
      (!rootTheme && typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
    const cw = Math.max(1, canvas.clientWidth);
    const ch = Math.max(1, canvas.clientHeight);
    const proj = mat4Perspective(0.62, cw / ch, 0.05, 16.0);
    const { yaw, pitch, dist, targetY, panX, panY } = tryOnCamRef.current;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const baseTargetX = cw >= 740 ? 0.08 : 0.0;
    const lookX = baseTargetX + panX;
    const lookY = targetY + panY;
    const eye: [number, number, number] = [
      lookX + dist * cp * Math.sin(yaw),
      lookY + dist * sp,
      dist * cp * Math.cos(yaw),
    ];
    const mvp = mat4Mul(proj, mat4LookAt(eye, [lookX, lookY, -0.02], [0, 1, 0]));
    renderer.render({
      mvp,
      camPos: eye,
      dark: Boolean(isDark),
      avatar: tryOnMeshes.avatar,
      garmentPos: morphedTryOn?.pos ?? null,
      garmentNorm: activeTryOnMesh?.norm ?? null,
      garmentIdx: activeTryOnMesh?.idx ?? null,
      garmentEase: morphedTryOn?.ease ?? null,
      showGarment: true,
      fitMapMode: viewMode !== 0,
      optical,
      pomRibbon: null,
    });
  };

  useEffect(() => {
    if (rig !== TRYON_RIG_ID) return;
    const canvas = tryOnCanvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const renderer = createGarmentStageRenderer(canvas, pluginConfig);
    tryOnRendererRef.current = renderer;
    renderTryOnRef.current();
    const resizeObs =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => renderTryOnRef.current()) : null;
    resizeObs?.observe(stage);
    return () => {
      resizeObs?.disconnect();
      renderer.dispose();
      tryOnRendererRef.current = null;
    };
  }, [rig, pluginConfig]);

  useEffect(() => {
    if (rig === TRYON_RIG_ID) {
      renderTryOnRef.current();
    }
  }, [rig, tryOnMeshes, morphedTryOn, activeTryOnMesh, viewMode, optical, tryOnAngle]);

  useEffect(() => {
    if (rig !== TRYON_RIG_ID) return;
    const canvas = tryOnCanvasRef.current;
    if (!canvas) return;
    const onTryOnWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const intent = classifyWheelIntent(event, getNavInputMode(), wheelSessionRef.current);
      if (intent.kind === "absorb") return;
      if (intent.kind === "zoom") {
        tryOnCamRef.current.dist = clampVal(tryOnCamRef.current.dist / intent.factor, 0.82, 2.45);
      } else {
        const panScale = tryOnCamRef.current.dist * 0.00095;
        tryOnCamRef.current.panX = clampVal(tryOnCamRef.current.panX + intent.dx * panScale, -0.34, 0.34);
        tryOnCamRef.current.panY = clampVal(tryOnCamRef.current.panY - intent.dy * panScale, -0.34, 0.34);
      }
      renderTryOnRef.current();
    };
    canvas.addEventListener("wheel", onTryOnWheel, { passive: false });
    const detachSafari = attachSafariGestureZoom(canvas, wheelSessionRef.current, (ratio) => {
      tryOnCamRef.current.dist = clampVal(tryOnCamRef.current.dist / ratio, 0.82, 2.45);
      renderTryOnRef.current();
    });
    return () => {
      canvas.removeEventListener("wheel", onTryOnWheel);
      detachSafari();
    };
  }, [rig]);

  function onTryOnPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 && event.button !== 1 && event.button !== 2 && event.pointerType !== "touch") return;
    event.stopPropagation();
    const isPan = event.button === 1 || event.button === 2 || (event.button === 0 && event.shiftKey);
    tryOnDragRef.current = {
      pointerId: event.pointerId,
      mode: isPan ? "pan" : "orbit",
      lastX: event.clientX,
      lastY: event.clientY,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic pointer capture error
    }
  }

  function onTryOnPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (tryOnDragRef.current.pointerId !== event.pointerId || !tryOnDragRef.current.mode) return;
    event.stopPropagation();
    const dx = event.clientX - tryOnDragRef.current.lastX;
    const dy = event.clientY - tryOnDragRef.current.lastY;
    tryOnDragRef.current.lastX = event.clientX;
    tryOnDragRef.current.lastY = event.clientY;
    if (tryOnDragRef.current.mode === "pan") {
      const panScale = tryOnCamRef.current.dist * 0.0012;
      tryOnCamRef.current.panX = clampVal(tryOnCamRef.current.panX - dx * panScale, -0.34, 0.34);
      tryOnCamRef.current.panY = clampVal(tryOnCamRef.current.panY + dy * panScale, -0.34, 0.34);
    } else {
      tryOnCamRef.current.yaw -= dx * 0.009;
      tryOnCamRef.current.pitch = clampVal(tryOnCamRef.current.pitch + dy * 0.007, -0.35, 0.85);
    }
    renderTryOnRef.current();
  }

  function onTryOnPointerUp(event: PointerEvent<HTMLCanvasElement>) {
    if (tryOnDragRef.current.pointerId === event.pointerId) {
      tryOnDragRef.current.pointerId = null;
      tryOnDragRef.current.mode = null;
    }
  }

  function selectTryOnAngle(angle: TryOnAngle) {
    setTryOnAngle(angle);
    tryOnCamRef.current.yaw = TRYON_YAW[angle];
    tryOnCamRef.current.pitch = 0.08;
    tryOnCamRef.current.panX = 0;
    tryOnCamRef.current.panY = 0;
    renderTryOnRef.current();
  }

  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.applyEnv();
    if (wind) {
      sim.ex.cloth_impulse_flick(PTR_A, 0.42, 0.16, 0.24);
    } else if (!gravity) {
      sim.ex.cloth_impulse_flick(PTR_A, 0.04, 0.36, 0.04);
    }
    for (let i = 0; i < 8; i++) sim.ex.cloth_step(PTR_A, FIXED_DT);
    setTelemetry((prev) => ({ ...prev, checksum: computeChecksum(sim.pos) }));
    sim.wake(4500);
  }, [wind, gravity]);

  useEffect(() => {
    simRef.current?.wake(1200);
  }, [viewMode, dye, optical]);

  // Native non-passive wheel + Safari pinch gesture handlers on 3D canvas:
  // Trackpad two-finger swipe = 3D pan; two-finger pinch (or Mouse wheel) = 3D zoom; zero leak to outer canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const applyPanPx = (dxPx: number, dyPx: number) => {
      const s = stateRef.current;
      const panScale = s.cam.dist * 0.0011;
      s.cam.panX = clampVal(s.cam.panX + dxPx * panScale, -0.36, 0.36);
      s.cam.panY = clampVal(s.cam.panY - dyPx * panScale, -0.28, 0.28);
      simRef.current?.wake(1200);
    };

    const applyZoomFactor = (factor: number) => {
      const s = stateRef.current;
      s.cam.dist = clampVal(s.cam.dist / factor, 0.44, 1.65);
      simRef.current?.wake(1200);
    };

    const onNativeWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const intent = classifyWheelIntent(event, getNavInputMode(), wheelSessionRef.current);
      if (intent.kind === "absorb") return;
      if (intent.kind === "zoom") {
        applyZoomFactor(intent.factor);
      } else {
        applyPanPx(intent.dx, intent.dy);
      }
    };

    canvas.addEventListener("wheel", onNativeWheel, { passive: false });
    const detachSafari = attachSafariGestureZoom(canvas, wheelSessionRef.current, (ratio) => {
      applyZoomFactor(ratio);
    });
    return () => {
      canvas.removeEventListener("wheel", onNativeWheel);
      detachSafari();
    };
  }, []);

  function pickVertex(clientX: number, clientY: number) {
    const sim = simRef.current;
    const canvas = canvasRef.current;
    const mvp = stateRef.current.mvp;
    if (!sim || !canvas || !mvp) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    let best: { idx: number; world: [number, number, number]; depth: number } | null = null;
    let bestD2 = 52 * 52;
    for (let k = 0; k < GRID_W * GRID_H; k++) {
      const pr = projectPoint(mvp, sim.pos[k * 3], sim.pos[k * 3 + 1], sim.pos[k * 3 + 2], rect.width, rect.height);
      if (!pr) continue;
      const d2 = (pr.sx - mx) ** 2 + (pr.sy - my) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = { idx: k, world: [sim.pos[k * 3], sim.pos[k * 3 + 1], sim.pos[k * 3 + 2]], depth: pr.w };
      }
    }
    return best;
  }

  function screenDeltaToWorld(dxPx: number, dyPx: number, dist: number): [number, number, number] {
    const canvas = canvasRef.current;
    const height = Math.max(1, canvas?.getBoundingClientRect().height ?? 320);
    const scale = (2 * dist * Math.tan(0.66 * 0.5)) / height;
    const { yaw, pitch } = stateRef.current.cam;
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    const sp = Math.sin(pitch);
    const cp = Math.cos(pitch);
    const right: [number, number, number] = [cy, 0, -sy];
    const up: [number, number, number] = [-sy * sp, cp, -cy * sp];
    return [
      (right[0] * dxPx - up[0] * dyPx) * scale,
      (right[1] * dxPx - up[1] * dyPx) * scale,
      (right[2] * dxPx - up[2] * dyPx) * scale,
    ];
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === "touch") {
      event.stopPropagation();
      const sim = simRef.current;
      if (!sim) return;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic/canceled pointer capture errors
      }
      const touches = activeTouchesRef.current;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size === 2) {
        if (dragRef.current.mode === "grab") {
          sim.ex.cloth_end_grab(PTR_A);
        }
        dragRef.current.pointerId = null;
        dragRef.current.mode = null;
        const pts = Array.from(touches.values());
        pinchRef.current = {
          lastDist: Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          lastMidX: (pts[0].x + pts[1].x) * 0.5,
          lastMidY: (pts[0].y + pts[1].y) * 0.5,
        };
        sim.wake(2400);
        return;
      }
      if (touches.size > 2) return;
    } else if (event.button !== 0 && event.button !== 1 && event.button !== 2) {
      return;
    }
    event.stopPropagation();
    const sim = simRef.current;
    if (!sim) return;
    dragRef.current.pointerId = event.pointerId;
    dragRef.current.lastX = event.clientX;
    dragRef.current.lastY = event.clientY;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic/canceled pointer capture errors
    }

    if (event.button === 1 || event.button === 2 || (event.button === 0 && event.shiftKey)) {
      dragRef.current.mode = "pan";
      sim.wake(2400);
      return;
    }

    if (hand && (event.button === 0 || event.pointerType === "touch")) {
      const hit = pickVertex(event.clientX, event.clientY);
      const target = hit ?? {
        idx: Math.floor((GRID_H * 0.6) * GRID_W + GRID_W * 0.5),
        world: [
          sim.pos[Math.floor((GRID_H * 0.6) * GRID_W + GRID_W * 0.5) * 3],
          sim.pos[Math.floor((GRID_H * 0.6) * GRID_W + GRID_W * 0.5) * 3 + 1],
          sim.pos[Math.floor((GRID_H * 0.6) * GRID_W + GRID_W * 0.5) * 3 + 2],
        ] as [number, number, number],
        depth: stateRef.current.cam.dist,
      };
      dragRef.current.mode = "grab";
      dragRef.current.grabWorld = [...target.world];
      dragRef.current.grabDepth = target.depth;
      sim.ex.cloth_start_grab(PTR_A, target.idx, target.world[0], target.world[1], target.world[2], 3.4);
      sim.wake(4000);
      return;
    }

    dragRef.current.mode = "orbit";
    sim.wake(2400);
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === "touch") {
      const touches = activeTouchesRef.current;
      if (touches.has(event.pointerId)) {
        touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }
      if (touches.size === 2 && pinchRef.current) {
        event.stopPropagation();
        const pts = Array.from(touches.values());
        const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const ratio = clampVal(dist / pinchRef.current.lastDist, 0.72, 1.38);
        const dx = midX - pinchRef.current.lastMidX;
        const dy = midY - pinchRef.current.lastMidY;
        pinchRef.current.lastDist = dist;
        pinchRef.current.lastMidX = midX;
        pinchRef.current.lastMidY = midY;

        const s = stateRef.current;
        s.cam.dist = clampVal(s.cam.dist / ratio, 0.44, 1.65);
        const panScale = s.cam.dist * 0.0014;
        s.cam.panX = clampVal(s.cam.panX - dx * panScale, -0.36, 0.36);
        s.cam.panY = clampVal(s.cam.panY + dy * panScale, -0.28, 0.28);
        simRef.current?.wake(1600);
        return;
      }
    }

    if (dragRef.current.pointerId !== event.pointerId || !dragRef.current.mode) return;
    event.stopPropagation();
    const sim = simRef.current;
    if (!sim) return;
    const dx = event.clientX - dragRef.current.lastX;
    const dy = event.clientY - dragRef.current.lastY;
    dragRef.current.lastX = event.clientX;
    dragRef.current.lastY = event.clientY;

    if (dragRef.current.mode === "orbit") {
      stateRef.current.cam.yaw -= dx * 0.0085;
      stateRef.current.cam.pitch = Math.max(-0.25, Math.min(1.22, stateRef.current.cam.pitch + dy * 0.0075));
      sim.wake(1600);
    } else if (dragRef.current.mode === "pan") {
      const panScale = stateRef.current.cam.dist * 0.0014;
      stateRef.current.cam.panX = clampVal(stateRef.current.cam.panX - dx * panScale, -0.36, 0.36);
      stateRef.current.cam.panY = clampVal(stateRef.current.cam.panY + dy * panScale, -0.28, 0.28);
      sim.wake(1600);
    } else if (dragRef.current.mode === "grab") {
      const d = screenDeltaToWorld(dx, dy, dragRef.current.grabDepth);
      dragRef.current.grabWorld[0] += d[0];
      dragRef.current.grabWorld[1] += d[1];
      dragRef.current.grabWorld[2] += d[2];
      sim.ex.cloth_move_grab(
        PTR_A,
        dragRef.current.grabWorld[0],
        dragRef.current.grabWorld[1],
        dragRef.current.grabWorld[2],
      );
      for (let i = 0; i < 3; i++) sim.ex.cloth_step(PTR_A, FIXED_DT);
      setTelemetry((prev) => ({ ...prev, checksum: computeChecksum(sim.pos) }));
      sim.wake(3200);
    }
  }

  function onPointerUp(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === "touch") {
      const touches = activeTouchesRef.current;
      touches.delete(event.pointerId);
      if (touches.size < 2) {
        pinchRef.current = null;
      }
      if (touches.size === 1) {
        const [remainId, pt] = Array.from(touches.entries())[0];
        dragRef.current.pointerId = remainId;
        dragRef.current.mode = "orbit";
        dragRef.current.lastX = pt.x;
        dragRef.current.lastY = pt.y;
        return;
      }
    }
    if (dragRef.current.pointerId !== event.pointerId) return;
    const sim = simRef.current;
    if (dragRef.current.mode === "grab" && sim) {
      sim.ex.cloth_end_grab(PTR_A);
      sim.wake(3200);
    }
    dragRef.current.pointerId = null;
    dragRef.current.mode = null;
  }

  function zoomStage(multiplier: number) {
    if (rig === TRYON_RIG_ID) {
      tryOnCamRef.current.dist = clampVal(tryOnCamRef.current.dist * multiplier, 0.82, 2.45);
      renderTryOnRef.current();
      return;
    }
    stateRef.current.cam.dist = clampVal(stateRef.current.cam.dist * multiplier, 0.44, 1.65);
    simRef.current?.wake(1200);
  }

  function resetCameraView() {
    if (rig === TRYON_RIG_ID) {
      selectTryOnAngle("front");
      tryOnCamRef.current.dist = 1.52;
      renderTryOnRef.current();
      return;
    }
    stateRef.current.cam = defaultCameraForRig(stateRef.current.rig);
    simRef.current?.wake(1200);
  }

  const activeName = fabric ? fabric.name[locale] : t("v2.preview.defaultFabric");
  const primaryMetric =
    rig === TRYON_RIG_ID
      ? { label: t("fit3d.bulbPressure"), value: `${tryOnEval.stressKpa} kPa` }
      : rig === 2
        ? { label: t("v2.preview.metric.cantilever"), value: `${telemetry.cantileverDeg.toFixed(0)}°` }
        : rig === 4
          ? { label: t("v2.preview.metric.ruching"), value: `${telemetry.ruchingPct.toFixed(0)}%` }
          : { label: t("v2.preview.metric.drape"), value: telemetry.drapeRatio.toFixed(2) };
  const realCornerNum =
    l4Ref?.realCornerCm && Number.isFinite(Number(l4Ref.realCornerCm)) ? Number(l4Ref.realCornerCm) : null;
  const realFoldsNum =
    l4Ref?.realFolds && Number.isFinite(Number(l4Ref.realFolds)) ? Number(l4Ref.realFolds) : null;
  const l4VerdictLabel =
    l4Eval.status === "pass"
      ? t("fabric.l4VerdictPass")
      : l4Eval.status === "fail"
        ? t("fabric.l4VerdictFail")
        : t("fabric.l4VerdictReview");
  const tryOnVerdictLabel =
    tryOnEval.status === "pass"
      ? t("fabric.tryonPass")
      : tryOnEval.status === "tight"
        ? t("fabric.tryonTight")
        : t("fabric.tryonCantWear");

  return (
    <section
      ref={stageRef}
      aria-label={t("v2.preview.title")}
      className="fabric-preview-stage lv-stage"
      data-selected={selected ? "true" : "false"}
      data-ready={ready ? "true" : "false"}
      data-tryon-active={rig === TRYON_RIG_ID ? "true" : "false"}
      data-compare-active={rig === COMPARE_RIG_ID ? "true" : "false"}
      data-multidrape-active={rig === MULTI_DRAPE_RIG_ID ? "true" : "false"}
    >
      <canvas
        ref={canvasRef}
        hidden={rig === TRYON_RIG_ID || rig === COMPARE_RIG_ID || rig === MULTI_DRAPE_RIG_ID}
        className="fabric-preview-figure lv-canvas"
        aria-label={t("v2.preview.canvasAria")}
        data-tug={hand}
        data-wind={wind}
        data-gravity={gravity}
        data-rig={rig}
        data-view={viewMode}
        data-cloth-checksum={telemetry.checksum}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={resetCameraView}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
      />

      {rig === TRYON_RIG_ID ? (
        <canvas
          ref={tryOnCanvasRef}
          className="fabric-preview-figure lv-canvas"
          aria-label={t("v2.preview.rig.tryon")}
          data-rig={TRYON_RIG_ID}
          data-view={viewMode}
          data-sloper-type={sloperType}
          data-tryon-status={tryOnEval.status}
          onContextMenu={(e) => e.preventDefault()}
          onDoubleClick={resetCameraView}
          onPointerDown={onTryOnPointerDown}
          onPointerMove={onTryOnPointerMove}
          onPointerUp={onTryOnPointerUp}
          onPointerCancel={onTryOnPointerUp}
          onLostPointerCapture={onTryOnPointerUp}
        />
      ) : null}

      {rig === COMPARE_RIG_ID ? (
        <DesignerFabricCompare
          activeTier={fabric?.elasticityTier ?? null}
          onApplyStretchTier={onSelectStretchTier}
        />
      ) : null}

      {rig === MULTI_DRAPE_RIG_ID ? (
        <MultiFabricDrapeStage
          activeFabric={fabric}
          garment={garment}
          onSelectFabricPreset={onSelectMultiDrape}
        />
      ) : null}

      {/* Projected 3D Corner Height Pins (C1..C4) directly on the 50x50cm Drape Cloth */}
      {rig === 0 && ready
        ? cornerPins.map((pin) => {
            const diff =
              realCornerNum !== null ? Math.round(Math.abs(pin.heightCm - realCornerNum) * 100) / 100 : null;
            const pinStatus =
              diff === null ? undefined : diff <= DRAPE_MAX_CORNER_DIFF_CM + 1e-9 ? "pass" : "fail";
            return (
              <div
                key={pin.id}
                data-l4-corner={pin.id}
                data-corner-cm={pin.heightCm.toFixed(2)}
                data-status={pinStatus}
                className="lv-corner-pin"
                style={{ left: `${pin.x}px`, top: `${pin.y}px` }}
              >
                <span>{pin.id}</span>
                <strong>{pin.heightCm.toFixed(1)} cm</strong>
                {diff !== null ? <span>Δ{diff.toFixed(2)}</span> : null}
              </div>
            );
          })
        : null}

      {/* Live L4 Official Redline HUD on Cloth Drape Stage */}
      {rig === 0 && ready ? (
        <div
          data-l4-hud="true"
          data-l4-status={l4Eval.status}
          data-l4-folds={telemetry.digitalFolds}
          className="lv-l4-hud"
          aria-live="polite"
        >
          <span>
            {l4Eval.maxCornerDiffCm !== null && realFoldsNum !== null
              ? t("fabric.l4HudCompare", {
                  diff: l4Eval.maxCornerDiffCm.toFixed(2),
                  digital: telemetry.digitalFolds,
                  real: realFoldsNum,
                  rule: realFoldsNum < 8 ? t("fabric.l4RuleExact") : t("fabric.l4RulePlusMinusOne"),
                })
              : t("fabric.l4HudSpread", {
                  spread: (l4Eval.spreadCm ?? 0).toFixed(2),
                  folds: telemetry.digitalFolds,
                })}
          </span>
          <span className="lv-l4-badge" data-status={l4Eval.status}>
            {l4VerdictLabel}
          </span>
        </div>
      ) : null}

      {/* Live Same-Type Sloper Try-On Readout HUD */}
      {rig === TRYON_RIG_ID ? (
        <div
          data-tryon-hud="true"
          data-sloper-type={sloperType}
          data-tryon-status={tryOnEval.status}
          className="lv-l4-hud"
          aria-live="polite"
        >
          <strong>
            {sloperType === "tshirt" ? t("fabric.tryonSloperTee") : t("fabric.tryonSloperShirt")}
          </strong>
          <span>·</span>
          <span>
            {t("fabric.tryonMetrics", {
              strain: tryOnEval.strainPct.toFixed(1),
              stress: tryOnEval.stressKpa.toFixed(1),
              tight: tryOnEval.tightPct.toFixed(1),
              cantWear: tryOnEval.cantWearPct.toFixed(1),
            })}
          </span>
          <span className="lv-l4-badge" data-status={tryOnEval.status}>
            {tryOnVerdictLabel}
          </span>
        </div>
      ) : null}

      {/* Top-Left Lite Viewer Floating Pill Bar: Rig · Shader View · Grain */}
      <div className="lv-hud-top" onPointerDown={(e) => e.stopPropagation()}>
        <div className="lv-pill-group" role="group" aria-label={t("v2.preview.rigLabel")}>
          {RIGS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={rig === item.id}
              onClick={() => {
                setRig(item.id);
                onTestInspect?.({
                  kind: "rig",
                  value:
                    item.id === TRYON_RIG_ID
                      ? "tryon"
                      : item.id === COMPARE_RIG_ID
                        ? "compare"
                        : item.id === MULTI_DRAPE_RIG_ID
                          ? "multi_drape"
                          : t(item.key),
                });
              }}
            >
              {t(item.key)}
            </button>
          ))}
        </div>
        {rig !== COMPARE_RIG_ID && rig !== MULTI_DRAPE_RIG_ID ? (
          <div className="lv-pill-group" role="group" aria-label={t("v2.preview.viewLabel")}>
            {SHADERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={viewMode === item.id}
                onClick={() => {
                  setViewMode(item.id);
                  const viewTag = item.id === 1 ? "strain" : item.id === 2 ? "folds" : "fabric";
                  onTestInspect?.({ kind: "view", value: viewTag });
                }}
              >
                {t(item.key)}
              </button>
            ))}
          </div>
        ) : null}
        {rig !== TRYON_RIG_ID && rig !== COMPARE_RIG_ID && rig !== MULTI_DRAPE_RIG_ID ? (
          <div className="lv-pill-group lv-pill-compact" role="group" aria-label={t("v2.preview.grainLabel")}>
            {GRAINS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={grain === item.id}
                onClick={() => {
                  setGrain(item.id);
                  onTestInspect?.({ kind: "grain", value: item.label });
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Top-Right Quiet Material Telemetry Strip */}
      {rig !== COMPARE_RIG_ID && rig !== MULTI_DRAPE_RIG_ID ? (
        <div className="lv-telemetry" aria-live="polite">
          <span className="lv-tel-title">{activeName}</span>
          <span className="lv-tel-sep" aria-hidden="true">·</span>
          <span className="lv-tel-num">{Math.round(physics.weight)} g/m²</span>
          <span className="lv-tel-sep" aria-hidden="true">·</span>
          <span className="lv-tel-num">{primaryMetric.label} {primaryMetric.value}</span>
          <span className="lv-tel-sep lv-tel-extra" aria-hidden="true">·</span>
          <span className="lv-tel-num lv-tel-extra">
            {t("v2.preview.metric.strain", {
              warp: telemetry.warpStrain.toFixed(1),
              weft: telemetry.weftStrain.toFixed(1),
            })}
          </span>
        </div>
      ) : null}

      {/* Bottom Floating Lite Viewer Control Capsule */}
      {rig !== COMPARE_RIG_ID && rig !== MULTI_DRAPE_RIG_ID ? (
      <div className="fabric-preview-caption" onPointerDown={(e) => e.stopPropagation()}>
        <div role="group" aria-label={t("v2.preview.controls")} className="fabric-preview-capsule">
          {rig === TRYON_RIG_ID ? (
            <>
              {(["front", "side", "back"] as const).map((angle) => (
                <button
                  key={angle}
                  type="button"
                  aria-pressed={tryOnAngle === angle}
                  onClick={() => selectTryOnAngle(angle)}
                >
                  {t(`v2.pom.angle.${angle}`)}
                </button>
              ))}
              <span className="lv-cap-divider" aria-hidden="true" />
              <button type="button" onClick={() => zoomStage(1.16)} title={t("v2.preview.zoomOut")} aria-label={t("v2.preview.zoomOut")}>
                <Minus aria-hidden="true" />
              </button>
              <button type="button" onClick={() => zoomStage(0.86)} title={t("v2.preview.zoomIn")} aria-label={t("v2.preview.zoomIn")}>
                <Plus aria-hidden="true" />
              </button>
              <button type="button" onClick={resetCameraView} title={t("v2.preview.reset")} aria-label={t("v2.preview.reset")}>
                <RotateCcw aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <button type="button" aria-pressed={wind} onClick={() => setWind((v) => !v)}>
                <Wind aria-hidden="true" />{t("v2.preview.wind")}
              </button>
              <button type="button" aria-pressed={gravity} onClick={() => setGravity((v) => !v)}>
                <ArrowDown aria-hidden="true" />{t("v2.preview.gravity")}
              </button>
              <button type="button" aria-pressed={hand} onClick={() => setHand((v) => !v)}>
                <Hand aria-hidden="true" />{t("v2.preview.tug")}
              </button>
              <span className="lv-cap-divider" aria-hidden="true" />
              <button type="button" onClick={() => simRef.current?.flick()} title={t("v2.preview.flick")}>
                <Sparkles aria-hidden="true" />{t("v2.preview.flick")}
              </button>
              <button type="button" onClick={() => zoomStage(1.16)} title={t("v2.preview.zoomOut")} aria-label={t("v2.preview.zoomOut")}>
                <Minus aria-hidden="true" />
              </button>
              <button type="button" onClick={() => zoomStage(0.86)} title={t("v2.preview.zoomIn")} aria-label={t("v2.preview.zoomIn")}>
                <Plus aria-hidden="true" />
              </button>
              <button type="button" onClick={() => simRef.current?.reset()} title={t("v2.preview.reset")} aria-label={t("v2.preview.reset")}>
                <RotateCcw aria-hidden="true" />
              </button>
            </>
          )}
          <span className="lv-cap-divider lv-dye-wrap" aria-hidden="true" />
          <div className="lv-dye-dots lv-dye-wrap" role="group" aria-label={t("v2.preview.dyeLabel")}>
            {STUDIO_DYE_SWATCHES.map((sw) => (
              <button
                key={sw.id}
                type="button"
                className="lv-dye-dot"
                aria-pressed={dye === sw.id}
                aria-label={t(`v2.preview.dye.${sw.id}`)}
                style={
                  sw.hex === "auto"
                    ? { background: "conic-gradient(#c79a3b 0 90deg,#2d456b 90deg 180deg,#7d2b38 180deg 270deg,#3c5442 270deg)" }
                    : { background: sw.hex }
                }
                onClick={() => setDye(sw.id)}
              />
            ))}
          </div>
        </div>
      </div>
      ) : null}
    </section>
  );
}
