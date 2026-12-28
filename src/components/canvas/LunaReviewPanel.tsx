import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Check,
  FileUp,
  ImagePlus,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { getGarmentClarification } from "../../lib/module01";
import type {
  EvaluationResponse,
  GarmentPackage,
  GateKey,
  GateProbabilities,
} from "../../lib/types";
import { Shimmer } from "../ai-elements";

const REVIEW_GATES: Array<{
  key: GateKey;
  labelKey: MessageKey;
}> = [
  { key: "views", labelKey: "gate.views" },
  { key: "color", labelKey: "gate.color" },
  { key: "fabric", labelKey: "gate.fabric" },
  { key: "trim", labelKey: "gate.trim" },
  { key: "sleeve", labelKey: "gate.sleeve" },
  { key: "silhouette", labelKey: "gate.silhouette" },
  { key: "closure", labelKey: "gate.closure" },
  { key: "pattern", labelKey: "gate.pattern" },
];

interface LunaReviewPanelProps {
  open: boolean;
  garment: GarmentPackage;
  gates: GateProbabilities;
  evaluation: EvaluationResponse | null;
  isEvaluating: boolean;
  onClose: () => void;
  onRunReview: () => void;
  onSendRevision: (message: string) => void;
  onJumpToGate: (gate: GateKey) => void;
  onUploadPhoto: (side: "front" | "back", file: File) => void;
  onUploadDxf: (file: File) => void;
}

