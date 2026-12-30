import shirtRules from "../src/lib/data/shirt-ease-rules-v1.json" with { type: "json" };
import shirtSizes from "../src/lib/data/shirt-size-reference.json" with { type: "json" };

export const TOPOLOGY_OPTIONS = /** @type {const} */ ({
  collar: ["separate_collar", "integrated_collar", "bound_collar"],
  sleeve: ["set_in", "raglan", "kimono", "sleeveless_cutout"],
  dart: ["no_dart", "bust_waist_dart", "underbust_seam", "princess_seam"],
  splicing: ["single_fabric", "spliced_panels"],
  edgeFinish: ["single_fold", "binding", "facing_rib"],
});

export const VOLUME_TIERS = {
  fitted: { flareExpansionCm: 0, fullnessRatio: 1 },
  soft_a: { flareExpansionCm: 10, fullnessRatio: 1.3 },
  balloon: { flareExpansionCm: 18, fullnessRatio: 1.8 },
  full_flare: { flareExpansionCm: 32, fullnessRatio: 2.2 },
};

export const VOLUME_RATIO_MIN = 1.0;
export const VOLUME_RATIO_MAX = 3.0;
export const VOLUME_RATIO_STEP = 0.05;

export const VOLUME_TIER_ANCHORS = Object.freeze({
  fitted: 1.0,
  soft_a: 1.3,
  balloon: 1.8,
  full_flare: 2.2,
});

export function clampVolumeRatio(ratio) {
  const safe = Number.isFinite(ratio) ? ratio : VOLUME_RATIO_MIN;
  const clamped = Math.min(VOLUME_RATIO_MAX, Math.max(VOLUME_RATIO_MIN, safe));
  return Number((Math.round(clamped / VOLUME_RATIO_STEP) * VOLUME_RATIO_STEP).toFixed(2));
}

export function flareExpansionForRatio(ratio) {
  const r = Number.isFinite(ratio) ? Math.max(VOLUME_RATIO_MIN, Math.min(4.0, ratio)) : VOLUME_RATIO_MIN;
  let cm;
  if (r <= 1.3) {
    cm = ((r - 1.0) / 0.3) * 10;
  } else if (r <= 1.8) {
    cm = 10 + ((r - 1.3) / 0.5) * 8;
  } else if (r <= 2.2) {
    cm = 18 + ((r - 1.8) / 0.4) * 14;
  } else {
    cm = 32 + ((r - 2.2) / 0.8) * 24;
  }
  return Math.round(Math.max(0, Math.min(80, cm)) * 10) / 10;
}

