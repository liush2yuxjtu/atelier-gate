import {
  flareExpansionForRatio,
  VOLUME_RATIO_MAX,
  VOLUME_RATIO_MIN,
} from "../../shared/garment-spec.mjs";

export const VOLUME_SVG_VIEW_W = 280;
export const VOLUME_SVG_VIEW_H = 156;
export const VOLUME_SVG_CX = VOLUME_SVG_VIEW_W / 2;
export const VOLUME_SVG_WAIST_TOP_Y = 20;
export const VOLUME_SVG_WAIST_BOT_Y = 32;
export const VOLUME_SVG_WAIST_HALF_W = 36;
export const VOLUME_SVG_HEM_BASE_Y = 126;
export const VOLUME_SVG_DIM_Y = 145;
const HEM_SAMPLES = 56;

export interface VolumeFoldPath {
  id: string;
  troughPath: string;
  creasePath: string;
  intensity: number;
}

export interface VolumeGatherTick {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface VolumeGeometry {
  ratio: number;
  normalized: number;
  hemHalfW: number;
  flareExpansionCm: number;
  waistbandPath: string;
  waistStitchPath: string;
  bodyOutlinePath: string;
  frontHemPath: string;
  hemStitchPath: string;
  backHemShadowPath: string;
  folds: VolumeFoldPath[];
  gatherTicks: VolumeGatherTick[];
  gatherOpacity: number;
  dartOpacity: number;
  leftDartPath: string;
  rightDartPath: string;
  leftHemX: number;
  rightHemX: number;
  centerHemY: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function fmt(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

function sampleSideX(
  sideSign: -1 | 1,
  s: number,
  hemHalfW: number,
  cp1XOffset: number,
  cp2XOffset: number,
): number {
  const p0 = VOLUME_SVG_CX + sideSign * VOLUME_SVG_WAIST_HALF_W;
  const p1 = VOLUME_SVG_CX + sideSign * cp1XOffset;
  const p2 = VOLUME_SVG_CX + sideSign * cp2XOffset;
  const p3 = VOLUME_SVG_CX + sideSign * hemHalfW;
  const inv = 1 - s;
  return (
    inv * inv * inv * p0 +
    3 * inv * inv * s * p1 +
    3 * inv * s * s * p2 +
    s * s * s * p3
  );
}

/**
 * Pure continuous parametric garment technical-flat geometry generator.
 * Evaluates smoothly for any fullness ratio in [1.00, 3.00] without discrete popping.
 */
export function computeVolumeGeometry(rawRatio: number): VolumeGeometry {
  const safeRatio = Number.isFinite(rawRatio)
    ? Math.max(VOLUME_RATIO_MIN, Math.min(VOLUME_RATIO_MAX, rawRatio))
    : VOLUME_RATIO_MIN;
  const t = clamp01((safeRatio - VOLUME_RATIO_MIN) / (VOLUME_RATIO_MAX - VOLUME_RATIO_MIN));
  const flareExpansionCm = flareExpansionForRatio(safeRatio);

  // Monotonic perceptual hem expansion: 34 (fitted pencil) -> 116 (3.00x dramatic full sweep)
  const hemHalfW = 34 + 82 * Math.pow(t, 0.78);

  // Smooth side-seam curvature: subtle hip contour near 1.0x, sculptural balloon billow near 1.75x, fluid sweep above 2.1x
  const hipCurve = Math.max(0, 1 - t * 2.6) * 5.2;
  const balloonPhase = clamp01((safeRatio - 1.25) / 1.15);
  const balloonBell = Math.sin(balloonPhase * Math.PI) * 12.5;
  const deltaW = hemHalfW - VOLUME_SVG_WAIST_HALF_W;

  const cp1Offset = VOLUME_SVG_WAIST_HALF_W + deltaW * (0.28 - 0.1 * t) + hipCurve + balloonBell * 0.55;
  const cp2Offset = VOLUME_SVG_WAIST_HALF_W + deltaW * (0.82 - 0.06 * t) + balloonBell * 0.9;
  const cp1Y = VOLUME_SVG_WAIST_BOT_Y + 28;
  const cp2Y = VOLUME_SVG_HEM_BASE_Y - 28;

  // Symmetric continuous cosine wave for scalloped hem & interior back-hem depth
  const halfCycles = 1.0 + t * 3.6;
  const archDrop = 1.4 + t * 4.4;
  const waveAmp = t <= 0.015 ? 0 : Math.pow(t, 0.84) * 6.4;

  const evalHemFront = (u: number) => {
    const x = VOLUME_SVG_CX - hemHalfW + u * hemHalfW * 2;
    const edgeEnv = Math.pow(Math.sin(u * Math.PI), 0.58);
    const arch = archDrop * Math.sin(u * Math.PI);
    const wave = waveAmp * edgeEnv * Math.cos((u - 0.5) * 2 * Math.PI * halfCycles);
    return { x, y: VOLUME_SVG_HEM_BASE_Y + arch + wave, edgeEnv };
  };

  const evalHemBack = (u: number) => {
    const x = VOLUME_SVG_CX - hemHalfW + u * hemHalfW * 2;
    const edgeEnv = Math.pow(Math.sin(u * Math.PI), 0.58);
    const arch = archDrop * Math.sin(u * Math.PI);
    const depth = 1.4 + t * 5.2;
    const backWave =
      -waveAmp * 0.72 * edgeEnv * Math.cos((u - 0.5) * 2 * Math.PI * halfCycles);
    return { x, y: VOLUME_SVG_HEM_BASE_Y + arch + depth * edgeEnv + backWave };
  };

  const frontPoints: Array<{ x: number; y: number }> = [];
  const backPoints: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= HEM_SAMPLES; i += 1) {
    const u = i / HEM_SAMPLES;
    const f = evalHemFront(u);
    const b = evalHemBack(u);
    frontPoints.push({ x: f.x, y: f.y });
    backPoints.push({ x: b.x, y: Math.max(f.y, b.y) });
  }

  const rightWaistX = VOLUME_SVG_CX + VOLUME_SVG_WAIST_HALF_W;
  const leftWaistX = VOLUME_SVG_CX - VOLUME_SVG_WAIST_HALF_W;
  const rightHemX = VOLUME_SVG_CX + hemHalfW;
  const leftHemX = VOLUME_SVG_CX - hemHalfW;

  const hemRightToLeft = frontPoints
    .slice()
    .reverse()
    .slice(1)
    .map((pt) => `L ${fmt(pt.x)} ${fmt(pt.y)}`)
    .join(" ");

  const bodyOutlinePath = [
    `M ${fmt(leftWaistX)} ${fmt(VOLUME_SVG_WAIST_BOT_Y)}`,
    `L ${fmt(rightWaistX)} ${fmt(VOLUME_SVG_WAIST_BOT_Y)}`,
    `C ${fmt(VOLUME_SVG_CX + cp1Offset)} ${fmt(cp1Y)}, ${fmt(VOLUME_SVG_CX + cp2Offset)} ${fmt(cp2Y)}, ${fmt(rightHemX)} ${fmt(VOLUME_SVG_HEM_BASE_Y)}`,
    hemRightToLeft,
    `C ${fmt(VOLUME_SVG_CX - cp2Offset)} ${fmt(cp2Y)}, ${fmt(VOLUME_SVG_CX - cp1Offset)} ${fmt(cp1Y)}, ${fmt(leftWaistX)} ${fmt(VOLUME_SVG_WAIST_BOT_Y)}`,
    "Z",
  ].join(" ");

  const frontHemPath = frontPoints
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${fmt(pt.x)} ${fmt(pt.y)}`)
    .join(" ");

  const hemStitchPath = frontPoints
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${fmt(pt.x)} ${fmt(pt.y - 4.4)}`)
    .join(" ");

