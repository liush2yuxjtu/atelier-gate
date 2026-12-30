import {
  clampVolumeRatio,
  predictLocalVolumeHint,
  volumeTierForRatio,
} from "../../shared/garment-spec.mjs";
import type {
  FieldHintResult,
  GarmentPackage,
  OptionProbabilityHint,
  VolumeTier,
} from "./types";

export const HINT_ABSTAIN_THRESHOLD = 0.45;
export const HINT_PRIMARY_THRESHOLD = 0.6;
export const HINT_SPLIT_SECOND_THRESHOLD = 0.25;
export const HINT_SPLIT_UPPER_CAP = 0.7;
export const HINT_SPLIT_MARGIN_MAX = 0.2;
export const HINT_SPLIT_WEAK_SECOND_THRESHOLD = 0.2;

export type OptionHintVisualRole =
  | "none"
  | "primary"
  | "secondary"
  | "ghost"
  | "matched";

export interface OptionHintVisualState {
  role: OptionHintVisualRole;
  percent: number | null;
  probText: string;
  barWidthPct: number;
  dataHint: "primary" | "secondary" | "ghost" | undefined;
  showDiamond: boolean;
}

export function classifyOptionProbabilities(
  probabilities: Record<string, number> | OptionProbabilityHint[],
  options?: { backMissing?: boolean; backDependent?: boolean },
): FieldHintResult | null {
  const rawEntries: OptionProbabilityHint[] = Array.isArray(probabilities)
    ? probabilities.map((item) => ({
        value: String(item.value ?? ""),
        probability: Number(item.probability),
      }))
    : Object.entries(probabilities).map(([value, prob]) => ({
        value,
        probability: Number(prob),
      }));

  const sorted: OptionProbabilityHint[] = rawEntries
    .filter(
      (entry) =>
        entry.value.length > 0 &&
        Number.isFinite(entry.probability) &&
        entry.probability >= 0,
    )
    .sort((a, b) => b.probability - a.probability)
    .map((entry) => ({
      value: entry.value,
      probability: Number(entry.probability.toFixed(4)),
    }));

  if (sorted.length === 0 || sorted[0].probability === 0) return null;

  const p1 = sorted[0].probability;
  const p2 = sorted[1]?.probability ?? 0;
  const margin = p1 - p2;
  const distribution = sorted.slice(0, 4);

  const frontVisible = new Set([
    "front_half_zip",
    "front_full_zip",
    "button_placket",
    "center_front",
  ]);
  if (
    options?.backMissing &&
    options?.backDependent &&
    !frontVisible.has(sorted[0].value)
  ) {
    return {
      status: "abstain",
      top: [],
      distribution,
      maxProbability: p1,
      reasonCode: "missing_back",
    };
  }

  if (p1 < HINT_ABSTAIN_THRESHOLD) {
    return {
      status: "abstain",
      top: [],
      distribution,
      maxProbability: p1,
      reasonCode: "low_confidence",
    };
  }

  const isSplit =
    sorted.length >= 2 &&
    ((p2 >= HINT_SPLIT_SECOND_THRESHOLD &&
      (p1 < HINT_SPLIT_UPPER_CAP || margin < HINT_SPLIT_MARGIN_MAX)) ||
      (p1 < HINT_PRIMARY_THRESHOLD && p2 >= HINT_SPLIT_WEAK_SECOND_THRESHOLD));

  if (isSplit) {
    return {
      status: "split",
      top: [sorted[0], sorted[1]],
      distribution,
      maxProbability: p1,
    };
  }

  return {
    status: "primary",
    top: [sorted[0]],
    distribution,
    maxProbability: p1,
  };
}

/**
 * Computes pure read-only hint styling for one multiple-choice option.
 * Strictly separates hint state from confirmed human selection:
 * - Never mutates or infers selection; selectedValue must come exclusively from confirmed human input.
 * - Renders pure percentage text (e.g. "91%") without model prefix.
 */
export function isOutsideHintThreshold(probability: number, threshold: number) {
  const percent = Math.round(probability * 100);
  return percent <= Math.round((1 - threshold) * 100) || percent >= Math.round(threshold * 100);
}

