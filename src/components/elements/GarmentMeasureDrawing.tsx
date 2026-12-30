import { Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { resolveFabricOptical } from "../../lib/fabricPhysicsPresets";
import { getGarmentSpec } from "../../lib/garmentSpec";
import { useI18n } from "../../lib/i18n";
import {
  createGarmentStageRenderer,
  evaluateAtelierGateRedZoneReport,
  loadLv3dMesh,
  mat4LookAt,
  mat4Mul,
  mat4Perspective,
  projectPoint,
  publishAtelierGateAxReport,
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
import type { GarmentPackage, PomKey } from "../../lib/types";

type MeasureViewMode = "textured" | "fitmap" | "avatar";
type CameraPreset = "front" | "side" | "back";

const CAMERA_YAW: Record<CameraPreset, number> = {
  front: 0.16,
  side: 1.38,
  back: Math.PI - 0.14,
};

const BASE_BODY_BUST_CM = 93.35;
const BASE_BODY_WAIST_CM = 73.66;
const BASE_BODY_HIP_CM = 100.33;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function buildRibbonTriangles(points: Array<[number, number, number]>, halfWidth: number, closed: boolean): Float32Array {
  const segCount = closed ? points.length : Math.max(0, points.length - 1);
  if (segCount === 0) return new Float32Array(0);
  const out = new Float32Array(segCount * 6 * 3);
  let ptr = 0;

  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    const dx = tx / tl;
    const dy = ty / tl;
    const dz = tz / tl;

    // Cross tangent with world-up (or X axis when near-vertical) to build visible ribbon thickness
    const useUp = Math.abs(dy) < 0.85;
    const refX = useUp ? 0 : 1;
    const refY = useUp ? 1 : 0;
    const refZ = 0;
    let sx = dy * refZ - dz * refY;
    let sy = dz * refX - dx * refZ;
    let sz = dx * refY - dy * refX;
    let sl = Math.hypot(sx, sy, sz) || 1;
    sx = (sx / sl) * halfWidth;
    sy = (sy / sl) * halfWidth;
    sz = (sz / sl) * halfWidth;

    const a0x = a[0] - sx, a0y = a[1] - sy, a0z = a[2] - sz;
    const a1x = a[0] + sx, a1y = a[1] + sy, a1z = a[2] + sz;
    const b0x = b[0] - sx, b0y = b[1] - sy, b0z = b[2] - sz;
    const b1x = b[0] + sx, b1y = b[1] + sy, b1z = b[2] + sz;

    out[ptr++] = a0x; out[ptr++] = a0y; out[ptr++] = a0z;
    out[ptr++] = b0x; out[ptr++] = b0y; out[ptr++] = b0z;
    out[ptr++] = a1x; out[ptr++] = a1y; out[ptr++] = a1z;

    out[ptr++] = a1x; out[ptr++] = a1y; out[ptr++] = a1z;
    out[ptr++] = b0x; out[ptr++] = b0y; out[ptr++] = b0z;
    out[ptr++] = b1x; out[ptr++] = b1y; out[ptr++] = b1z;
  }
  return out;
}

function buildPomRibbon3D(
  active: PomKey,
  chestScale: number,
  waistScale: number,
  hipScale: number,
  hemY: number,
  isTee: boolean,
): { triangles: Float32Array; anchor: [number, number, number] } {
  const cz = -0.022;
  const pts: Array<[number, number, number]> = [];
  const makeLoop = (y: number, rx: number, rz: number, cx = 0, zCenter = cz, n = 40) => {
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      pts.push([cx + Math.cos(ang) * rx, y, zCenter + Math.sin(ang) * rz]);
    }
    return { triangles: buildRibbonTriangles(pts, 0.0042, true), anchor: [cx + rx * 0.72, y, zCenter + rz * 0.72] as [number, number, number] };
  };

  if (active === "chest") {
    return makeLoop(1.375, 0.168 * chestScale, 0.128 * chestScale);
  }
  if (active === "waist") {
    return makeLoop(1.225, 0.142 * waistScale, 0.112 * waistScale);
  }
  if (active === "hip") {
    return makeLoop(Math.max(1.01, hemY + 0.025), 0.172 * hipScale, 0.128 * hipScale);
  }
  if (active === "neckCirc" || active === "neckW") {
    return makeLoop(1.548, 0.072, 0.068, 0, -0.032, 30);
  }
  if (active === "shoulder") {
    const hw = 0.188 * Math.sqrt(chestScale);
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      const x = -hw + u * hw * 2;
      const arc = Math.sin(u * Math.PI);
      pts.push([x, 1.505 + arc * 0.034, -0.042 + arc * 0.014]);
    }
    return { triangles: buildRibbonTriangles(pts, 0.0044, false), anchor: [0, 1.545, -0.024] };
  }
  if (active === "armhole") {
    const cx = 0.168 * Math.sqrt(Math.max(1.0, chestScale));
    for (let i = 0; i < 32; i++) {
      const ang = (i / 32) * Math.PI * 2;
      pts.push([
        cx + Math.cos(ang) * 0.018,
        1.434 + Math.sin(ang) * 0.082,
        -0.026 + Math.cos(ang) * 0.068,
      ]);
    }
    return { triangles: buildRibbonTriangles(pts, 0.0042, true), anchor: [cx + 0.032, 1.445, 0.05] };
  }
  if (active === "cuff") {
    const cx = isTee ? 0.285 : 0.495;
    const cy = isTee ? 1.325 : 1.155;
    const rad = isTee ? 0.078 : 0.056;
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      pts.push([
        cx + Math.cos(ang) * rad * 0.55,
        cy + Math.sin(ang) * rad,
        -0.035 + Math.cos(ang) * rad * 0.85,
      ]);
    }
    return { triangles: buildRibbonTriangles(pts, 0.0042, true), anchor: [cx, cy + rad, 0.02] };
  }
  if (active === "bicep") {
    const cx = 0.265;
    const cy = 1.35;
    const rad = 0.076;
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      pts.push([
        cx + Math.cos(ang) * rad * 0.55,
        cy + Math.sin(ang) * rad,
        -0.035 + Math.cos(ang) * rad * 0.85,
      ]);
    }
    return { triangles: buildRibbonTriangles(pts, 0.0042, true), anchor: [cx, cy + rad, 0.02] };
  }
  if (active === "sleeveLen") {
    const endX = isTee ? 0.295 : 0.505;
    const endY = isTee ? 1.32 : 1.145;
    for (let i = 0; i <= 18; i++) {
      const u = i / 18;
      pts.push([0.178 + (endX - 0.178) * u, 1.508 + (endY - 1.508) * u, -0.02 + Math.sin(u * Math.PI) * 0.03]);
    }
    return { triangles: buildRibbonTriangles(pts, 0.0044, false), anchor: [(0.178 + endX) * 0.5, (1.508 + endY) * 0.5 + 0.03, 0.02] };
  }

  // length: vertical tape along center-front from HPS to hem
  const topY = 1.555;
  const botY = Math.max(0.98, hemY);
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    const y = topY + (botY - topY) * u;
    const bustOut = Math.exp(-((y - 1.38) ** 2) / 0.012) * 0.022;
    pts.push([0.055, y, 0.098 * chestScale + bustOut]);
  }
  return { triangles: buildRibbonTriangles(pts, 0.0044, false), anchor: [0.06, (topY + botY) * 0.5, 0.125] };
}