export function LunaReviewPanel({
  open,
  garment,
  gates,
  evaluation,
  isEvaluating,
  onClose,
  onRunReview,
  onSendRevision,
  onJumpToGate,
  onUploadPhoto,
  onUploadDxf,
}: LunaReviewPanelProps) {
  const { locale, t, displayGarmentTitle } = useI18n();
  const [tab, setTab] = useState<"front" | "back" | "dxf">(
    garment.dxfPreview && !garment.frontImage ? "dxf" : "front",
  );
  const [note, setNote] = useState("");
  const garmentTitle = displayGarmentTitle(garment);

  useEffect(() => {
    setTab(garment.dxfPreview && !garment.frontImage ? "dxf" : "front");
  }, [garment.id, garment.dxfPreview, garment.frontImage]);

  const clarification = useMemo(
    () => getGarmentClarification(garment, gates, locale),
    [garment, gates, locale],
  );
  const gateLabelByKey = useMemo(
    () =>
      Object.fromEntries(REVIEW_GATES.map((item) => [item.key, item.labelKey])) as Record<
        GateKey,
        MessageKey
      >,
    [],
  );

  const passedCount = REVIEW_GATES.filter((g) => gates[g.key] >= 0.72).length;
  const preview = garment.dxfPreview;
  const dxfViewBox = preview
    ? `${preview.bounds.minX - 10} ${preview.bounds.minY - 10} ${Math.max(20, preview.bounds.maxX - preview.bounds.minX + 20)} ${Math.max(20, preview.bounds.maxY - preview.bounds.minY + 20)}`
    : "0 0 100 100";

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed || isEvaluating) return;
    onSendRevision(trimmed);
    setNote("");
  }

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          data-canvas-ui="true"
          role="dialog"
          aria-modal="true"
          aria-label={t("reviewPanel.dialogAria")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-[1080px] flex-col overflow-hidden rounded-[24px] border border-[var(--border)] bg-[var(--surface)]"
            style={{ boxShadow: "var(--shadow-float)" }}
          >
            {/* Streamlined Editorial Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-6 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="size-2.5 shrink-0 rounded-full bg-[var(--pass)]" />
                <h2 className="atelier-heading truncate">{garmentTitle}</h2>
                <span className="shrink-0 rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 atelier-sm font-semibold tabular-nums text-[var(--ink-muted)]">
                  {passedCount}/8
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={isEvaluating}
                  onClick={onRunReview}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>
                    {isEvaluating
                      ? t("reviewPanel.evaluating")
                      : t("reviewPanel.recheck")}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t("reviewPanel.closeAria")}
                  className="flex size-8 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            {/* Body: ~62% BIG Visual Showcase | ~38% Compact 8-Gate Rail */}
            <div
              className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 md:grid-cols-[1.62fr_1fr]"
              data-scrollable="true"
            >
              {/* Left Column: BIG Editorial Visual Stage */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SegmentedControl
                    value={tab}
                    onValueChange={(v) => setTab(v as "front" | "back" | "dxf")}
                    className="ui-segmented"
                  >
                    <SegmentedControlIndicator className="ui-segmented-indicator" />
                    <SegmentedControlItem value="front" className="ui-segmented-item">
                      {t("reviewPanel.tabFront")}
                    </SegmentedControlItem>
                    <SegmentedControlItem value="back" className="ui-segmented-item">
                      {t("reviewPanel.tabBack")}
                    </SegmentedControlItem>
                    <SegmentedControlItem value="dxf" className="ui-segmented-item">
                      {t("reviewPanel.tabDxf")}
                    </SegmentedControlItem>
                  </SegmentedControl>

                  <div className="flex items-center gap-1.5">
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            onUploadPhoto("front", f);
                            setTab("front");
                          }
                          e.target.value = "";
                        }}
                      />
                      <ImagePlus className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
                      <span>{t("reviewPanel.uploadFront")}</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            onUploadPhoto("back", f);
                            setTab("back");
                          }
                          e.target.value = "";
                        }}
                      />
                      <ImagePlus className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
                      <span>{t("reviewPanel.uploadBack")}</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]">
                      <input
                        type="file"
                        accept=".dxf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            onUploadDxf(f);
                            setTab("dxf");
                          }
                          e.target.value = "";
                        }}
                      />
                      <FileUp className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
                      <span>.dxf</span>
                    </label>
                  </div>
                </div>

                {/* Tall Full-Scale Showcase Frame */}
                <div className="flex h-[500px] items-center justify-center overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5">
                  {tab === "front" ? (
                    garment.frontImage ? (
                      <img
                        src={garment.frontImage}
                        alt={t("reviewPanel.frontAlt")}
                        className="h-full w-full rounded-xl object-contain"
                        draggable={false}
                      />
                    ) : (
                      <span className="atelier-sm text-[var(--ink-muted)]">
                        {t("reviewPanel.noFront")}
                      </span>
                    )
                  ) : tab === "back" ? (
                    garment.backImage ? (
                      <img
                        src={garment.backImage}
                        alt={t("reviewPanel.backAlt")}
                        className="h-full w-full rounded-xl object-contain"
                        draggable={false}
                      />
                    ) : (
                      <span className="atelier-sm text-[var(--ink-muted)]">
                        {t("reviewPanel.noBack")}
                      </span>
                    )
                  ) : preview && preview.segments.length > 0 ? (
                    <svg
                      viewBox={dxfViewBox}
                      className="h-full w-full p-2"
                      preserveAspectRatio="xMidYMid meet"
                      aria-label={t("reviewPanel.dxfAria")}
                    >
                      <g transform="scale(1,-1)">
                        {preview.segments.map((seg, idx) => (
                          <line
                            key={idx}
                            x1={seg.x1}
                            y1={-seg.y1}
                            x2={seg.x2}
                            y2={-seg.y2}
                            stroke="var(--ink)"
                            strokeWidth="1.35"
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                      </g>
                    </svg>
                  ) : garment.technicalSvg ? (
                    <img
                      src={garment.technicalSvg}
                      alt={t("reviewPanel.flatAlt")}
                      className="h-full w-full rounded-xl object-contain p-3"
                      draggable={false}
                    />
                  ) : (
                    <span className="atelier-sm text-[var(--ink-muted)]">
                      {t("reviewPanel.noDxf")}
                    </span>
                  )}
                </div>

                {/* Compact Single-Line Metrics Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 px-1 atelier-sm tabular-nums text-[var(--ink-muted)]">
                  <span>
                    {t("reviewPanel.imageCount", {
                      count: evaluation?.visionAttachedCount ?? 0,
                    })}
                  </span>
                  <span>
                    {t("reviewPanel.occlusion")}{" "}
                    {evaluation?.visualSignals
                      ? `${Math.round(evaluation.visualSignals.hemOccluded * 100)}%`
                      : "0%"}
                  </span>
                  <span>
                    {t("reviewPanel.sheer")}{" "}
                    {evaluation?.visualSignals
                      ? `${Math.round(evaluation.visualSignals.sheerSplicing * 100)}%`
                      : "0%"}
                  </span>
                </div>
              </div>

              {/* Right Column: Clean Compact 8-Gate Rail + Revision Input */}
              <div className="flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="atelier-body font-semibold text-[var(--ink)]">
                      {t("reviewPanel.heading", { passed: passedCount })}
                    </span>
                    {isEvaluating ? (
                      <Shimmer>{t("reviewPanel.evaluating")}</Shimmer>
                    ) : (
                      <span className="text-[12px] font-medium text-[var(--ink-muted)]">
                        {t("m01.reworkSorted")}
                      </span>
                    )}
                  </div>

                  {clarification.contradictions.length > 0 ? (
                    <div className="flex flex-col gap-1 rounded-xl border border-[var(--warn)]/45 bg-[var(--warn-soft)] px-3 py-2 text-[12px]">
                      {clarification.contradictions.slice(0, 3).map((issue) => (
                        <div key={issue.id} className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                          <AlertTriangle
                            className="size-3.5 shrink-0"
                            style={{
                              color: issue.kind === "conflict" ? "var(--accent)" : "var(--warn)",
                            }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{issue.title}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-1.5">
                    {clarification.reworkQueue.map((g) => {
                      const prob = g.score;
                      const passed = g.passed;
                      return (
                        <div
                          key={g.key}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)]/75 px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="flex size-4 shrink-0 items-center justify-center rounded-full text-white"
                              style={{
                                backgroundColor: g.hasConflict
                                  ? "var(--warn)"
                                  : passed
                                    ? "var(--pass)"
                                    : "var(--accent)",
                              }}
                            >
                              {passed ? (
                                <Check className="size-3" strokeWidth={2.8} />
                              ) : (
                                <Sparkles className="size-2.5" />
                              )}
                            </span>
                            <span className="truncate atelier-sm font-semibold text-[var(--ink)]">
                              {t(gateLabelByKey[g.key])}
                            </span>
                            <span className="shrink-0 rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-muted)]">
                              {t(`m01.tier.${g.tier}` as MessageKey)}
                            </span>
                            <span
                              className="atelier-sm font-semibold tabular-nums"
                              style={{
                                color: passed ? "var(--pass)" : "var(--accent)",
                              }}
                            >
                              {Math.round(prob * 100)}%
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onJumpToGate(g.key)}
                            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
                          >
                            <span>
                              {passed
                                ? t("reviewPanel.view")
                                : t("reviewPanel.fix")}
                            </span>
                            <ArrowRight className="size-3" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Compact Direct Revision Input */}
                <form
                  onSubmit={handleSubmit}
                  className="flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] p-1.5 pl-3.5"
                >
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    disabled={isEvaluating}
                    placeholder={t("reviewPanel.placeholder")}
                    className="min-w-0 flex-1 border-none bg-transparent py-1 atelier-sm text-[var(--ink)] outline-none placeholder:text-[var(--ink-muted)]"
                  />
                  <button
                    type="submit"
                    disabled={isEvaluating || !note.trim()}
                    aria-label={t("reviewPanel.sendAria")}
                    className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--ink)] text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-40"
                  >
                    <ArrowUp className="size-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
