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
): GarmentFeel {
  return {
    volumeTier,
    cuffElasticTier,
    interlining,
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
        length: garment.garmentLengthCm ?? null,
        shoulder: null,
        sleeveLen: null,
        bicep: null,
        armhole: null,
        neckW: null,
      },
    },
  };
}
