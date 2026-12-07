import { ArrowUp, Paperclip } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";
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

const CONTEXT_SUGGESTIONS: Record<
  Exclude<ElementKind, "source_board">,
  string[]
> = {
  view_pair: ["补齐同款背面图", "背面做露背系带"],
  color_sampling: ["锁定暗紫水洗主色", "剔除高光按中位取色"],
  silhouette_stage: ["贴身塑形廓形", "垂坠流动感"],
  hem_occlusion: ["下摆被裤腰遮挡按高胯估算", "前后微弧下摆"],
  sleeve_armhole: ["贴腕长袖加抬臂余量", "改无袖款式"],
  strap_shoulder: ["一字露肩加防滑锚点", "挂脖系带固定"],
  fabric_drape: ["液态真丝缎面料", "高弹力平纹针织"],
  surface_splicing: ["袖子做透视网纱拼接", "通身纯色无印花"],
  closure_studio: ["后中隐形拉链", "后背束身绑带"],
  landmark_pins: ["柔方领配蕾丝边", "船领加抽褶结饰"],
  corset_shaping: ["全周鱼骨收腰", "立体胸杯省道"],
  ruching_pleats: ["腰侧细密抽褶", "风琴压褶下摆"],
  dxf_frame: ["基码锁定 M / US 10", "基码用 US 0"],
  image_approval: ["生成整体定版签核图", "生成领口肩带特写签核图"],
  ready_seal: ["全部复核一次", "换用挺括斜纹重新核验"],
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
  const [text, setText] = useState("");
  const suggestions = CONTEXT_SUGGESTIONS[nextElement] ?? CONTEXT_SUGGESTIONS.view_pair;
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
              <Shimmer>正在调用判定模型...</Shimmer>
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
                    label={`展开 ${presetLabels[cand.preset] ?? cand.preset} (${Math.round(cand.probability * 100)}%)`}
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
          title="上传参考图或 DXF"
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
          placeholder="直接说款式意图，例如：长袖防穿模 / 后背绑带 + 液态真丝缎"
          className="min-w-0 flex-1 border-none bg-transparent py-1.5 atelier-body text-[var(--ink)] outline-none placeholder:text-[var(--ink-muted)]"
        />

        <button
          type="submit"
          disabled={isEvaluating || !text.trim()}
          aria-label="发送给核验模型"
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--ink)] text-white transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-95 disabled:opacity-35"
        >
          <ArrowUp className="size-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
