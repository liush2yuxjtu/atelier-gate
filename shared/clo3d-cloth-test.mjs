/**
 * Deterministic CLO 3D official cloth-testing rules shared by UI, handoff, and unit tests.
 * Grounded in CLO 3D Fabric Kit Manual §6 E (1 mm force tensile step branching)
 * and CLO 3D Fabric Digitization Service L4 50x50 cm drape fold validation.
 */

export const TENSILE_THRESHOLD_KGF = 0.01;
export const TENSILE_MIN_DELTA_KGF = 0.02;
export const TENSILE_MIN_PAIRS = 3;
export const TENSILE_MAX_PAIRS = 5;
export const DRAPE_MAX_CORNER_DIFF_CM = 1.0;
export const MIA_BODY_BUST_CM = 93.35;
export const MIA_BODY_WAIST_CM = 73.66;
export const MIA_BODY_HIP_CM = 100.33;

/**
 * Evaluate CLO 3D Fabric Kit §6 E tensile testing step branch from 1 mm force reading (kgf).
 * - Blank / non-finite / negative -> "review" (fail-closed)
 * - < 0.01 kgf -> "step_10mm" (pre-stretch to 0.01 kgf, sample every 10 mm, delta >= 0.02 kgf, pick 3-5 pairs)
 * - > 0.01 kgf -> "step_1mm" (sample every 1 mm from 1 mm onward, pick 3-5 pairs)
 * - === 0.01 kgf -> "review" (exact boundary unspecified in manual; requires manual review)
 */
export function evaluateTensileBranch(rawForce) {
  if (rawForce === null || rawForce === undefined || String(rawForce).trim() === "") {
    return { status: "review", branch: null, reason: "blank", forceKgf: null };
  }
  const force = Number(rawForce);
  if (!Number.isFinite(force) || force < 0) {
    return { status: "review", branch: null, reason: "invalid", forceKgf: null };
  }
  const rounded = Math.round(force * 10000) / 10000;
  if (Math.abs(rounded - TENSILE_THRESHOLD_KGF) < 1e-9) {
    return { status: "review", branch: "boundary_0_01", reason: "boundary", forceKgf: TENSILE_THRESHOLD_KGF };
  }
  if (rounded < TENSILE_THRESHOLD_KGF) {
    return {
      status: "ok",
      branch: "step_10mm",
      reason: "high_stretch_10mm",
      forceKgf: rounded,
      minDeltaKgf: TENSILE_MIN_DELTA_KGF,
      pairRange: [TENSILE_MIN_PAIRS, TENSILE_MAX_PAIRS],
    };
  }
  return {
    status: "ok",
    branch: "step_1mm",
    reason: "low_stretch_1mm",
    forceKgf: rounded,
    minDeltaKgf: null,
    pairRange: [TENSILE_MIN_PAIRS, TENSILE_MAX_PAIRS],
  };
}

/**
 * Evaluate CLO 3D L4 50x50 cm drape validation against physical swatch.
 * - Any blank / non-finite / negative field -> "review"
 * - Corner height diff <= 1.00 cm AND (realFolds < 8 ? digital === real : |digital - real| <= 1) -> "pass"
 * - Otherwise -> "fail"
 */
export function evaluateDrapeValidation({ cornerDiffCm, realFolds, digitalFolds } = {}) {
  const fields = [cornerDiffCm, realFolds, digitalFolds];
  if (fields.some((v) => v === null || v === undefined || String(v).trim() === "")) {
    return { status: "review", passed: false, reason: "blank" };
  }
  const diff = Number(cornerDiffCm);
  const real = Number(realFolds);
  const digital = Number(digitalFolds);
  if (!Number.isFinite(diff) || !Number.isFinite(real) || !Number.isFinite(digital) || diff < 0 || real < 0 || digital < 0) {
    return { status: "review", passed: false, reason: "invalid" };
  }
  const heightOk = diff <= DRAPE_MAX_CORNER_DIFF_CM + 1e-9;
  const foldTolerance = real < 8 ? 0 : 1;
  const foldsOk = Math.abs(digital - real) <= foldTolerance;
  const passed = heightOk && foldsOk;
  return {
    status: passed ? "pass" : "fail",
    passed,
    heightOk,
    foldsOk,
    foldTolerance,
  };
}

