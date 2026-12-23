import type { FieldHintResult, OptionProbabilityHint } from "./types";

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
