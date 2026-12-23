import rules from "./data/shirt-ease-rules-v1.json" with { type: "json" };
import sizeReference from "./data/shirt-size-reference.json" with { type: "json" };
import type { FabricSelection, GarmentPom, SizeBaseChoice, SleeveChoice } from "./types";

export const SHIRT_FIT_TIERS = ["tight", "fitted", "relaxed", "loose"] as const;
export type ShirtFitTier = (typeof SHIRT_FIT_TIERS)[number];
export const SHIRT_ELASTICITY = rules.elasticity;

const SLEEVE_LENGTH_SHARE: Record<SleeveChoice, number> = {
  sleeveless: 0,
  cap_sleeve: 0.07,
  short_cap: 0.12,
  three_quarter: 0.27,
  wrist_long: 0.35,
};

// Body girths and widths come from assets/standard_women_size_chart_cm.csv.
function referenceBody(size: SizeBaseChoice) {
  return sizeReference[size === "F" ? "M" : size];
}

function roundCm(value: number) {
  return Math.round(value * 100) / 100;
}

export function getShirtChestEase(size: SizeBaseChoice, finishedChest: number) {
  return roundCm(finishedChest - referenceBody(size).chest);
}

export function getShirtChestMinimum(size: SizeBaseChoice, fabric: FabricSelection | null) {
  const { chestFloorCm } = rules.elasticity[fabric?.elasticityTier ?? "none"];
  return roundCm(referenceBody(size).chest + chestFloorCm);
}

export function buildShirtTargets(
  tier: ShirtFitTier,
  size: SizeBaseChoice,
  fabric: FabricSelection | null,
  sleeveStyle: SleeveChoice,
  design: GarmentPom,
): GarmentPom {
  const body = referenceBody(size);
  const base = rules.fitEaseCm[tier];
  const elasticity = rules.elasticity[fabric?.elasticityTier ?? "none"];
  const k = fabric?.company?.k ?? elasticity.k;
  const kDifference = rules.kBase - k;
  const { default: standardThickness, oxfordOrHeavyTwill } = rules.thicknessCompensationCm;
  const thickness = fabric?.company?.isHeavyShirting
    ? (oxfordOrHeavyTwill[0] + oxfordOrHeavyTwill[1]) / 2
    : standardThickness;
  const chest = roundCm(Math.max(
    getShirtChestMinimum(size, fabric),
    body.chest + base.chest + rules.functionalEaseCm.chest * kDifference + thickness,
  ));
  const waist = roundCm(body.waist + base.waist + rules.functionalEaseCm.waist * kDifference + thickness);
  const chestEase = getShirtChestEase(size, chest);

  // Lengths follow design intent. The chart has no sleeve seam path or neckline width.
  // Use editable block estimates when those measurements are missing.
  return {
    chest,
    waist,
    shoulder: roundCm(body.shoulder + base.shoulder),
    length: design.length ?? roundCm(body.backWaistLength + 18),
    sleeveLen: design.sleeveLen ?? roundCm(body.height * SLEEVE_LENGTH_SHARE[sleeveStyle]),
    bicep: design.bicep ?? (sleeveStyle === "sleeveless" ? 0 : roundCm(body.chest * 0.3 + 3)),
    armhole: roundCm(body.chest / 6 + 4 + chestEase * rules.armholeChestEaseFactor),
    neckW: design.neckW ?? roundCm((body.neck + rules.neckCircumferenceEaseCm) / 3),
  };
}