/**
 * Compare 4 live digital cloth corner heights (cm) against a real swatch reference height (cm)
 * and top-down fold count using CLO 3D L4 50x50 cm validation redlines.
 * @param {{ digitalCornersCm?: number[]; realCornerCm?: number | string | null; realFolds?: number | string | null; digitalFolds?: number | string | null }} [input]
 */
export function evaluateL4CornerHeights({
  digitalCornersCm,
  realCornerCm,
  realFolds,
  digitalFolds,
} = {}) {
  const corners = Array.isArray(digitalCornersCm)
    ? digitalCornersCm.map((v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : null))
    : [];
  const validCorners = corners.filter((v) => v !== null);
  const spreadCm =
    validCorners.length === 4
      ? Math.round((Math.max(...validCorners) - Math.min(...validCorners)) * 100) / 100
      : null;

  const hasRealHeight =
    realCornerCm !== null &&
    realCornerCm !== undefined &&
    String(realCornerCm).trim() !== "" &&
    Number.isFinite(Number(realCornerCm)) &&
    Number(realCornerCm) >= 0;

  if (validCorners.length !== 4 || !hasRealHeight) {
    return {
      status: "review",
      passed: false,
      reason: "blank",
      cornerDiffsCm: [],
      maxCornerDiffCm: null,
      spreadCm,
      heightOk: null,
      foldsOk: null,
      foldTolerance: Number.isFinite(Number(realFolds)) && Number(realFolds) >= 8 ? 1 : 0,
    };
  }

  const refH = Number(realCornerCm);
  const cornerDiffsCm = validCorners.map((h) => Math.round(Math.abs(h - refH) * 100) / 100);
  const maxCornerDiffCm = Math.round(Math.max(...cornerDiffsCm) * 100) / 100;
  const drape = evaluateDrapeValidation({
    cornerDiffCm: maxCornerDiffCm,
    realFolds,
    digitalFolds,
  });

  return {
    ...drape,
    cornerDiffsCm,
    maxCornerDiffCm,
    spreadCm,
  };
}

/**
 * Lock a deterministic same-type sloper ("tshirt" knit sloper vs "shirt" woven sloper)
 * so switching fabrics in B3 always tests against the same garment sloper type.
 * @param {string | null | undefined} category
 * @param {string | null | undefined} [fallbackFabricClass]
 * @param {string | null | undefined} [prototypeRoute]
 * @returns {"tshirt" | "shirt"}
 */
export function resolveSameSloperType(category, fallbackFabricClass, prototypeRoute) {
  if (category === "tshirt") return "tshirt";
  if (category === "shirt") return "shirt";
  if (
    fallbackFabricClass === "jersey" ||
    fallbackFabricClass === "rib_knit" ||
    fallbackFabricClass === "heavy_knit" ||
    fallbackFabricClass === "french_terry" ||
    fallbackFabricClass === "lace_mesh"
  ) {
    return "tshirt";
  }
  if (prototypeRoute === "knit_negative_ease") return "tshirt";
  return "shirt";
}

/**
 * Evaluate CLO 3D Garment Fit Maps (Strain %, Stress kPa, Tight %, Can't Wear %)
 * for the selected fabric tested on a fixed same-type Mia sloper.
 * @param {{ sloperType?: "tshirt" | "shirt"; fabric?: any; chestCm?: number | null; waistCm?: number | null; hipCm?: number | null }} [input]
 * @returns {{ sloperType: "tshirt" | "shirt"; chestEaseCm: number; waistEaseCm: number; hipEaseCm: number; weftStretchPct: number; strainPct: number; stressKpa: number; tightPct: number; cantWearPct: number; status: "pass" | "tight" | "cant_wear"; heatmapEaseNorm: number }}
 */
