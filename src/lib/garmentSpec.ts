import {
  CUFF_ELASTIC_TIERS,
  flareExpansionForRatio,
  VOLUME_TIERS,
  volumeTierForRatio,
} from "../../shared/garment-spec.mjs";
import type {
  CuffElasticTier,
  GarmentFeel,
  GarmentPackage,
  GarmentSpecV2,
  Interlining,
  VolumeTier,
} from "./types";

type BuildGarmentFeelOptions = Partial<
  Pick<
    GarmentFeel,
    | "qualityTier"
    | "topstitch"
    | "interliningFirmness"
    | "specialCraftAlert"
    | "fullnessRatio"
    | "flareExpansionCm"
    | "customFullnessVerified"
    | "cuffContractionRatio"
    | "customCuffVerified"
  >
>;

export function buildGarmentFeel(
  volumeTier: VolumeTier,
  cuffElasticTier: CuffElasticTier,
  interlining: Interlining,
  craft?: BuildGarmentFeelOptions,
): GarmentFeel {
  const hasCustomFullness =
    craft?.fullnessRatio !== undefined && Number.isFinite(craft.fullnessRatio);
  const resolvedVolumeTier: VolumeTier = hasCustomFullness
    ? (volumeTierForRatio(craft.fullnessRatio!) as VolumeTier)
    : volumeTier;
  const fullnessRatio = hasCustomFullness
    ? Number(craft.fullnessRatio!.toFixed(2))
    : VOLUME_TIERS[volumeTier].fullnessRatio;
  const flareExpansionCm = hasCustomFullness
    ? (craft?.flareExpansionCm !== undefined && Number.isFinite(craft.flareExpansionCm)
      ? Math.round(craft.flareExpansionCm * 10) / 10
      : flareExpansionForRatio(fullnessRatio))
    : VOLUME_TIERS[volumeTier].flareExpansionCm;

  const hasCustomCuff =
    craft?.cuffContractionRatio !== undefined && Number.isFinite(craft.cuffContractionRatio);
  const cuffContractionRatio = hasCustomCuff
    ? Number(craft.cuffContractionRatio!.toFixed(2))
    : CUFF_ELASTIC_TIERS[cuffElasticTier].cuffContractionRatio;

  return {
    volumeTier: resolvedVolumeTier,
    cuffElasticTier,
    interlining,
    qualityTier: craft?.qualityTier ?? "standard",
    topstitch: craft?.topstitch ?? "hidden",
    interliningFirmness: craft?.interliningFirmness ?? "medium",
    specialCraftAlert: craft?.specialCraftAlert ?? false,
    ...(craft?.customFullnessVerified !== undefined
      ? { customFullnessVerified: craft.customFullnessVerified }
      : {}),
    ...(craft?.customCuffVerified !== undefined
      ? { customCuffVerified: craft.customCuffVerified }
      : {}),
    flareExpansionCm,
    fullnessRatio,
    cuffContractionRatio,
  };
}

export function getGarmentSpec(
  garment: Pick<GarmentPackage, "garmentSpec" | "sizeBase" | "garmentLengthCm">,
): GarmentSpecV2 {
  return garment.garmentSpec ?? {
    schemaVersion: 2,
    fabric: null,
    topology: { collar: null, sleeve: null, dart: null, splicing: null, edgeFinish: null },
    feel: buildGarmentFeel("fitted", "loose", { collarFuse: false, placketFuse: false, cuffFuse: false }),
    measurements: {
      baseSize: garment.sizeBase,
      source: "designer_estimate",
      locked: false,
      pom: {
        chest: null,
        waist: null,
        hip: null,
        length: garment.garmentLengthCm ?? null,
        shoulder: null,
        armhole: null,
        neckCirc: null,
        cuff: null,
      },
    },
  };
}
