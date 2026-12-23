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

export const CUFF_ELASTIC_TIERS = {
  loose: { cuffContractionRatio: 1 },
  soft_gather: { cuffContractionRatio: 0.85 },
  tight_balloon: { cuffContractionRatio: 0.71 },
};

export const INTERLINING_ZONES = /** @type {const} */ (["collarFuse", "placketFuse", "cuffFuse"]);
export const ELASTICITY_TIERS = /** @type {const} */ (["high", "medium", "slight", "none"]);
export const PROTOTYPE_ROUTES = /** @type {const} */ (["knit_negative_ease", "woven_positive_ease"]);
export const MEASUREMENT_SOURCES = /** @type {const} */ (["designer_estimate", "pattern_master_verified"]);
export const BASE_SIZES = /** @type {const} */ (["XS", "S", "M", "L", "XL", "F", "US 0", "US 4", "US 8", "M / US 10"]);
export const POM_KEYS = /** @type {const} */ (["chest", "waist", "length", "shoulder", "sleeveLen", "bicep", "armhole", "neckW"]);

export function isPomValue(key, value) {
  return Number.isFinite(value) && value >= 0 && value < 1000 &&
    (value > 0 || !["chest", "waist", "length"].includes(key));
}

export function hasCompletePom(pom) {
  return POM_KEYS.every((key) => isPomValue(key, pom?.[key]));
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
  const { fabric, feel, topology } = spec ?? {};
  return spec?.schemaVersion === 2 &&
    typeof fabric?.skuId === "string" && fabric.skuId.trim().length > 0 &&
    ["in_stock", "sample"].includes(fabric.availability) &&
    ELASTICITY_TIERS.includes(fabric.elasticityTier) &&
    PROTOTYPE_ROUTES.includes(fabric.prototypeRoute) &&
    hasFabricPhysics(fabric.physics) && hasCompleteTopology(topology) &&
    INTERLINING_ZONES.every((zone) => typeof feel?.interlining?.[zone] === "boolean") &&
    typeof feel?.volumeTier === "string" && Object.hasOwn(VOLUME_TIERS, feel.volumeTier) &&
    typeof feel?.cuffElasticTier === "string" && Object.hasOwn(CUFF_ELASTIC_TIERS, feel.cuffElasticTier) &&
    VOLUME_TIERS[feel.volumeTier].flareExpansionCm === feel.flareExpansionCm &&
    VOLUME_TIERS[feel.volumeTier].fullnessRatio === feel.fullnessRatio &&
    CUFF_ELASTIC_TIERS[feel.cuffElasticTier].cuffContractionRatio === feel.cuffContractionRatio;
}

export function hasLockedV2Measurements(spec) {
  const measurements = spec?.measurements;
  return spec?.schemaVersion === 2 && measurements?.locked === true &&
    BASE_SIZES.includes(measurements.baseSize) && MEASUREMENT_SOURCES.includes(measurements.source) &&
    hasCompletePom(measurements.pom);
}

export function applyV2GateRequirements(gates, garment) {
  if (garment.garmentSpec === undefined) return gates;
  return {
    ...gates,
    fabric: hasReadyV2Fabric(garment.garmentSpec) ? gates.fabric : Math.min(gates.fabric, 0.12),
    pattern: hasLockedV2Measurements(garment.garmentSpec) ? gates.pattern : Math.min(gates.pattern, 0.12),
  };
}