function morphGarment(
  base: MeshGeometry,
  chestScale: number,
  waistScale: number,
  hipScale: number,
  lengthDeltaM: number,
  chestEaseNorm: number,
  waistEaseNorm: number,
  hipEaseNorm: number,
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

    // Torso mask avoids distorting sleeves when adjusting torso circumference
    const torsoMask = 1.0 - smoothstep(0.18, 0.25, Math.abs(x));
    const upperW = smoothstep(1.24, 1.44, y);
    const lowerW = 1.0 - smoothstep(1.06, 1.26, y);
    const midW = Math.max(0, 1.0 - upperW - lowerW);
    const radialScale = 1.0 + ((upperW * chestScale + midW * waistScale + lowerW * hipScale) - 1.0) * torsoMask;

    // Gentle vertical length scaling anchored at shoulder line (y = 1.54)
    const hemMask = 1.0 - smoothstep(yMin, yMin + ySpan * 0.72, y);
    const dy = -lengthDeltaM * hemMask * torsoMask;

    // Push slightly outward along normal (+5mm) and prevent inward collapse so Mia skin never pokes through
    const safeRadial = Math.max(1.008, radialScale);
    const nx = base.norm[o];
    const ny = base.norm[o + 1];
    const nz = base.norm[o + 2];
    const clearance = 0.0045;
    const dx = x * safeRadial + nx * clearance;
    const dz = cz + (z - cz) * safeRadial + nz * clearance;
    pos[o] = dx;
    pos[o + 1] = y + dy + ny * clearance * 0.35;
    pos[o + 2] = dz;

    const localEase = upperW * chestEaseNorm + midW * waistEaseNorm + lowerW * hipEaseNorm;
    ease[i] = clamp(localEase * torsoMask + chestEaseNorm * (1 - torsoMask), 0, 1);
  }
  return { pos, ease };
}