export function evaluateSameSloperTryOn({
  sloperType = "tshirt",
  fabric = null,
  chestCm = null,
  waistCm = null,
  hipCm = null,
} = {}) {
  const isTee = sloperType === "tshirt";
  const targetChest = Number.isFinite(Number(chestCm)) ? Number(chestCm) : isTee ? 92.5 : 100.0;
  const targetWaist = Number.isFinite(Number(waistCm)) ? Number(waistCm) : isTee ? 74.5 : 86.0;
  const targetHip = Number.isFinite(Number(hipCm)) ? Number(hipCm) : isTee ? 98.5 : 103.0;

  const chestEaseCm = Math.round((targetChest - MIA_BODY_BUST_CM) * 10) / 10;
  const waistEaseCm = Math.round((targetWaist - MIA_BODY_WAIST_CM) * 10) / 10;
  const hipEaseCm = Math.round((targetHip - MIA_BODY_HIP_CM) * 10) / 10;

  const tier = fabric?.elasticityTier ?? (isTee ? "high" : "slight");
  const fallbackStretch =
    tier === "high" ? 28 : tier === "medium" ? 14 : tier === "slight" ? 6 : 2;
  const weftStretchPct =
    fabric?.physics?.weftStretchPct !== null &&
    fabric?.physics?.weftStretchPct !== undefined &&
    Number.isFinite(Number(fabric.physics.weftStretchPct))
      ? Number(fabric.physics.weftStretchPct)
      : fallbackStretch;
  const gsm = Number.isFinite(Number(fabric?.physics?.gsm ?? fabric?.company?.gsm))
    ? Number(fabric?.physics?.gsm ?? fabric?.company?.gsm)
    : 185;
  const isRigidHeavy =
    gsm >= 300 ||
    fabric?.company?.physicsPresetId === "07_denim_heavy" ||
    fabric?.company?.physicsPresetId === "08_wool_tweed_coat" ||
    fabric?.company?.drapeHint === "firm";
  const isKnitFabric =
    fabric?.prototypeRoute === "knit_negative_ease" || tier === "high" || weftStretchPct >= 15;

  // Required circumferential stretch when garment ease is tighter than recommended sloper ease
  const recommendedEase = isKnitFabric ? 0.5 : isRigidHeavy ? 9.5 : 6.0;
  const easeDeficitCm = Math.max(0, recommendedEase - chestEaseCm);

  // High-stretch knit elongates easily (higher Strain %, low Stress kPa);
  // low-stretch woven resists elongation (low Strain %, high Stress kPa).
  const stretchAbsorption = isKnitFabric ? 0.78 : tier === "medium" ? 0.52 : 0.22;
  const rawElongationPct = Math.min(
    Math.max(1.2, weftStretchPct * 0.92),
    Math.max(0.4, (easeDeficitCm / MIA_BODY_BUST_CM) * 100 * (isKnitFabric ? 1.85 : 0.48) + (isKnitFabric ? 4.2 : 0.8)),
  );
  const strainPct = Math.round((100 + rawElongationPct) * 10) / 10;

  // Stress (kPa) climbs steeply when low-stretch/stiff fabric faces ease deficit
  const modulusKpaPerCm = isKnitFabric
    ? 1.9
    : tier === "medium"
      ? 4.6
      : isRigidHeavy
        ? 11.4
        : 8.2;
  const baseStress = isKnitFabric ? 11.5 : isRigidHeavy ? 22.0 : 15.0;
  const stressKpa = Math.round(
    Math.min(110, baseStress + easeDeficitCm * modulusKpaPerCm * (1.15 - stretchAbsorption * 0.45)) * 10,
  ) / 10;

  const cantWearPct =
    stressKpa >= 62
      ? Math.round(Math.min(34, (stressKpa - 52) * 0.65) * 10) / 10
      : stressKpa >= 48
        ? Math.round(((stressKpa - 46) * 0.25) * 10) / 10
        : 0.2;
  const tightPct = Math.round(
    Math.min(68, Math.max(3.5, (stressKpa - 10) * (isKnitFabric ? 0.55 : 0.82))) * 10,
  ) / 10;

  const status =
    cantWearPct >= 5 || stressKpa >= 55
      ? "cant_wear"
      : tightPct >= 26 || stressKpa >= 36
        ? "tight"
        : "pass";

  // Heatmap scalar 0..1: 0 = red/tight, 0.5 = green/pass, 0.85+ = blue/loose
  const heatmapEaseNorm = Math.max(
    0.01,
    Math.min(0.95, status === "cant_wear" ? 0.02 : status === "tight" ? 0.22 : 0.56 + Math.min(0.3, Math.max(-0.1, chestEaseCm * 0.02))),
  );

  return {
    sloperType: isTee ? "tshirt" : "shirt",
    chestEaseCm,
    waistEaseCm,
    hipEaseCm,
    weftStretchPct,
    strainPct,
    stressKpa,
    tightPct,
    cantWearPct,
    status,
    heatmapEaseNorm,
  };
}

