import { CUFF_ELASTIC_TIERS, VOLUME_TIERS } from "../../shared/garment-spec.mjs";
import type {
  CuffElasticTier,
  GarmentFeel,
  GarmentPackage,
  GarmentSpecV2,
  Interlining,
  VolumeTier,
} from "./types";

export function buildGarmentFeel(
  volumeTier: VolumeTier,
  cuffElasticTier: CuffElasticTier,
  interlining: Interlining,
  craft?: Partial<Pick<GarmentFeel, "qualityTier" | "topstitch" | "interliningFirmness" | "specialCraftAlert">>,
): GarmentFeel {
  return {
    volumeTier,
    cuffElasticTier,
    interlining,
    qualityTier: craft?.qualityTier ?? "standard",
    topstitch: craft?.topstitch ?? "hidden",
    interliningFirmness: craft?.interliningFirmness ?? "medium",
    specialCraftAlert: craft?.specialCraftAlert ?? false,
    ...VOLUME_TIERS[volumeTier],
    ...CUFF_ELASTIC_TIERS[cuffElasticTier],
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