  const backHemShadowPath =
    t <= 0.02
      ? ""
      : [
          ...frontPoints.map((pt, idx) => `${idx === 0 ? "M" : "L"} ${fmt(pt.x)} ${fmt(pt.y)}`),
          ...backPoints
            .slice()
            .reverse()
            .map((pt) => `L ${fmt(pt.x)} ${fmt(pt.y)}`),
          "Z",
        ].join(" ");

  const waistbandPath = [
    `M ${fmt(leftWaistX + 0.8)} ${fmt(VOLUME_SVG_WAIST_TOP_Y)}`,
    `Q ${fmt(VOLUME_SVG_CX)} ${fmt(VOLUME_SVG_WAIST_TOP_Y + 2.1)} ${fmt(rightWaistX - 0.8)} ${fmt(VOLUME_SVG_WAIST_TOP_Y)}`,
    `L ${fmt(rightWaistX)} ${fmt(VOLUME_SVG_WAIST_BOT_Y)}`,
    `Q ${fmt(VOLUME_SVG_CX)} ${fmt(VOLUME_SVG_WAIST_BOT_Y + 1.4)} ${fmt(leftWaistX)} ${fmt(VOLUME_SVG_WAIST_BOT_Y)}`,
    "Z",
  ].join(" ");

  const waistStitchPath = `M ${fmt(leftWaistX + 1.5)} ${fmt(VOLUME_SVG_WAIST_BOT_Y - 2.6)} Q ${fmt(VOLUME_SVG_CX)} ${fmt(VOLUME_SVG_WAIST_BOT_Y - 1.2)} ${fmt(rightWaistX - 1.5)} ${fmt(VOLUME_SVG_WAIST_BOT_Y - 2.6)}`;