export function predictLocalVolumeHint(garment) {
  if (!garment || typeof garment !== "object") return null;
  const hasVisual = Boolean(garment.frontImage || garment.backImage);
  if (!hasVisual) {
    return {
      status: "abstain",
      top: [],
      distribution: [],
      maxProbability: 0.25,
      reasonCode: "low_confidence",
    };
  }

  let targetRatio = null;
  let strength = 0;

  if (garment.sleeveCut === "bell_flare") {
    targetRatio = 2.45;
    strength = 2.4;
  } else if (garment.sleeveCut === "bishop_puff") {
    targetRatio = 1.95;
    strength = 2.2;
  } else if (garment.sleeveCut === "dolman") {
    targetRatio = 1.75;
    strength = 1.9;
  }

  if (garment.ruchingStyle && garment.ruchingStyle !== "smooth") {
    const density = Number.isFinite(garment.ruchingDensity) ? garment.ruchingDensity : 55;
    const normalized = Math.max(0, Math.min(1, (density - 10) / 85));
    const ruchingRatio =
      garment.ruchingStyle === "accordion_pleat" || garment.ruchingStyle === "box_pleat"
        ? 1.75 + normalized * 0.95
        : 1.35 + normalized * 0.75;
    targetRatio = targetRatio === null ? ruchingRatio : targetRatio * 0.45 + ruchingRatio * 0.55;
    strength = Math.max(strength, 2.25);
  }

  if (garment.silhouette === "bodycon") {
    const base = 1.02;
    targetRatio = targetRatio === null ? base : targetRatio * 0.55 + base * 0.45;
    strength = Math.max(strength, 2.6);
  } else if (garment.silhouette === "skimming") {
    const base = Number.isFinite(garment.easeLevel) && garment.easeLevel >= 45 ? 1.45 : 1.3;
    targetRatio = targetRatio === null ? base : targetRatio * 0.55 + base * 0.45;
    strength = Math.max(strength, 2.1);
  } else if (garment.silhouette === "draped") {
    const base = garment.garmentLength === "maxi" || garment.garmentLength === "midi" ? 1.95 : 1.7;
    targetRatio = targetRatio === null ? base : targetRatio * 0.6 + base * 0.4;
    strength = Math.max(strength, 2.2);
  } else if (garment.silhouette === "architectural") {
    const base = garment.scopeTarget === "dress_only" ? 2.4 : 2.1;
    targetRatio = targetRatio === null ? base : targetRatio * 0.6 + base * 0.4;
    strength = Math.max(strength, 2.2);
  }

  if (targetRatio === null || strength <= 0) {
    return {
      status: "abstain",
      top: [],
      distribution: [
        { value: "soft_a", probability: 0.34 },
        { value: "fitted", probability: 0.28 },
        { value: "balloon", probability: 0.22 },
        { value: "full_flare", probability: 0.16 },
      ],
      maxProbability: 0.34,
      reasonCode: "low_confidence",
    };
  }

  const anchors = [
    ["fitted", 1.0],
    ["soft_a", 1.32],
    ["balloon", 1.82],
    ["full_flare", 2.45],
  ];
  const raw = anchors.map(([value, center]) => ({
    value,
    weight: Math.exp(-Math.pow((center - targetRatio) * strength, 2)) + 0.03,
  }));
  const sum = raw.reduce((acc, item) => acc + item.weight, 0);
  const distribution = raw
    .map((item) => ({
      value: item.value,
      probability: Number(Math.min(0.88, Math.max(0.03, item.weight / sum)).toFixed(4)),
    }))
    .sort((a, b) => b.probability - a.probability);

  const totalNorm = distribution.reduce((acc, item) => acc + item.probability, 0);
  const normalized = distribution.map((item) => ({
    value: item.value,
    probability: Number((item.probability / totalNorm).toFixed(4)),
  }));
  const p1 = normalized[0].probability;
  const p2 = normalized[1]?.probability ?? 0;

  if (p1 < 0.45) {
    return {
      status: "abstain",
      top: [],
      distribution: normalized,
      maxProbability: p1,
      reasonCode: "low_confidence",
    };
  }

  const isSplit = (p2 >= 0.25 && (p1 < 0.7 || p1 - p2 < 0.2)) || (p1 < 0.6 && p2 >= 0.2);
  return {
    status: isSplit ? "split" : "primary",
    top: isSplit ? [normalized[0], normalized[1]] : [normalized[0]],
    distribution: normalized,
    maxProbability: p1,
  };
}

export const CUFF_ELASTIC_TIERS = {
  loose: { cuffContractionRatio: 1 },
  soft_gather: { cuffContractionRatio: 0.85 },
  tight_balloon: { cuffContractionRatio: 0.71 },
};

export const LOCAL_CHECK_ZONES = /** @type {const} */ ([
  "flare-sleeve",
  "pleated-collar",
  "local-pleat",
  "hem-drape",
  "elastic-cuff",
]);

export const LOCAL_CHECK_STATUSES = /** @type {const} */ ([
  "confirmed",
  "guessed",
  "conflict",
]);

export const LOCAL_CHECK_MODES = /** @type {const} */ ([
  "quick",
  "gpu-5mm",
]);

export const LOCAL_CHECK_SEAM_TOLERANCE_CM = 0.5;

