import { getShirtChestMinimum } from "../../shared/garment-spec.mjs";
import rules from "./data/shirt-ease-rules-v1.json" with { type: "json" };
import sizeReference from "./data/shirt-size-reference.json" with { type: "json" };
import type { FabricSelection, GarmentMeasurements, GarmentPom, PomKey, SizeBaseChoice, SleeveChoice } from "./types";

export const SHIRT_FIT_TIERS = ["tight", "fitted", "relaxed", "loose"] as const;
export type ShirtFitTier = (typeof SHIRT_FIT_TIERS)[number];
export const SHIRT_ELASTICITY = rules.elasticity;
export const SHIRT_FABRIC_POM: readonly PomKey[] = ["chest", "waist", "hip", "armhole"];

// Wrist references used in the approved shirt prototype. Other sizes need a cuff measurement.
const LONG_CUFF_CM: Partial<Record<SizeBaseChoice, number>> = { S: 19.5, M: 20, L: 20.5, F: 20, "M / US 10": 20 };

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

export { getShirtChestMinimum };

export function getShirtArmholeDepth(size: SizeBaseChoice, finishedChest: number) {
  return roundCm(referenceBody(size).chest / 6 + 4 + getShirtChestEase(size, finishedChest) * rules.armholeChestEaseFactor);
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
  const hip = roundCm(body.hip + base.hip + rules.functionalEaseCm.hip * kDifference + thickness);

  return {
    ...design,
    chest,
    waist,
    hip,
    shoulder: roundCm(body.shoulder + base.shoulder),
    length: design.length ?? roundCm(body.backWaistLength + 18),
    armhole: getShirtArmholeDepth(size, chest),
    neckCirc: design.neckCirc ?? roundCm(body.neck + rules.neckCircumferenceEaseCm),
    cuff: design.cuff ?? (sleeveStyle === "sleeveless" ? 0 : sleeveStyle === "wrist_long" ? LONG_CUFF_CM[size] ?? null : null),
  };
}

export function refreshShirtTargets(
  measurements: GarmentMeasurements,
  fabric: FabricSelection,
  sleeveStyle: SleeveChoice,
): GarmentMeasurements {
  const { category, locked, source, shirtFitTier, baseSize, shirtAutoPom, pom } = measurements;
  if (category !== "shirt" || locked || source !== "designer_estimate" || !shirtFitTier || !baseSize || !shirtAutoPom?.length) {
    return measurements;
  }
  const targets = buildShirtTargets(shirtFitTier, baseSize, fabric, sleeveStyle, pom);
  const updated = { ...pom };
  for (const key of shirtAutoPom) updated[key] = targets[key];
  if (shirtAutoPom.includes("armhole") && updated.chest != null) {
    updated.armhole = getShirtArmholeDepth(baseSize, updated.chest);
  }
  return { ...measurements, pom: updated };
}