export function defaultForceForFabric(fabric) {
  const tier = fabric?.elasticityTier;
  if (tier === "high" || tier === "medium") return "0.005";
  return "0.025";
}

export function formatClothTestReceiptLine(receipt, locale = "zh-CN") {
  if (!receipt || !Number.isFinite(receipt.weftStretchPct) || !Number.isFinite(receipt.warpStretchPct)) {
    return null;
  }
  const isEn = typeof locale === "string" && locale.toLowerCase().startsWith("en");
  const stepLabel =
    receipt.tensileBranch === "step_10mm"
      ? isEn
        ? "10 mm step (high-stretch branch)"
        : "10 mm 步长（高弹分流）"
      : isEn
        ? "1 mm step (low-stretch branch)"
        : "1 mm 步长（低弹分流）";
  const forceStr =
    Number.isFinite(receipt.forceAt1mmKgf)
      ? `${receipt.forceAt1mmKgf} kgf`
      : isEn
        ? "unrecorded"
        : "未记";
  const checks = [];
  if (Array.isArray(receipt.inspectedRigs) && receipt.inspectedRigs.length > 0) {
    checks.push(isEn ? `rigs: ${receipt.inspectedRigs.join("/")}` : `形态 ${receipt.inspectedRigs.join("/")}`);
  }
  if (Array.isArray(receipt.inspectedViews) && receipt.inspectedViews.includes("strain")) {
    checks.push(isEn ? "Strain Map" : "应变图");
  }
  if (Array.isArray(receipt.inspectedGrains) && receipt.inspectedGrains.includes("45°")) {
    checks.push(isEn ? "45° bias" : "45° 斜裁");
  }
  if (receipt.l4Drape && Number.isFinite(receipt.l4Drape.maxCornerDiffCm)) {
    const verdict =
      receipt.l4Drape.status === "pass"
        ? isEn ? "PASS" : "通过"
        : receipt.l4Drape.status === "fail"
          ? isEn ? "FAIL" : "未通过"
          : isEn ? "REVIEW" : "待复核";
    checks.push(
      isEn
        ? `L4 Δ${receipt.l4Drape.maxCornerDiffCm.toFixed(2)} cm / ${receipt.l4Drape.digitalFolds} vs ${receipt.l4Drape.realFolds} folds (${verdict})`
        : `L4 四角差 ${receipt.l4Drape.maxCornerDiffCm.toFixed(2)} cm · 褶数 ${receipt.l4Drape.digitalFolds}/${receipt.l4Drape.realFolds}（${verdict}）`,
    );
  }
  if (receipt.sloperTryOn && Number.isFinite(receipt.sloperTryOn.stressKpa)) {
    const sloperLabel =
      receipt.sloperTryOn.sloperType === "tshirt"
        ? isEn ? "knit tee sloper" : "针织T恤同型基型"
        : isEn ? "woven shirt sloper" : "梭织衬衫同型基型";
    checks.push(
      isEn
        ? `Try-on (${sloperLabel}): Strain ${receipt.sloperTryOn.strainPct}% / Stress ${receipt.sloperTryOn.stressKpa} kPa`
        : `试穿（${sloperLabel}）拉伸 ${receipt.sloperTryOn.strainPct}% · 压强 ${receipt.sloperTryOn.stressKpa} kPa`,
    );
  }
  const checkText = checks.length > 0 ? ` · ${checks.join(" · ")}` : "";
  if (isEn) {
    return `1 mm force ${forceStr} → ${stepLabel} · Measured weft ${receipt.weftStretchPct}% / warp ${receipt.warpStretchPct}%${checkText}`;
  }
  return `1 mm 测力 ${forceStr} → ${stepLabel} · 实测横弹 ${receipt.weftStretchPct}% / 直弹 ${receipt.warpStretchPct}%${checkText}`;
}
