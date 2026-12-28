import { ArrowDown, Hand, Minus, Plus, RotateCcw, Sparkles, Wind } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  resolveClothPhysics,
  resolveFabricOptical,
  STUDIO_DYE_SWATCHES,
  type StudioDyeId,
} from "../../lib/fabricPhysicsPresets";
import { useI18n } from "../../lib/i18n";
import {
  createClothStageRenderer,
  evaluateAtelierGateRedZoneReport,
  instantiateClothWasm,
  mat4LookAt,
  mat4Mul,
  mat4Perspective,
  projectPoint,
  publishAtelierGateAxReport,
  type ClothStageRenderer,
  type ClothWasmExports,
  type LiteViewerPluginInput,
} from "../../lib/liteViewer3d";
import {
  attachSafariGestureZoom,
  classifyWheelIntent,
  createWheelGestureSession,
  getNavInputMode,
} from "../../lib/trackpadGestures";
import type { FabricChoice, FabricSelection, GarmentFeel, VolumeTier } from "../../lib/types";

const GRID_W = 25;
const GRID_H = 25;
const PTR_A = 131072;
const FIXED_DT = 1 / 60;

const RIGS = [
  { id: 0, key: "v2.preview.rig.drape" },
  { id: 1, key: "v2.preview.rig.hang" },
  { id: 4, key: "v2.preview.rig.ruching" },
  { id: 2, key: "v2.preview.rig.cantilever" },
] as const;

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
  checksum: string;
}

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  drapeRatio: 0.62,
  cantileverDeg: 45,
  ruchingPct: 84,
  warpStrain: 0.8,
  weftStrain: 0.5,
  checksum: "init",
};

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
  pluginConfig,
  onTestInspect,
}: {
  selected: boolean;
  volumeTier: VolumeTier;
  fabric?: FabricSelection | null;
  feel?: GarmentFeel;
  fabricClass?: FabricChoice | null;
  pluginConfig?: LiteViewerPluginInput;
  onTestInspect?: (event: { kind: "rig" | "view" | "grain"; value: string }) => void;
}) {
  const { t, locale } = useI18n();
  const stageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [rig, setRig] = useState<number>(0);
  const [viewMode, setViewMode] = useState<number>(0);
  const [grain, setGrain] = useState<number>(0);
  const [dye, setDye] = useState<StudioDyeId>("auto");
  const [wind, setWind] = useState(false);
  const [gravity, setGravity] = useState(true);
  const [hand, setHand] = useState(false);
  const [ready, setReady] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);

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
          const next = {
            drapeRatio: tel[4] || 0.62,
            cantileverDeg: tel[5] || 0,
            ruchingPct: tel[6] || 84,
            warpStrain: tel[0] || 0,
            weftStrain: tel[1] || 0,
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
          if (keepRunning) {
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

  // React to rig / physics / grain / dye / viewMode / wind / gravity updates
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    const needReinit =
      sim.initializedRig !== rig || Math.abs(sim.initializedSize - physics.swatchSizeM) > 0.015;
    if (sim.initializedRig !== rig) {
      stateRef.current.cam = defaultCameraForRig(rig);
    }
    sim.applyPhysics(needReinit, 52);
    if (!needReinit) {
      sim.ex.cloth_impulse_flick(PTR_A, 0.09, 0.18, 0.08);
      for (let i = 0; i < 6; i++) sim.ex.cloth_step(PTR_A, FIXED_DT);
    }
    sim.wake(3800);
  }, [rig, physics, grain]);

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
    stateRef.current.cam.dist = clampVal(stateRef.current.cam.dist * multiplier, 0.44, 1.65);
    simRef.current?.wake(1200);
  }

  function resetCameraView() {
    stateRef.current.cam = defaultCameraForRig(stateRef.current.rig);
    simRef.current?.wake(1200);
  }

  const activeName = fabric ? fabric.name[locale] : t("v2.preview.defaultFabric");
  const primaryMetric =
    rig === 2
      ? { label: t("v2.preview.metric.cantilever"), value: `${telemetry.cantileverDeg.toFixed(0)}°` }
      : rig === 4
        ? { label: t("v2.preview.metric.ruching"), value: `${telemetry.ruchingPct.toFixed(0)}%` }
        : { label: t("v2.preview.metric.drape"), value: telemetry.drapeRatio.toFixed(2) };

  return (
    <section
      ref={stageRef}
      aria-label={t("v2.preview.title")}
      className="fabric-preview-stage lv-stage"
      data-selected={selected ? "true" : "false"}
      data-ready={ready ? "true" : "false"}
    >
      <canvas
        ref={canvasRef}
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
                onTestInspect?.({ kind: "rig", value: t(item.key) });
              }}
            >
              {t(item.key)}
            </button>
          ))}
        </div>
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
      </div>

      {/* Top-Right Quiet Material Telemetry Strip */}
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

      {/* Bottom Floating Lite Viewer Control Capsule */}
      <div className="fabric-preview-caption" onPointerDown={(e) => e.stopPropagation()}>
        <div role="group" aria-label={t("v2.preview.controls")} className="fabric-preview-capsule">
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
    </section>
  );
}
