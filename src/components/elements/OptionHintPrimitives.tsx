import { Check } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../lib/i18n";
import type { OptionHintVisualState } from "../../lib/optionHints";
import type { FieldHintResult } from "../../lib/types";

export function OptionHintBar({
  barWidthPct,
  isLoading = false,
}: {
  barWidthPct: number;
  isLoading?: boolean;
}) {
  return (
    <span className="luna-opt-bar" aria-hidden="true">
      <span
        className={isLoading ? "luna-opt-bar-fill luna-opt-bar-loading" : "luna-opt-bar-fill"}
        style={{ width: isLoading ? "100%" : `${barWidthPct}%` }}
      />
    </span>
  );
}

export function OptionHintProb({
  visual,
  className = "",
}: {
  visual: OptionHintVisualState;
  className?: string;
}) {
  if (!visual.probText) return null;
  return (
    <span className={`luna-opt-prob tabular-nums ${className}`.trim()}>
      {visual.showDiamond ? <span className="luna-hint-diamond" aria-hidden="true" /> : null}
      {visual.probText}
    </span>
  );
}

export function OptionConfirmedCheck() {
  return (
    <span className="luna-check-mark" aria-hidden="true">
      <Check className="size-2.5" strokeWidth={3} />
    </span>
  );
}

/**
 * Quiet inline hint status row for a multiple-choice group.
 * - High-confidence / split: shows concise label + probability whisper.
 * - Abstention (< 45% or missing back view): renders honest abstention strip with
 *   progressive-disclosure top-4 distribution bars.
 * - Confirmed: folds quietly into confirmed state.
 */
export function FieldHintBanner({
  hint,
  confirmedValue,
  showHints = true,
  isLoading = false,
  suppressAbstain = false,
  formatChoiceLabel,
}: {
  hint: FieldHintResult | undefined;
  confirmedValue: string | null;
  showHints?: boolean;
  isLoading?: boolean;
  suppressAbstain?: boolean;
  formatChoiceLabel: (value: string) => string;
}) {
  const { t } = useI18n();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (isLoading || !showHints || !hint || confirmedValue) {
    return null;
  }

  if (hint.status === "abstain") {
    if (suppressAbstain) return null;
    const pct = Math.round(hint.maxProbability * 100);
    const distribution = hint.distribution ?? [];
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/75 px-3 py-2 atelier-sm text-[var(--ink-muted)]">
          <span className="min-w-0 truncate tabular-nums">
            {hint.reasonCode === "missing_back"
              ? t("hint.abstainMissingBack", { pct })
              : t("hint.abstainLowConf", { pct })}
          </span>
          {distribution.length > 0 ? (
            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="shrink-0 cursor-pointer border-0 bg-transparent p-0 atelier-sm font-semibold text-[var(--ink-muted)] underline underline-offset-2 transition-colors duration-150 hover:text-[var(--ink)]"
            >
              {drawerOpen ? t("hint.hideDistribution") : t("hint.showDistribution")}
            </button>
          ) : null}
        </div>
        {drawerOpen && distribution.length > 0 ? (
          <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/65 px-3 py-2 atelier-sm tabular-nums">
            {distribution.map((entry) => {
              const p = Math.round(entry.probability * 100);
              return (
                <div
                  key={entry.value}
                  className="grid grid-cols-[minmax(0,96px)_1fr_42px] items-center gap-2"
                >
                  <span className="truncate text-[var(--ink)]">
                    {formatChoiceLabel(entry.value)}
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-black/8">
                    <span
                      className="block h-full rounded-full bg-[var(--ink-muted)]"
                      style={{ width: `${p}%` }}
                    />
                  </span>
                  <span className="text-right text-[var(--ink-muted)]">{p}%</span>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  }

  return null;
}
