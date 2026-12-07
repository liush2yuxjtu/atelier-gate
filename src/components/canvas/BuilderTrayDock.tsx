import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Menu,
  Paperclip,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";
import {
  tourPhaseToStepNumber,
  type AiStripPhase,
  type BuilderTrayPhase,
  type GuidedTourPhase,
} from "../../lib/machines";
import type {
  ClosureChoice,
  CorsetChoice,
  ElementKind,
  EvaluationResponse,
  FabricChoice,
  FixedPresetKind,
  GarmentPackage,
  RuchingChoice,
  SilhouetteChoice,
  SizeBaseChoice,
  SleeveChoice,
  StrapChoice,
} from "../../lib/types";
import { Shimmer, SuggestionAction } from "../ai-elements";

interface BuilderTrayDockProps {
  activePreset: FixedPresetKind;
  presetOrder: FixedPresetKind[];
  presetLabels: Record<FixedPresetKind, string>;
  garment: GarmentPackage;
  passedCount: number;
  isEvaluating: boolean;
  evaluation: EvaluationResponse | null;
  statusLine: string | null;
  errorLine: string | null;
  nextElement: Exclude<ElementKind, "source_board">;
  desktopTrayPhase: BuilderTrayPhase;
  aiStripPhase: AiStripPhase;
  tourPhase: GuidedTourPhase;
  imageHint: { kind: "missing_input" | "ready_finalize"; label: string } | null;
  onOpenImageHint: () => void;
  onToggleTrayCollapse: () => void;
  onToggleAiStrip: () => void;
  onTourNext: () => void;
  onTourDismiss: () => void;
  onStepPreset: (nextPreset: FixedPresetKind) => void;
  onOpenCatalog: () => void;
  onQuickPatch: (patch: Partial<GarmentPackage>, label: string) => void;
  onSend: (message: string) => void;
  onAttachFile: (file: File) => void;
  onPickPreset: (preset: FixedPresetKind) => void;
}

const FABRIC_DOTS: Array<{ id: FabricChoice; label: string; color: string }> = [
  { id: "satin", label: "液态真丝缎", color: "#2d3038" },
  { id: "jersey", label: "弹力平纹针织", color: "#4e5660" },
  { id: "twill", label: "挺括斜纹梭织", color: "#dfd6c2" },
  { id: "lace_mesh", label: "蕾丝弹力网纱", color: "#d5ae72" },
  { id: "heavy_knit", label: "厚实肌理针织", color: "#685a50" },
];