  const dartOpacity = clamp01(1 - (safeRatio - 1.0) / 0.24);
  const leftDartPath = `M ${fmt(VOLUME_SVG_CX - 16.5)} ${fmt(VOLUME_SVG_WAIST_BOT_Y + 0.5)} L ${fmt(VOLUME_SVG_CX - 14.5)} ${fmt(VOLUME_SVG_WAIST_BOT_Y + 23)} L ${fmt(VOLUME_SVG_CX - 12.2)} ${fmt(VOLUME_SVG_WAIST_BOT_Y + 0.5)}`;
  const rightDartPath = `M ${fmt(VOLUME_SVG_CX + 12.2)} ${fmt(VOLUME_SVG_WAIST_BOT_Y + 0.5)} L ${fmt(VOLUME_SVG_CX + 14.5)} ${fmt(VOLUME_SVG_WAIST_BOT_Y + 23)} L ${fmt(VOLUME_SVG_CX + 16.5)} ${fmt(VOLUME_SVG_WAIST_BOT_Y + 0.5)}`;

  const gatherOpacity = clamp01((safeRatio - 1.06) / 0.26);
  const tickCount = Math.round(5 + t * 19);
  const gatherTicks: VolumeGatherTick[] = [];
  if (gatherOpacity > 0.01) {
    for (let i = 0; i < tickCount; i += 1) {
      const u = tickCount === 1 ? 0.5 : i / (tickCount - 1);
      const frac = (u - 0.5) * 2;
      const x1 = VOLUME_SVG_CX + frac * (VOLUME_SVG_WAIST_HALF_W - 2.5);
      const y1 = VOLUME_SVG_WAIST_BOT_Y + 0.6 + (1 - frac * frac) * 0.6;
      const len = i % 2 === 0 ? 4.4 : 2.9;
      const fanDx = frac * (1.2 + t * 2.2);
      gatherTicks.push({
        x1,
        y1,
        x2: x1 + fanDx,
        y2: y1 + len,
      });
    }
  }