export const LOCAL_CHECK_ZONE_PRESETS = Object.freeze({
  "flare-sleeve": { defaultRatio: 2.2, min: 1.2, max: 3.4, step: 0.1, sweeps: [1.5, 2.0, 2.5, 3.0], requires5mm: false },
  "pleated-collar": { defaultRatio: 2.0, min: 1.2, max: 3.1, step: 0.1, sweeps: [1.4, 1.8, 2.2, 2.8], requires5mm: false },
  "local-pleat": { defaultRatio: 1.8, min: 1.1, max: 2.8, step: 0.1, sweeps: [1.3, 1.7, 2.1, 2.6], requires5mm: false },
  "hem-drape": { defaultRatio: 1.5, min: 1.0, max: 2.6, step: 0.1, sweeps: [1.2, 1.6, 2.0, 2.4], requires5mm: false },
  "elastic-cuff": { defaultRatio: 2.0, min: 1.3, max: 3.0, step: 0.1, sweeps: [1.5, 1.8, 2.2, 2.6], requires5mm: true },
});

export function validateLocalCheck(check) {
  if (!check || typeof check !== "object" || Array.isArray(check)) {
    return { ok: false, reason: "invalid_entry", seamDeltaCm: null };
  }
  if (typeof check.zone !== "string" || !check.zone.trim()) {
    return { ok: false, reason: "missing_zone", seamDeltaCm: null };
  }
  if (!Number.isFinite(check.ratio) || check.ratio < 0.4 || check.ratio > 6.0) {
    return { ok: false, reason: "invalid_ratio", seamDeltaCm: null };
  }
  if (!LOCAL_CHECK_STATUSES.includes(check.status)) {
    return { ok: false, reason: "invalid_status", seamDeltaCm: null };
  }
  if (check.mode !== undefined && !LOCAL_CHECK_MODES.includes(check.mode)) {
    return { ok: false, reason: "invalid_mode", seamDeltaCm: null };
  }
  const hasFinished = check.finishedEdgeCm !== undefined && check.finishedEdgeCm !== null;
  const hasPaired = check.pairedEdgeCm !== undefined && check.pairedEdgeCm !== null;
  if (hasFinished && (!Number.isFinite(check.finishedEdgeCm) || check.finishedEdgeCm <= 0 || check.finishedEdgeCm >= 500)) {
    return { ok: false, reason: "invalid_finished_edge", seamDeltaCm: null };
  }
  if (hasPaired && (!Number.isFinite(check.pairedEdgeCm) || check.pairedEdgeCm <= 0 || check.pairedEdgeCm >= 500)) {
    return { ok: false, reason: "invalid_paired_edge", seamDeltaCm: null };
  }
  let seamDeltaCm = null;
  if (hasFinished && hasPaired) {
    seamDeltaCm = Math.round(Math.abs(check.finishedEdgeCm - check.pairedEdgeCm) * 100) / 100;
    if (seamDeltaCm > LOCAL_CHECK_SEAM_TOLERANCE_CM + 1e-9) {
      return { ok: false, reason: "seam_length_mismatch", seamDeltaCm };
    }
  }
  if (check.zone === "elastic-cuff" && check.status === "confirmed") {
    const precisionOk =
      check.mode === "gpu-5mm" ||
      (Number.isFinite(check.precisionMm) && check.precisionMm > 0 && check.precisionMm <= 5.0);
    if (!precisionOk) {
      return { ok: false, reason: "elastic_requires_5mm", seamDeltaCm };
    }
  }
  if (check.status === "conflict") {
    return { ok: false, reason: "unresolved_conflict", seamDeltaCm };
  }
  return { ok: true, reason: "ok", seamDeltaCm };
}

export function hasValidLocalChecks(localChecks) {
  if (localChecks === undefined) return true;
  if (!Array.isArray(localChecks)) return false;
  return localChecks.every((entry) => validateLocalCheck(entry).ok);
}

export const BOOK_LOCAL_CRAFT_FAMILIES = /** @type {const} */ ([
  "darts_seams_pleats",
  "necklines_collars",
  "sleeves_cuffs",
  "hoods_shoulders",
  "skirts_trousers_hems",
  "closures_edges_linings",
]);

export function validateParametricDial(dial) {
  if (!dial || typeof dial !== "object") return { ok: false, reason: "missing_dial" };
  if (typeof dial.styleId !== "string" || !dial.styleId.trim()) return { ok: false, reason: "missing_style" };
  if (!Number.isFinite(dial.valueCm) || dial.valueCm <= 0 || dial.valueCm >= 600) {
    return { ok: false, reason: "invalid_value" };
  }
  return { ok: true, reason: "ok" };
}

