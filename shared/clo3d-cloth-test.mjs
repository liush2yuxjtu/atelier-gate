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
  const checkText = checks.length > 0 ? ` · ${checks.join(" · ")}` : "";
  if (isEn) {
    return `1 mm force ${forceStr} → ${stepLabel} · Measured weft ${receipt.weftStretchPct}% / warp ${receipt.warpStretchPct}%${checkText}`;
  }
  return `1 mm 测力 ${forceStr} → ${stepLabel} · 实测横弹 ${receipt.weftStretchPct}% / 直弹 ${receipt.warpStretchPct}%${checkText}`;
}