  const folds: VolumeFoldPath[] = [];
  if (t > 0.025) {
    const valleyOffsets: number[] = [];
    const maxK = Math.ceil(halfCycles + 1);
    for (let k = 0; k < maxK; k += 1) {
      const offset = (k + 0.5) / (2 * halfCycles);
      if (offset < 0.44) {
        valleyOffsets.push(-offset, offset);
      }
    }
    valleyOffsets.sort((a, b) => a - b);

    for (let idx = 0; idx < valleyOffsets.length; idx += 1) {
      const du = valleyOffsets[idx];
      const u = 0.5 + du;
      const frac = du * 2;
      const absFrac = Math.abs(frac);
      const sign: -1 | 1 = frac < 0 ? -1 : 1;
      const hemPt = evalHemFront(u);
      const edgeFade = clamp01(Math.sin(u * Math.PI) * 1.15);
      const intensity = clamp01(t * 1.15) * edgeFade;
      if (intensity < 0.04) continue;

      const xTop = VOLUME_SVG_CX + frac * (VOLUME_SVG_WAIST_HALF_W * 0.9);
      const yTopFold = VOLUME_SVG_WAIST_BOT_Y + 1.2 + (1 - absFrac * absFrac) * 0.7;
      const xBot = hemPt.x;
      const yBot = hemPt.y - 0.6;

      const sideMid1 = sampleSideX(sign, 0.34, hemHalfW, cp1Offset, cp2Offset) - VOLUME_SVG_CX;
      const sideMid2 = sampleSideX(sign, 0.72, hemHalfW, cp1Offset, cp2Offset) - VOLUME_SVG_CX;
      const cx1 = VOLUME_SVG_CX + absFrac * sideMid1 * 0.98;
      const cy1 = yTopFold + (yBot - yTopFold) * 0.34;
      const cx2 = VOLUME_SVG_CX + absFrac * sideMid2 * 0.99;
      const cy2 = yTopFold + (yBot - yTopFold) * 0.72;

      const halfTopW = 0.65 + t * 0.65;
      const halfBotW = (3.4 + t * 5.2) * (0.65 + 0.35 * edgeFade);
      const halfMidW = halfBotW * 0.52;

      const troughPath = [
        `M ${fmt(xTop - halfTopW)} ${fmt(yTopFold)}`,
        `C ${fmt(cx1 - halfMidW * 0.55)} ${fmt(cy1)}, ${fmt(cx2 - halfMidW)} ${fmt(cy2)}, ${fmt(xBot - halfBotW)} ${fmt(yBot)}`,
        `L ${fmt(xBot + halfBotW)} ${fmt(yBot)}`,
        `C ${fmt(cx2 + halfMidW)} ${fmt(cy2)}, ${fmt(cx1 + halfMidW * 0.55)} ${fmt(cy1)}, ${fmt(xTop + halfTopW)} ${fmt(yTopFold)}`,
        "Z",
      ].join(" ");

      const creaseStartY = yTopFold + 5.5 - t * 2.5;
      const creasePath = [
        `M ${fmt(xTop)} ${fmt(creaseStartY)}`,
        `C ${fmt(cx1)} ${fmt(cy1)}, ${fmt(cx2)} ${fmt(cy2)}, ${fmt(xBot)} ${fmt(yBot - 1.2)}`,
      ].join(" ");

      folds.push({
        id: `fold-${idx}`,
        troughPath,
        creasePath,
        intensity,
      });
    }
  }

  const centerHemY = evalHemFront(0.5).y;

  return {
    ratio: Number(safeRatio.toFixed(2)),
    normalized: t,
    hemHalfW,
    flareExpansionCm,
    waistbandPath,
    waistStitchPath,
    bodyOutlinePath,
    frontHemPath,
    hemStitchPath,
    backHemShadowPath,
    folds,
    gatherTicks,
    gatherOpacity,
    dartOpacity,
    leftDartPath,
    rightDartPath,
    leftHemX,
    rightHemX,
    centerHemY,
  };
}