export function validateLocalCraftSelection(item) {
  if (!item || typeof item !== "object") return { ok: false, reason: "missing_item" };
  if (typeof item.id !== "string" || !item.id.trim()) return { ok: false, reason: "missing_id" };
  if (!BOOK_LOCAL_CRAFT_FAMILIES.includes(item.familyId)) return { ok: false, reason: "invalid_family" };
  if (!["tier_a_3d", "tier_b_2d", "tier_c_spec"].includes(item.tier)) return { ok: false, reason: "invalid_tier" };
  return { ok: true, reason: "ok" };
}

export function volumeTierForRatio(ratio) {
  if (!Number.isFinite(ratio) || ratio <= 1.15) return "fitted";
  if (ratio <= 1.55) return "soft_a";
  if (ratio <= 2.05) return "balloon";
  return "full_flare";
}

export const INTERLINING_ZONES = /** @type {const} */ (["collarFuse", "placketFuse", "cuffFuse"]);
export const QUALITY_TIERS = /** @type {const} */ (["basic", "standard", "premium"]);
export const TOPSTITCH_OPTIONS = /** @type {const} */ (["hidden", "single", "double"]);
export const INTERLINING_FIRMNESS = /** @type {const} */ (["soft", "medium", "crisp"]);
export const ELASTICITY_TIERS = /** @type {const} */ (["high", "medium", "slight", "none"]);
export const PROTOTYPE_ROUTES = /** @type {const} */ (["knit_negative_ease", "woven_positive_ease"]);
export const MEASUREMENT_SOURCES = /** @type {const} */ (["designer_estimate", "pattern_master_verified"]);
export const BASE_SIZES = /** @type {const} */ (["XS", "S", "M", "L", "XL", "F", "US 0", "US 4", "US 8", "M / US 10"]);
export const MEASUREMENT_CATEGORIES = /** @type {const} */ (["tshirt", "shirt"]);
export const POM_KEYS = /** @type {const} */ (["chest", "waist", "hip", "shoulder", "armhole", "neckCirc", "cuff", "length"]);
export const LEGACY_POM_KEYS = /** @type {const} */ (["chest", "waist", "length", "shoulder", "sleeveLen", "bicep", "armhole", "neckW"]);

// M-size finished chest bands from the Mei Yi 191-SPU workbook.
// The source leaves gaps between integer bands. Preserve those gaps for decimal measurements.
export const TEE_CHEST_BANDS = /** @type {const} */ ([
  { tier: "tight", min: 70, max: 90, suggestions: [] },
  { tier: "fitted", min: 91, max: 98, suggestions: [[91, 0.5], [94, 1.5], [98, 4.5]] },
  { tier: "relaxed", min: 99, max: 111, suggestions: [[99, 5.5], [105, 11], [111, 17.5]] },
  { tier: "loose", min: 112, max: 200, suggestions: [[112, 18.5], [116, 22.5], [200, 106]] },
]);

export function isTeeReferenceSize(size) {
  return size === "M" || size === "M / US 10";
}

export function getTeeFitTier(size, chest) {
  if (!isTeeReferenceSize(size) || !Number.isFinite(chest)) return undefined;
  return TEE_CHEST_BANDS.find(({ min, max }) => chest >= min && chest <= max)?.tier;
}

export function getShirtChestMinimum(size, fabric) {
  const body = shirtSizes[size === "F" ? "M" : size];
  const elasticity = shirtRules.elasticity[fabric?.elasticityTier] ?? shirtRules.elasticity.none;
  return Math.round((body.chest + elasticity.chestFloorCm) * 100) / 100;
}

export function isPomValue(key, value) {
  return Number.isFinite(value) && value >= 0 && value < 1000 &&
    (value > 0 || !["chest", "waist", "hip", "length", "neckCirc"].includes(key));
}

export function hasCompletePom(pom, keys = POM_KEYS) {
  return keys.every((key) => isPomValue(key, pom?.[key]));
}

export function hasCompleteTopology(topology) {
  return Object.entries(TOPOLOGY_OPTIONS).every(([field, options]) => options.includes(topology?.[field]));
}