export function BuilderTrayDock({
  activePreset,
  presetOrder,
  presetLabels,
  garment,
  passedCount,
  isEvaluating,
  evaluation,
  statusLine,
  errorLine,
  desktopTrayPhase,
  aiStripPhase,
  tourPhase,
  imageHint,
  onOpenImageHint,
  onToggleTrayCollapse,
  onToggleAiStrip,
  onTourNext,
  onTourDismiss,
  onStepPreset,
  onOpenCatalog,
  onQuickPatch,
  onSend,
  onAttachFile,
  onPickPreset,
}: BuilderTrayDockProps) {
  const [text, setText] = useState("");
  const desktopTrayOpen = desktopTrayPhase !== "closed";
  const collapsed = desktopTrayPhase === "collapsed";
  const aiOpen = aiStripPhase === "open";
  const tourStep = tourPhaseToStepNumber(tourPhase);

  const currentIdx = Math.max(0, presetOrder.indexOf(activePreset));
  const totalPresets = presetOrder.length;

  function stepBy(delta: number) {
    const nextIdx = (currentIdx + delta + totalPresets) % totalPresets;
    onStepPreset(presetOrder[nextIdx]);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || isEvaluating) return;
    onSend(trimmed);
    setText("");
  }

  const showDisambiguation =
    Boolean(evaluation?.uncertainSplit) &&
    (evaluation?.topCandidates?.length ?? 0) >= 2;

  function renderQuickTrayControls() {
    switch (activePreset) {
      case "fabric_drape":
        return (
          <div className="flex flex-wrap items-center justify-center gap-3">
            {FABRIC_DOTS.map((dot) => {
              const selected = garment.fabric === dot.id;
              return (
                <button
                  key={dot.id}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { fabric: dot.id, fabricConfirmed: true },
                      `面料切换为${dot.label}`,
                    )
                  }
                  title={dot.label}
                  aria-label={dot.label}
                  className="group flex cursor-pointer items-center gap-2 rounded-full border bg-transparent px-2.5 py-1 transition-colors duration-150"
                  style={{
                    borderColor: selected ? "var(--ink)" : "transparent",
                  }}
                >
                  <span
                    className="size-6 rounded-full border border-black/15 shadow-inner transition-transform duration-150 group-hover:scale-110"
                    style={{ backgroundColor: dot.color }}
                  />
                  {selected ? (
                    <span className="atelier-sm font-semibold text-[var(--ink)]">
                      {dot.label}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        );
      case "silhouette_stage":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["bodycon", "贴身塑形"],
                ["skimming", "微松顺身"],
                ["draped", "垂坠流动"],
                ["architectural", "雕塑廓形"],
              ] as Array<[SilhouetteChoice, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    { silhouette: id, silhouetteConfirmed: true },
                    `廓形切换为${label}`,
                  )
                }
                className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.silhouette === id ? "var(--ink)" : "var(--border)",
                  backgroundColor:
                    garment.silhouette === id ? "var(--ink)" : "var(--surface)",
                  color: garment.silhouette === id ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        );
      case "sleeve_armhole":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["sleeveless", "无袖"],
                ["short_cap", "短袖"],
                ["three_quarter", "七分袖"],
                ["wrist_long", "贴腕长袖"],
              ] as Array<[SleeveChoice, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    { sleeveStyle: id, silhouetteConfirmed: true },
                    `袖型选择${label}`,
                  )
                }
                className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.sleeveStyle === id ? "var(--ink)" : "var(--border)",
                  backgroundColor:
                    garment.sleeveStyle === id ? "var(--ink)" : "var(--surface)",
                  color: garment.sleeveStyle === id ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        );
      case "strap_shoulder":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["spaghetti", "细肩带"],
                ["halter_tie", "挂脖系带"],
                ["off_shoulder", "一字露肩"],
                ["strapless_grip", "抹胸防滑"],
              ] as Array<[StrapChoice, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    { strapStyle: id, trimConfirmed: true },
                    `肩部锚点选择${label}`,
                  )
                }
                className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.strapStyle === id ? "var(--ink)" : "var(--border)",
                  backgroundColor:
                    garment.strapStyle === id ? "var(--ink)" : "var(--surface)",
                  color: garment.strapStyle === id ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        );
      case "corset_shaping":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["none", "自然无骨"],
                ["front_twin", "前片双骨"],
                ["full_boned", "全周鱼骨"],
                ["cup_darts", "立体胸杯省"],
              ] as Array<[CorsetChoice, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    { corsetBoning: id, silhouetteConfirmed: true },
                    `束身塑形选择${label}`,
                  )
                }
                className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.corsetBoning === id ? "var(--ink)" : "var(--border)",
                  backgroundColor:
                    garment.corsetBoning === id ? "var(--ink)" : "var(--surface)",
                  color: garment.corsetBoning === id ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        );
      case "ruching_pleats":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["smooth", "净面无褶"],
                ["side_gather", "腰侧抽褶"],
                ["elastic_shirred", "橡筋缩褶"],
                ["accordion_pleat", "风琴压褶"],
              ] as Array<[RuchingChoice, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    { ruchingStyle: id, trimConfirmed: true },
                    `褶皱工艺选择${label}`,
                  )
                }
                className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.ruchingStyle === id ? "var(--ink)" : "var(--border)",
                  backgroundColor:
                    garment.ruchingStyle === id ? "var(--ink)" : "var(--surface)",
                  color: garment.ruchingStyle === id ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        );
      case "closure_studio":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["invisible_zip", "后中隐形拉链"],
                ["lace_up", "束身绑带"],
                ["open_tie", "露背系带"],
                ["pull_on", "高弹套穿"],
              ] as Array<[ClosureChoice, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    { closure: id, closureConfirmed: true },
                    `穿脱方式选择${label}`,
                  )
                }
                className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.closure === id ? "var(--ink)" : "var(--border)",
                  backgroundColor:
                    garment.closure === id ? "var(--ink)" : "var(--surface)",
                  color: garment.closure === id ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        );
      case "dxf_frame":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(["US 0", "US 4", "US 8", "M / US 10"] as SizeBaseChoice[]).map(
              (sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { sizeBase: sz, patternConfirmed: true },
                      `基码锁定 ${sz}`,
                    )
                  }
                  className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium tabular-nums transition-colors duration-150"
                  style={{
                    borderColor:
                      garment.sizeBase === sz ? "var(--ink)" : "var(--border)",
                    backgroundColor:
                      garment.sizeBase === sz ? "var(--ink)" : "var(--surface)",
                    color: garment.sizeBase === sz ? "#ffffff" : "var(--ink)",
                  }}
                >
                  {sz}
                </button>
              ),
            )}
          </div>
        );
      case "color_sampling":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["#16151a", "暖炭黑"],
                ["#533d4e", "暗紫水洗"],
                ["#ead7a4", "奶油浅黄"],
                ["#191a1c", "深墨黑"],
              ] as const
            ).map(([hex, label]) => (
              <button
                key={hex}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    { baseColorHex: hex, baseColorName: label, colorConfirmed: true },
                    `基准取色锁定 ${label}`,
                  )
                }
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.baseColorHex.toLowerCase() === hex
                      ? "var(--ink)"
                      : "var(--border)",
                  backgroundColor: "var(--surface)",
                  color: "var(--ink)",
                }}
              >
                <span
                  className="size-4 rounded-full border border-black/15"
                  style={{ backgroundColor: hex }}
                />
                <span>{label}</span>
              </button>
            ))}
          </div>
        );
      case "hem_occlusion":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["visible_level", "平齐自然摆"],
                ["visible_curved", "微弧前后摆"],
                ["tucked_estimate", "遮挡高胯估算"],
                ["split_asymmetric", "开衩非对称摆"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    {
                      hemOcclusion: id,
                      silhouette: garment.silhouette ?? "skimming",
                      silhouetteConfirmed: true,
                    },
                    `下摆规则设为${label}`,
                  )
                }
                className="cursor-pointer rounded-full border px-3.5 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.hemOcclusion === id ? "var(--ink)" : "var(--border)",
                  backgroundColor:
                    garment.hemOcclusion === id ? "var(--ink)" : "var(--surface)",
                  color: garment.hemOcclusion === id ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        );
      case "surface_splicing":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["solid_uniform", "通身纯色"],
                ["sheer_sleeves_opaque_body", "网纱拼袖"],
                ["lace_yoke_trim", "蕾丝拼肩"],
                ["allover_placed_print", "定位满印"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    {
                      surfaceSplicing: id,
                      fabric: garment.fabric ?? "jersey",
                      fabricConfirmed: true,
                    },
                    `拼料分区设为${label}`,
                  )
                }
                className="cursor-pointer rounded-full border px-3.5 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.surfaceSplicing === id ? "var(--ink)" : "var(--border)",
                  backgroundColor:
                    garment.surfaceSplicing === id ? "var(--ink)" : "var(--surface)",
                  color: garment.surfaceSplicing === id ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        );
      default:
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <SuggestionAction
              label={garment.backImage ? "确认正背视图" : "补齐同款背面图"}
              onClick={() =>
                garment.backImage
                  ? onQuickPatch({ viewsConfirmed: true }, "确认正背视图完整")
                  : onSend("补齐同款背面图")
              }
            />
            <SuggestionAction
              label="背面做露背系带"
              onClick={() => onSend("背面做露背系带")}
            />
          </div>
        );
    }
  }

  return (
    <div
      data-canvas-ui="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center px-3 pb-3 sm:px-5 sm:pb-4"
    >
      {/* Nike-style Floating Guided Tour Popover (1/2 -> 2/2 + 知道了) */}
      <AnimatePresence>
        {tourStep > 0 ? (
          <motion.div
            key={`tour-${tourStep}`}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-auto mb-3 w-full max-w-sm self-end rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:mr-24"
            style={{ boxShadow: "var(--shadow-float)" }}
            role="dialog"
            aria-label="操作导览"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="atelier-body font-semibold text-[var(--ink)]">
                {tourStep === 1 ? "部位步进托盘" : "AI 实时核验画布"}
              </h3>
              <span className="atelier-sm tabular-nums text-[var(--ink-muted)]">
                {tourStep}/2
              </span>
            </div>
            <p className="mt-1.5 mb-3 atelier-sm text-[var(--ink-muted)]">
              {tourStep === 1
                ? "左右切换部位卡，向下收起托盘。"
                : "输入改款意图，自动展开对应卡。"}
            </p>
            <div className="flex items-center justify-end gap-2">
              {tourStep === 1 ? (
                <button
                  type="button"
                  onClick={onTourNext}
                  className="cursor-pointer rounded-full bg-[var(--ink)] px-4 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
                >
                  下一步
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onTourDismiss}
                  className="cursor-pointer rounded-full bg-[var(--ink)] px-4 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
                >
                  知道了
                </button>
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Gumloop-style Floating AI Prompt Strip (always visible on desktop; toggleable on smartphone) */}
      <div
        className={`pointer-events-auto mb-1 flex w-full max-w-2xl flex-col items-center gap-1.5 md:mb-0 ${
          aiOpen ? "flex" : "hidden md:flex"
        }`}
      >
        <div className="flex flex-wrap items-center justify-center gap-2">
          {isEvaluating ? (
            <Shimmer>评审中...</Shimmer>
          ) : errorLine ? (
            <span className="atelier-sm font-medium text-[var(--accent)]">
              {errorLine}
            </span>
          ) : (
            <>
              {statusLine ? (
                <span className="atelier-sm font-medium text-[var(--ink-muted)] tabular-nums">
                  {statusLine}
                  {evaluation ? ` · ${evaluation.latencyMs} ms` : ""}
                </span>
              ) : null}
              {imageHint ? (
                <button
                  type="button"
                  data-image-hint-trigger={imageHint.kind}
                  onClick={onOpenImageHint}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 atelier-sm font-medium transition-colors duration-150 hover:opacity-90"
                  style={
                    imageHint.kind === "missing_input"
                      ? {
                          borderColor: "var(--accent)",
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }
                      : {
                          borderColor: "var(--pass)",
                          backgroundColor: "var(--pass-soft)",
                          color: "var(--pass)",
                        }
                  }
                >
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  <span>{imageHint.label}</span>
                </button>
              ) : null}
              {showDisambiguation && evaluation
                ? evaluation.topCandidates.map((cand) => (
                    <SuggestionAction
                      key={cand.preset}
                      label={`${presetLabels[cand.preset] ?? cand.preset} (${Math.round(cand.probability * 100)}%)`}
                      onClick={() => onPickPreset(cand.preset)}
                    />
                  ))
                : null}
            </>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex w-full max-w-xl items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)]/96 p-1.5 pl-2.5 backdrop-blur-md transition-[border-color] duration-150 focus-within:border-[var(--ink)]"
          style={{ boxShadow: "var(--shadow-float)" }}
        >
          <label
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            title="上传图片或 DXF"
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
            placeholder="输入改款意图，如：后背绑带、换真丝缎"
            className="min-w-0 flex-1 border-none bg-transparent py-1 atelier-body text-[var(--ink)] outline-none placeholder:text-[var(--ink-muted)]"
          />

          <button
            type="submit"
            disabled={isEvaluating || !text.trim()}
            aria-label="发送给核验模型"
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--ink)] text-white transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-95 disabled:opacity-35"
          >
            <ArrowUp className="size-4" aria-hidden="true" />
          </button>
        </form>
      </div>

      {/* Nike-style Bottom Sculptural Builder Tray (Visible by default on smartphone; hidden by default on desktop/Mac unless toggled) */}
      <div
        data-builder-tray="true"
        className={`pointer-events-auto mt-2 w-full max-w-3xl rounded-[22px] border border-[var(--border)] bg-[var(--surface)]/96 px-3.5 py-2.5 backdrop-blur-md sm:px-5 ${
          desktopTrayOpen ? "block" : "block md:hidden"
        }`}
        style={{ boxShadow: "var(--shadow-float)" }}
      >
        {/* Top Row: Collapse + Ask AI | <- Active Part X/10 -> | Progress + Menu */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleTrayCollapse}
              aria-label={collapsed ? "展开部位托盘" : "折叠部位托盘"}
              className="flex size-8 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
            >
              {collapsed ? (
                <ChevronUp className="size-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleAiStrip}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 atelier-sm font-medium transition-colors duration-150"
              style={{
                borderColor: aiOpen ? "var(--accent)" : "var(--border)",
                backgroundColor: aiOpen ? "var(--accent-soft)" : "var(--surface)",
                color: aiOpen ? "var(--accent)" : "var(--ink)",
              }}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">问 AI 核验</span>
            </button>
          </div>

          {/* Nike Center Part Stepper: <- Part X/10 -> */}
          <div className="flex items-center gap-3 sm:gap-5">
            <button
              type="button"
              onClick={() => stepBy(-1)}
              aria-label="上一个核验部位"
              className="flex size-8 cursor-pointer items-center justify-center rounded-full text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
            </button>

            <div className="flex items-baseline gap-2 whitespace-nowrap">
              <span className="atelier-body font-semibold text-[var(--ink)]">
                {presetLabels[activePreset]}
              </span>
              <span className="atelier-sm tabular-nums text-[var(--ink-muted)]">
                {currentIdx + 1}/{totalPresets}
              </span>
            </div>

            <button
              type="button"
              onClick={() => stepBy(1)}
              aria-label="下一个核验部位"
              className="flex size-8 cursor-pointer items-center justify-center rounded-full text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
            >
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          {/* Right: Gumloop Progress + Nike Menu Pill */}
          <div className="flex items-center gap-2">
            <span className="hidden atelier-sm font-medium tabular-nums text-[var(--ink-muted)] md:inline">
              进度 {passedCount}/8
            </span>
            <button
              type="button"
              onClick={onOpenCatalog}
              aria-label="打开预存卡菜单"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] sm:px-3"
            >
              <Menu className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">菜单</span>
            </button>
          </div>
        </div>

        {/* Expanded Quick Swatch / Option Row (Nike By You Builder Tray style) */}
        <AnimatePresence initial={false}>
          {!collapsed ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden"
            >
              <div className="mt-2.5 border-t border-[var(--border)] pt-2.5">
                {renderQuickTrayControls()}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
