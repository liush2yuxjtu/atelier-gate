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

export const CUFF_ELASTIC_TIERS = {
  loose: { cuffContractionRatio: 1 },
  soft_gather: { cuffContractionRatio: 0.85 },
  tight_balloon: { cuffContractionRatio: 0.71 },
};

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
  const { fabric, feel, topology } = spec ?? {};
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