export function GarmentMeasureDrawing({
  active,
  garment,
  pluginConfig,
  initialDisplayMode = "textured",
  designerMinimal = false,
}: {
  active: PomKey | null;
  garment?: GarmentPackage;
  pluginConfig?: LiteViewerPluginInput;
  initialDisplayMode?: MeasureViewMode;
  designerMinimal?: boolean;
}) {
  const { t } = useI18n();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [displayMode, setDisplayMode] = useState<MeasureViewMode>(initialDisplayMode);
  const [camPreset, setCamPreset] = useState<CameraPreset>("front");
  const [meshes, setMeshes] = useState<{
    avatar: MeshGeometry | null;
    shirt: MeshGeometry | null;
    tee: MeshGeometry | null;
  }>({ avatar: null, shirt: null, tee: null });
  const [callout, setCallout] = useState<{ x: number; y: number } | null>(null);

  const spec = garment ? getGarmentSpec(garment) : null;
  const pom = spec?.measurements.pom;
  const category = spec?.measurements.category ?? "shirt";
  const isTee = category === "tshirt";
  const volumeTier = spec?.feel.volumeTier ?? "soft_a";

  const chestCm = pom?.chest ?? 98;
  const waistCm = pom?.waist ?? 86;
  const hipCm = pom?.hip ?? 102;
  const lengthCm = pom?.length ?? (isTee ? 58 : 63);
  const activeValue = active ? pom?.[active] ?? null : null;

  const fullnessRatio = spec?.feel.fullnessRatio;
  const volBoost =
    Number.isFinite(fullnessRatio)
      ? clamp(((fullnessRatio as number) - 1.0) * 0.065, 0, 0.12)
      : volumeTier === "full_flare" ? 0.08 : volumeTier === "balloon" ? 0.05 : volumeTier === "soft_a" ? 0.02 : 0;
  const chestScale = clamp(1.0 + (chestCm - 98) / 140, 0.88, 1.32);
  const waistScale = clamp(1.0 + (waistCm - 86) / 135 + volBoost * 0.5, 0.88, 1.35);
  const hipScale = clamp(1.0 + (hipCm - 102) / 145 + volBoost, 0.90, 1.42);
  const lengthDeltaM = clamp((lengthCm - (isTee ? 58 : 62)) * 0.0085, -0.09, 0.14);

  const chestEase = chestCm - BASE_BODY_BUST_CM;
  const waistEase = waistCm - BASE_BODY_WAIST_CM;
  const hipEase = hipCm - BASE_BODY_HIP_CM;
  const chestEaseNorm = clamp((chestEase + 2) / 26, 0, 1);
  const waistEaseNorm = clamp((waistEase + 2) / 28, 0, 1);
  const hipEaseNorm = clamp((hipEase + 2) / 28, 0, 1);

  const optical = useMemo(
    () => resolveFabricOptical(spec?.fabric, garment?.fabric, "auto"),
    [spec?.fabric, garment?.fabric],
  );

  const activeGarmentMesh = isTee ? meshes.tee : meshes.shirt;
  const morphed = useMemo(() => {
    if (!activeGarmentMesh) return null;
    return morphGarment(
      activeGarmentMesh,
      chestScale,
      waistScale,
      hipScale,
      lengthDeltaM,
      chestEaseNorm,
      waistEaseNorm,
      hipEaseNorm,
    );
  }, [activeGarmentMesh, chestScale, waistScale, hipScale, lengthDeltaM, chestEaseNorm, waistEaseNorm, hipEaseNorm]);

  const hemY = activeGarmentMesh ? activeGarmentMesh.boundsMin[1] - lengthDeltaM : 1.08;
  const pomRibbon = useMemo(() => {
    if (!active) return null;
    return buildPomRibbon3D(active, chestScale, waistScale, hipScale, hemY, isTee);
  }, [active, chestScale, waistScale, hipScale, hemY, isTee]);

  const camRef = useRef({
    yaw: CAMERA_YAW.front,
    pitch: 0.07,
    dist: 1.58,
    targetY: 1.36,
    panX: 0,
    panY: 0,
  });
  const rendererRef = useRef<GarmentStageRenderer | null>(null);
  const dragRef = useRef<{ pointerId: number | null; mode: "orbit" | "pan" | null; lastX: number; lastY: number }>({
    pointerId: null,
    mode: null,
    lastX: 0,
    lastY: 0,
  });
  const wheelSessionRef = useRef(createWheelGestureSession());
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    lastDist: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);

  // Load real CLO3D Mia avatar + CLO3D garment binary meshes once (cached across mounts)
  useEffect(() => {
    let alive = true;
    Promise.all([
      loadLv3dMesh("mia_avatar_lite.bin"),
      loadLv3dMesh("garment_shirt_lite.bin"),
      loadLv3dMesh("garment_tee_lite.bin"),
    ])
      .then(([avatar, shirt, tee]) => {
        if (alive) setMeshes({ avatar, shirt, tee });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const renderNowRef = useRef<() => void>(() => {});
  renderNowRef.current = () => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return;

    const rootTheme = document.documentElement.dataset.theme;
    const isDark =
      rootTheme === "dark" ||
      (!rootTheme && typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);

    const cw = Math.max(1, canvas.clientWidth);
    const ch = Math.max(1, canvas.clientHeight);
    const aspect = cw / ch;
    const proj = mat4Perspective(0.62, aspect, 0.05, 16.0);
    const { yaw, pitch, dist, targetY, panX, panY } = camRef.current;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const lookX = panX;
    const lookY = targetY + panY;
    const eye: [number, number, number] = [
      lookX + dist * cp * Math.sin(yaw),
      lookY + dist * sp,
      dist * cp * Math.cos(yaw),
    ];
    const mvp = mat4Mul(proj, mat4LookAt(eye, [lookX, lookY, -0.02], [0, 1, 0]));
    canvas.dataset.camDist = dist.toFixed(3);
    canvas.dataset.camPan = `${panX.toFixed(3)},${panY.toFixed(3)}`;
    canvas.dataset.camYaw = yaw.toFixed(3);

    renderer.render({
      mvp,
      camPos: eye,
      dark: Boolean(isDark),
      avatar: meshes.avatar,
      garmentPos: morphed?.pos ?? null,
      garmentNorm: activeGarmentMesh?.norm ?? null,
      garmentIdx: activeGarmentMesh?.idx ?? null,
      garmentEase: morphed?.ease ?? null,
      showGarment: displayMode !== "avatar",
      fitMapMode: displayMode === "fitmap",
      optical,
      pomRibbon: pomRibbon?.triangles ?? null,
    });

    if (pomRibbon) {
      const pr = projectPoint(mvp, pomRibbon.anchor[0], pomRibbon.anchor[1], pomRibbon.anchor[2], cw, ch);
      if (pr) {
        setCallout({
          x: clamp(pr.sx, 72, Math.max(72, cw - 72)),
          y: clamp(pr.sy, 54, Math.max(54, ch - 54)),
        });
      }
    } else {
      setCallout(null);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const renderer = createGarmentStageRenderer(canvas, pluginConfig);
    rendererRef.current = renderer;
    renderNowRef.current();

    const resizeObs =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => renderNowRef.current()) : null;
    resizeObs?.observe(stage);

    const mq = typeof window !== "undefined" ? window.matchMedia?.("(prefers-color-scheme: dark)") : null;
    const onTheme = () => renderNowRef.current();
    mq?.addEventListener?.("change", onTheme);

    return () => {
      resizeObs?.disconnect();
      mq?.removeEventListener?.("change", onTheme);
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || !renderer.hasPlugin("ax-red-zone-report")) return;
    const axReport = evaluateAtelierGateRedZoneReport({
      garmentId: garment?.title || "mia-garment",
      engine: "atelier-gate-lv3d",
      easeDeltasCm: [
        { key: "chest", label: t("v2.pom.chest"), deltaCm: chestEase },
        { key: "waist", label: t("v2.pom.waist"), deltaCm: waistEase },
        { key: "hip", label: t("v2.pom.hip"), deltaCm: hipEase },
      ],
      enabledPlugins: [...renderer.getEnabledPlugins()],
    });
    renderer.setAxRedZoneReport(axReport);
    publishAtelierGateAxReport("garment", axReport);
  }, [garment?.title, chestEase, waistEase, hipEase, t]);

  useEffect(() => {
    renderNowRef.current();
  }, [meshes, morphed, activeGarmentMesh, displayMode, optical, pomRibbon]);

  // Native non-passive wheel + Safari pinch handlers on 3D garment stage:
  // Trackpad two-finger swipe = 3D pan; two-finger pinch (or Mouse wheel) = 3D zoom; zero leak to outer canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const applyPanPx = (dxPx: number, dyPx: number) => {
      const cam = camRef.current;
      const panScale = cam.dist * 0.00095;
      cam.panX = clamp(cam.panX + dxPx * panScale, -0.34, 0.34);
      cam.panY = clamp(cam.panY - dyPx * panScale, -0.34, 0.34);
      renderNowRef.current();
    };

    const applyZoomFactor = (factor: number) => {
      camRef.current.dist = clamp(camRef.current.dist / factor, 0.78, 2.55);
      renderNowRef.current();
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

  function selectCamera(preset: CameraPreset) {
    setCamPreset(preset);
    camRef.current.yaw = CAMERA_YAW[preset];
    camRef.current.pitch = preset === "side" ? 0.08 : 0.10;
    camRef.current.panX = 0;
    camRef.current.panY = 0;
    renderNowRef.current();
  }

  function resetCamera() {
    setCamPreset("front");
    camRef.current = {
      yaw: CAMERA_YAW.front,
      pitch: 0.07,
      dist: 1.58,
      targetY: 1.36,
      panX: 0,
      panY: 0,
    };
    renderNowRef.current();
  }

  function zoomCamera(multiplier: number) {
    camRef.current.dist = clamp(camRef.current.dist * multiplier, 0.78, 2.55);
    renderNowRef.current();
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === "touch") {
      event.stopPropagation();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic/canceled pointer capture errors
      }
      const touches = activeTouchesRef.current;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size === 2) {
        dragRef.current.pointerId = null;
        dragRef.current.mode = null;
        const pts = Array.from(touches.values());
        pinchRef.current = {
          lastDist: Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          lastMidX: (pts[0].x + pts[1].x) * 0.5,
          lastMidY: (pts[0].y + pts[1].y) * 0.5,
        };
        return;
      }
      if (touches.size > 2) return;
    } else if (event.button !== 0 && event.button !== 1 && event.button !== 2) {
      return;
    }
    event.stopPropagation();
    const isPan = event.button === 1 || event.button === 2 || (event.button === 0 && event.shiftKey);
    dragRef.current = {
      pointerId: event.pointerId,
      mode: isPan ? "pan" : "orbit",
      lastX: event.clientX,
      lastY: event.clientY,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic/canceled pointer capture errors
    }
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
        const ratio = clamp(dist / pinchRef.current.lastDist, 0.72, 1.38);
        const dx = midX - pinchRef.current.lastMidX;
        const dy = midY - pinchRef.current.lastMidY;
        pinchRef.current.lastDist = dist;
        pinchRef.current.lastMidX = midX;
        pinchRef.current.lastMidY = midY;

        camRef.current.dist = clamp(camRef.current.dist / ratio, 0.78, 2.55);
        const panScale = camRef.current.dist * 0.0012;
        camRef.current.panX = clamp(camRef.current.panX - dx * panScale, -0.34, 0.34);
        camRef.current.panY = clamp(camRef.current.panY + dy * panScale, -0.34, 0.34);
        renderNowRef.current();
        return;
      }
    }

    if (dragRef.current.pointerId !== event.pointerId || !dragRef.current.mode) return;
    event.stopPropagation();
    const dx = event.clientX - dragRef.current.lastX;
    const dy = event.clientY - dragRef.current.lastY;
    dragRef.current.lastX = event.clientX;
    dragRef.current.lastY = event.clientY;
    if (dragRef.current.mode === "pan") {
      const panScale = camRef.current.dist * 0.0012;
      camRef.current.panX = clamp(camRef.current.panX - dx * panScale, -0.34, 0.34);
      camRef.current.panY = clamp(camRef.current.panY + dy * panScale, -0.34, 0.34);
    } else {
      camRef.current.yaw -= dx * 0.009;
      camRef.current.pitch = clamp(camRef.current.pitch + dy * 0.007, -0.35, 0.85);
    }
    renderNowRef.current();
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
        dragRef.current = { pointerId: remainId, mode: "orbit", lastX: pt.x, lastY: pt.y };
        return;
      }
    }
    if (dragRef.current.pointerId === event.pointerId) {
      dragRef.current.pointerId = null;
      dragRef.current.mode = null;
    }
  }

  const easeSign = chestEase >= 0 ? `+${chestEase.toFixed(1)}` : chestEase.toFixed(1);

  return (
    <div
      ref={stageRef}
      className="garment-measure-drawing lv-measure-stage"
      role="img"
      aria-label={active ? t(`v2.pom.${active}`) : t("v2.pom.diagram")}
      data-measure-mode={displayMode}
      data-category={category}
    >
      <canvas
        ref={canvasRef}
        className="lv-canvas"
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={resetCamera}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
      />

      {/* Top-Left Lite Viewer Mode & Angle Rail */}
      <div className="lv-hud-top lv-measure-hud" onPointerDown={(e) => e.stopPropagation()}>
        <div className="lv-pill-group" role="group" aria-label={t("v2.pom.viewMode")}>
          <button type="button" aria-pressed={displayMode === "textured"} onClick={() => setDisplayMode("textured")}>
            {designerMinimal ? t("road.tryon.modeFabric") : t("v2.preview.view.fabric")}
          </button>
          <button type="button" aria-pressed={displayMode === "fitmap"} onClick={() => setDisplayMode("fitmap")}>
            {designerMinimal ? t("road.tryon.modeFit") : t("v2.pom.view.fitmap")}
          </button>
          {!designerMinimal ? (
            <button type="button" aria-pressed={displayMode === "avatar"} onClick={() => setDisplayMode("avatar")}>
              {t("v2.pom.avatar")}
            </button>
          ) : null}
        </div>
        <div className="lv-pill-group lv-pill-compact" role="group" aria-label={t("v2.pom.angleLabel")}>
          {(["front", "side", "back"] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={camPreset === preset}
              onClick={() => selectCamera(preset)}
            >
              {t(`v2.pom.angle.${preset}`)}
            </button>
          ))}
          {!designerMinimal ? (
            <>
              <button
                type="button"
                onClick={() => zoomCamera(1.14)}
                title={t("v2.preview.zoomOut")}
                aria-label={t("v2.preview.zoomOut")}
              >
                <Minus className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => zoomCamera(0.88)}
                title={t("v2.preview.zoomIn")}
                aria-label={t("v2.preview.zoomIn")}
              >
                <Plus className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={resetCamera}
                title={t("v2.preview.resetCamera")}
                aria-label={t("v2.preview.resetCamera")}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Live Fit Ease Legend when Fit Map is Active */}
      {displayMode === "fitmap" && !designerMinimal ? (
        <div className="lv-fit-legend" aria-live="polite">
          <span>{t("v2.pom.easeLegend", { ease: easeSign })}</span>
          <span className="lv-fit-ramp" aria-hidden="true" />
        </div>
      ) : null}

      {/* Projected 3D POM Measurement Callout Badge */}
      {active && !designerMinimal ? (
        <div
          data-pom-line={active}
          className="lv-pom-callout"
          style={
            callout
              ? { left: `${callout.x}px`, top: `${callout.y}px` }
              : { left: "50%", top: "42%" }
          }
        >
          <span className="lv-pom-dot" aria-hidden="true" />
          <span>{t(`v2.pom.${active}`)}</span>
          {activeValue !== null ? <strong>{activeValue} cm</strong> : null}
        </div>
      ) : null}
    </div>
  );
}
