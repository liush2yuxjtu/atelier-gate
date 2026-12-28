import {
  GATE_REWORK_META,
  MEASUREMENT_METHODS,
  buildGarmentClarification,
  buildPatternWorkOrder,
  buildVisualDoubts,
  detectGarmentContradictions,
  sortGatesByReworkCost,
} from "../../shared/module01-clarifier.mjs";
import type {
  GarmentClarificationSummary,
  GarmentContradiction,
  GarmentPackage,
  GateProbabilities,
  PatternWorkOrder,
  ReworkGateItem,
  VisualDoubt,
} from "./types";

export { GATE_REWORK_META, MEASUREMENT_METHODS };

export function getGarmentContradictions(
  garment: GarmentPackage,
  locale: "zh-CN" | "en",
): GarmentContradiction[] {
  return detectGarmentContradictions(garment, {
    hasFront: Boolean(garment.frontImage),
    hasBack: Boolean(garment.backImage),
    locale,
  }) as GarmentContradiction[];
}

export function getReworkOrderedGates(
  gates: GateProbabilities,
  contradictions: GarmentContradiction[],
  locale: "zh-CN" | "en",
): ReworkGateItem[] {
  return sortGatesByReworkCost(gates, contradictions, locale) as ReworkGateItem[];
}

export function getVisualDoubts(
  garment: GarmentPackage,
  locale: "zh-CN" | "en",
): VisualDoubt[] {
  return buildVisualDoubts(garment, {
    hasBack: Boolean(garment.backImage),
    locale,
  }) as VisualDoubt[];
}

export function getGarmentClarification(
  garment: GarmentPackage,
  gates: GateProbabilities,
  locale: "zh-CN" | "en",
): GarmentClarificationSummary {
  return buildGarmentClarification(garment, {
    gates,
    hasFront: Boolean(garment.frontImage),
    hasBack: Boolean(garment.backImage),
    locale,
  }) as GarmentClarificationSummary;
}

export function getPatternWorkOrder(
  garment: GarmentPackage,
  gates: GateProbabilities,
  locale: "zh-CN" | "en",
): PatternWorkOrder {
  return buildPatternWorkOrder(garment, {
    gates,
    hasFront: Boolean(garment.frontImage),
    hasBack: Boolean(garment.backImage),
    locale,
  }) as PatternWorkOrder;
}