export function resolveOptionHintVisual(
  fieldHint: FieldHintResult | undefined,
  optionValue: string,
  confirmedSelectedValue: string | null,
  showHints = true,
  isLoading = false,
  threshold?: number,
): OptionHintVisualState {
  const empty: OptionHintVisualState = {
    role: "none",
    percent: null,
    probText: "",
    barWidthPct: 0,
    dataHint: undefined,
    showDiamond: false,
  };

  if (!showHints || isLoading || !fieldHint || fieldHint.status === "abstain") {
    return empty;
  }

  const primary = fieldHint.top[0];
  const secondary = fieldHint.status === "split" ? fieldHint.top[1] : undefined;
  const isPrimary = primary?.value === optionValue;
  const isSecondary = secondary?.value === optionValue;

  if (!isPrimary && !isSecondary) return empty;

  const prob = isPrimary ? primary.probability : secondary!.probability;
  const percent = Math.round(prob * 100);
  if (threshold !== undefined && isOutsideHintThreshold(prob, threshold)) {
    return empty;
  }

  if (confirmedSelectedValue === null) {
    const role = isPrimary ? "primary" : "secondary";
    return {
      role,
      percent,
      probText: `${percent}%`,
      barWidthPct: percent,
      dataHint: role,
      showDiamond: isPrimary,
    };
  }

  if (confirmedSelectedValue === optionValue) {
    return {
      role: "matched",
      percent,
      probText: `${percent}%`,
      barWidthPct: 0,
      dataHint: undefined,
      showDiamond: false,
    };
  }

  if (isPrimary) {
    return {
      role: "ghost",
      percent,
      probText: `${percent}%`,
      barWidthPct: percent,
      dataHint: "ghost",
      showDiamond: false,
    };
  }

  return empty;
}

const VOLUME_EXPECTATION_ANCHORS: Record<VolumeTier, number> = {
  fitted: 1.0,
  soft_a: 1.32,
  balloon: 1.82,
  full_flare: 2.55,
};

export interface VolumePredictionHint {
  status: "primary" | "split" | "abstain" | "hidden";
  predictedRatio: number | null;
  predictedTier: VolumeTier | null;
  percent: number | null;
  probText: string;
  reasonCode?: "missing_back" | "low_confidence";
  source: "remote" | "local" | "none";
}

function estimateContinuousRatioFromHint(fieldHint: FieldHintResult): number | null {
  const entries = (fieldHint.distribution && fieldHint.distribution.length > 0
    ? fieldHint.distribution
    : fieldHint.top) ?? [];
  let weightedSum = 0;
  let totalWeight = 0;
  for (const entry of entries) {
    if (!Number.isFinite(entry.probability) || entry.probability <= 0) continue;
    const numeric = Number(entry.value);
    const anchor =
      Number.isFinite(numeric) && numeric >= 1.0 && numeric <= 3.5
        ? numeric
        : VOLUME_EXPECTATION_ANCHORS[entry.value as VolumeTier];
    if (anchor === undefined) continue;
    weightedSum += anchor * entry.probability;
    totalWeight += entry.probability;
  }
  if (totalWeight <= 0) return null;
  return clampVolumeRatio(weightedSum / totalWeight);
}

/**
 * Resolves a continuous predicted volume/fullness ratio + bare `%` confidence badge.
 * - Prefers live `luna-decisions` `feel_volume` hint when available.
 * - Hydrates immediately (`0ms`) via deterministic local fallback when remote hint is absent.
 * - Abstains cleanly when top probability < 45%, and suppresses `0%` / `100%` extremes.
 * - Strictly read-only: NEVER auto-commits the user's selected fullness ratio.
 */
export function resolveVolumePredictionHint(
  fieldHint: FieldHintResult | undefined,
  garment?: Partial<GarmentPackage> | null,
  showHints = true,
  threshold?: number,
): VolumePredictionHint {
  if (!showHints) {
    return {
      status: "hidden",
      predictedRatio: null,
      predictedTier: null,
      percent: null,
      probText: "",
      source: "none",
    };
  }

  const effectiveHint =
    fieldHint ??
    (garment ? (predictLocalVolumeHint(garment) as FieldHintResult | null) ?? undefined : undefined);
  const source: "remote" | "local" | "none" = fieldHint
    ? "remote"
    : effectiveHint
      ? "local"
      : "none";

  if (!effectiveHint) {
    return {
      status: "abstain",
      predictedRatio: null,
      predictedTier: null,
      percent: null,
      probText: "",
      reasonCode: "low_confidence",
      source: "none",
    };
  }

  if (
    effectiveHint.status === "abstain" ||
    effectiveHint.maxProbability < HINT_ABSTAIN_THRESHOLD
  ) {
    return {
      status: "abstain",
      predictedRatio: null,
      predictedTier: null,
      percent: null,
      probText: "",
      reasonCode: effectiveHint.reasonCode ?? "low_confidence",
      source,
    };
  }

  const percent = Math.round(effectiveHint.maxProbability * 100);
  if (
    percent <= 0 ||
    percent >= 100 ||
    (threshold !== undefined && isOutsideHintThreshold(effectiveHint.maxProbability, threshold))
  ) {
    return {
      status: "hidden",
      predictedRatio: null,
      predictedTier: null,
      percent: null,
      probText: "",
      source,
    };
  }

  const predictedRatio = estimateContinuousRatioFromHint(effectiveHint);
  if (predictedRatio === null) {
    return {
      status: "abstain",
      predictedRatio: null,
      predictedTier: null,
      percent: null,
      probText: "",
      reasonCode: "low_confidence",
      source,
    };
  }

  return {
    status: effectiveHint.status,
    predictedRatio,
    predictedTier: volumeTierForRatio(predictedRatio) as VolumeTier,
    percent,
    probText: `${percent}%`,
    source,
  };
}
