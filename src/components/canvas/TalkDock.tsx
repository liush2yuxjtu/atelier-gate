import { ArrowUp, Paperclip } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { useI18n, type MessageKey } from "../../lib/i18n";
import type { ElementKind, EvaluationResponse, FixedPresetKind } from "../../lib/types";
import { Shimmer, SuggestionAction } from "../ai-elements";

interface TalkDockProps {
  isEvaluating: boolean;
  evaluation: EvaluationResponse | null;
  statusLine: string | null;
  errorLine: string | null;
  nextElement: Exclude<ElementKind, "source_board">;
  presetLabels: Record<FixedPresetKind, string>;
  onSend: (message: string) => void;
  onAttachFile: (file: File) => void;
  onPickPreset: (preset: FixedPresetKind) => void;
}

const CONTEXT_SUGGESTION_KEYS: Record<
  Exclude<ElementKind, "source_board">,
  [MessageKey, MessageKey]
> = {
  view_pair: ["talk.sugg.view_pair.0", "talk.sugg.view_pair.1"],
  color_sampling: ["talk.sugg.color_sampling.0", "talk.sugg.color_sampling.1"],
  silhouette_stage: ["talk.sugg.silhouette_stage.0", "talk.sugg.silhouette_stage.1"],
  hem_occlusion: ["talk.sugg.hem_occlusion.0", "talk.sugg.hem_occlusion.1"],
  sleeve_armhole: ["talk.sugg.sleeve_armhole.0", "talk.sugg.sleeve_armhole.1"],
  strap_shoulder: ["talk.sugg.strap_shoulder.0", "talk.sugg.strap_shoulder.1"],
  fabric_drape: ["talk.sugg.fabric_drape.0", "talk.sugg.fabric_drape.1"],
  surface_splicing: ["talk.sugg.surface_splicing.0", "talk.sugg.surface_splicing.1"],
  closure_studio: ["talk.sugg.closure_studio.0", "talk.sugg.closure_studio.1"],
  landmark_pins: ["talk.sugg.landmark_pins.0", "talk.sugg.landmark_pins.1"],
  corset_shaping: ["talk.sugg.corset_shaping.0", "talk.sugg.corset_shaping.1"],
  ruching_pleats: ["talk.sugg.ruching_pleats.0", "talk.sugg.ruching_pleats.1"],
  dxf_frame: ["talk.sugg.dxf_frame.0", "talk.sugg.dxf_frame.1"],
  image_approval: ["talk.sugg.image_approval.0", "talk.sugg.image_approval.1"],
  ready_seal: ["talk.sugg.ready_seal.0", "talk.sugg.ready_seal.1"],
};

export function TalkDock({
  isEvaluating,
  evaluation,
  statusLine,
  errorLine,
  nextElement,
  presetLabels,
  onSend,
  onAttachFile,
  onPickPreset,
}: TalkDockProps) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const suggestionKeys =
    CONTEXT_SUGGESTION_KEYS[nextElement] ?? CONTEXT_SUGGESTION_KEYS.view_pair;
  const suggestions = suggestionKeys.map((key) => t(key));
  const showDisambiguation =
    Boolean(evaluation?.uncertainSplit) &&
    (evaluation?.topCandidates?.length ?? 0) >= 2;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || isEvaluating) return;
    onSend(trimmed);
    setText("");
  }

  return (
    <div
      data-canvas-ui="true"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex flex-col items-center gap-2.5 px-4"
    >
      {/* Contextual 1-tap Visual Triggers + 0.75 Confidence Split Disambiguation */}
      <div className="pointer-events-auto flex max-w-3xl flex-wrap items-center justify-center gap-2">
        <AnimatePresence mode="wait">
          {isEvaluating ? (
            <motion.div
              key="busy"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="px-3 py-1"
            >
              <Shimmer>{t("talk.callingModel")}</Shimmer>
            </motion.div>
          ) : errorLine ? (
            <motion.div
              key="err"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="px-3 py-1 atelier-sm font-medium text-[var(--accent)]"
            >
              {errorLine}
            </motion.div>
          ) : (
            <motion.div
              key={nextElement + (showDisambiguation ? "-split" : "")}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-wrap items-center justify-center gap-2"
            >
              {statusLine ? (
                <span className="px-2 py-1 atelier-sm font-medium text-[var(--ink-muted)] tabular-nums">
                  {statusLine}
                  {evaluation ? ` · ${evaluation.latencyMs} ms` : ""}
                </span>
              ) : null}

              {showDisambiguation && evaluation ? (
                evaluation.topCandidates.map((cand) => (
                  <SuggestionAction
                    key={cand.preset}
                    label={t("talk.expandCandidate", {
                      label: presetLabels[cand.preset] ?? cand.preset,
                      pct: Math.round(cand.probability * 100),
                    })}
                    onClick={() => onPickPreset(cand.preset)}
                  />
                ))
              ) : (
                suggestions.map((item) => (
                  <SuggestionAction
                    key={item}
                    label={item}
                    onClick={() => onSend(item)}
                  />
                ))
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Sculptural Talk Pill */}
      <form
        onSubmit={handleSubmit}
        className="pointer-events-auto flex w-full max-w-xl items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)]/96 p-2 pl-3 backdrop-blur-md transition-[border-color,box-shadow] duration-150 focus-within:border-[var(--ink)]"
        style={{ boxShadow: "var(--shadow-float)" }}
      >
        <label
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          title={t("talk.uploadTitle")}
        >
          <input
            type="file"
            accept="image/*,.dxf"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onAttachFile(file);
              event.target.value = "";
            }}
          />
          <Paperclip className="size-4" aria-hidden="true" />
        </label>

        <input
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("talk.placeholder")}
          className="min-w-0 flex-1 border-none bg-transparent py-1.5 atelier-body text-[var(--ink)] outline-none placeholder:text-[var(--ink-muted)]"
        />

        <button
          type="submit"
          disabled={isEvaluating || !text.trim()}
          aria-label={t("tray.sendAria")}
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--ink)] text-white transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-95 disabled:opacity-35"
        >
          <ArrowUp className="size-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