export function hasFabricPhysics(physics) {
  return Number.isFinite(physics?.gsm) && physics.gsm > 0 &&
    [physics.warpStretchPct, physics.weftStretchPct].every((value) => value === null || (Number.isFinite(value) && value >= 0)) &&
    (physics.bending === null || [physics.bending?.warpMicroNm, physics.bending?.weftMicroNm]
      .every((value) => Number.isFinite(value) && value >= 0));
}

export function hasReadyV2Fabric(spec) {
  const { fabric, feel, topology, localChecks } = spec ?? {};
  const hasConfirmedLocalCheck =
    Array.isArray(localChecks) && localChecks.some((entry) => entry?.status === "confirmed");
  const hasValidFullness =
    typeof feel?.volumeTier === "string" && Object.hasOwn(VOLUME_TIERS, feel.volumeTier) &&
    (
      (VOLUME_TIERS[feel.volumeTier].flareExpansionCm === feel.flareExpansionCm &&
        VOLUME_TIERS[feel.volumeTier].fullnessRatio === feel.fullnessRatio) ||
      ((feel?.customFullnessVerified === true || hasConfirmedLocalCheck) &&
        Number.isFinite(feel.fullnessRatio) && feel.fullnessRatio >= 1.0 && feel.fullnessRatio <= 4.0 &&
        Number.isFinite(feel.flareExpansionCm) && feel.flareExpansionCm >= 0 && feel.flareExpansionCm <= 80)
    );
  const hasValidCuff =
    typeof feel?.cuffElasticTier === "string" && Object.hasOwn(CUFF_ELASTIC_TIERS, feel.cuffElasticTier) &&
    (
      CUFF_ELASTIC_TIERS[feel.cuffElasticTier].cuffContractionRatio === feel.cuffContractionRatio ||
      ((feel?.customCuffVerified === true || hasConfirmedLocalCheck) &&
        Number.isFinite(feel.cuffContractionRatio) && feel.cuffContractionRatio >= 0.4 && feel.cuffContractionRatio <= 1.0)
    );
  return spec?.schemaVersion === 2 &&
    typeof fabric?.skuId === "string" && fabric.skuId.trim().length > 0 &&
    ["in_stock", "sample"].includes(fabric.availability) &&
    ELASTICITY_TIERS.includes(fabric.elasticityTier) &&
    PROTOTYPE_ROUTES.includes(fabric.prototypeRoute) &&
    hasFabricPhysics(fabric.physics) && hasCompleteTopology(topology) &&
    INTERLINING_ZONES.every((zone) => typeof feel?.interlining?.[zone] === "boolean") &&
    (feel?.qualityTier === undefined || QUALITY_TIERS.includes(feel.qualityTier)) &&
    (feel?.topstitch === undefined || TOPSTITCH_OPTIONS.includes(feel.topstitch)) &&
    (feel?.interliningFirmness === undefined || INTERLINING_FIRMNESS.includes(feel.interliningFirmness)) &&
    (feel?.specialCraftAlert === undefined || typeof feel.specialCraftAlert === "boolean") &&
    hasValidFullness &&
    hasValidCuff &&
    hasValidLocalChecks(localChecks);
}

export function hasLockedV2Measurements(spec) {
  const measurements = spec?.measurements;
  return spec?.schemaVersion === 2 && measurements?.locked === true &&
    BASE_SIZES.includes(measurements.baseSize) && MEASUREMENT_SOURCES.includes(measurements.source) &&
    (measurements.category === undefined || MEASUREMENT_CATEGORIES.includes(measurements.category)) &&
    hasCompletePom(measurements.pom, measurements.category === undefined ? LEGACY_POM_KEYS : POM_KEYS) &&
    (measurements.category !== "shirt" ||
      measurements.pom.chest >= getShirtChestMinimum(measurements.baseSize, spec.fabric));
}

export function applyV2GateRequirements(gates, garment) {
  if (garment.garmentSpec === undefined) return gates;
  return {
    ...gates,
    fabric: hasReadyV2Fabric(garment.garmentSpec) ? gates.fabric : Math.min(gates.fabric, 0.12),
    pattern: hasLockedV2Measurements(garment.garmentSpec) ? gates.pattern : Math.min(gates.pattern, 0.12),
  };
}
