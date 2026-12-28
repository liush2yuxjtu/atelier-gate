import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Menu,
  Paperclip,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { useI18n, type MessageKey } from "../../lib/i18n";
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
  FixedPresetKind,
  GarmentPackage,
  LiningChoice,
  NecklineChoice,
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
  onUploadBackPhoto: (file: File) => void;
  onPickPreset: (preset: FixedPresetKind) => void;
}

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
  onUploadBackPhoto,
  onPickPreset,
}: BuilderTrayDockProps) {
  const { t } = useI18n();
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
      case "silhouette_stage":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["bodycon", "silhouette.bodycon"],
                ["skimming", "silhouette.skimming"],
                ["draped", "silhouette.draped"],
                ["architectural", "silhouette.architectural"],
              ] as Array<[SilhouetteChoice, MessageKey]>
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { silhouette: id, silhouetteConfirmed: true },
                      t("silhouette.triggerSwitch", { label }),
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
              );
            })}
          </div>
        );
      case "sleeve_armhole":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["sleeveless", "sleeve.style.sleeveless"],
                ["short_cap", "sleeve.style.short_cap"],
                ["three_quarter", "sleeve.style.three_quarter"],
                ["wrist_long", "sleeve.style.wrist_long"],
              ] as Array<[SleeveChoice, MessageKey]>
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { sleeveStyle: id, sleeveConfirmed: true },
                      t("sleeve.triggerStyle", { label }),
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
              );
            })}
          </div>
        );
      case "strap_shoulder":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["spaghetti", "strap.spaghetti"],
                ["halter_tie", "strap.halter_tie"],
                ["off_shoulder", "strap.off_shoulder"],
                ["strapless_grip", "strap.strapless_grip"],
              ] as Array<[StrapChoice, MessageKey]>
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { strapStyle: id, trimConfirmed: true },
                      t("strap.triggerSelect", { label }),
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
              );
            })}
          </div>
        );
      case "corset_shaping":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["none", "corset.none"],
                ["front_twin", "corset.front_twin"],
                ["full_boned", "corset.full_boned"],
                ["cup_darts", "corset.cup_darts"],
              ] as Array<[CorsetChoice, MessageKey]>
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { corsetBoning: id, silhouetteConfirmed: true },
                      t("corset.triggerSelect", { label }),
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
              );
            })}
          </div>
        );
      case "ruching_pleats":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["smooth", "ruching.style.smooth"],
                ["side_gather", "ruching.style.side_gather"],
                ["elastic_shirred", "ruching.style.elastic_shirred"],
                ["accordion_pleat", "ruching.style.accordion_pleat"],
              ] as Array<[RuchingChoice, MessageKey]>
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { ruchingStyle: id, trimConfirmed: true },
                      t("ruching.triggerStyle", { label }),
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
              );
            })}
          </div>
        );
      case "closure_studio":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["invisible_zip", "closure.invisible_zip"],
                ["lace_up", "closure.lace_up"],
                ["open_tie", "closure.open_tie"],
                ["pull_on", "closure.pull_on"],
              ] as Array<[ClosureChoice, MessageKey]>
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { closure: id, closureConfirmed: true },
                      t("closure.triggerClosure", { label }),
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
              );
            })}
          </div>
        );
      case "color_sampling":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["#16151a", "color.swatch.warmCharcoal"],
                ["#533d4e", "color.swatch.washedPlum"],
                ["#ead7a4", "color.swatch.butterCream"],
                ["#191a1c", "color.swatch.deepInk"],
              ] as Array<[string, MessageKey]>
            ).map(([hex, labelKey]) => {
              const label = t(labelKey);
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { baseColorHex: hex, baseColorName: label, colorConfirmed: true },
                      t("color.triggerLock", { label }),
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
              );
            })}
          </div>
        );
      case "hem_occlusion":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["visible_level", "hem.visible_level"],
                ["visible_curved", "hem.visible_curved"],
                ["tucked_estimate", "hem.tucked_estimate"],
                ["split_asymmetric", "hem.split_asymmetric"],
              ] as const
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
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
                      t("hem.triggerOcclusion", { label }),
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
              );
            })}
          </div>
        );
      case "surface_splicing":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["solid_uniform", "splicing.solid_uniform"],
                ["sheer_sleeves_opaque_body", "splicing.sheer_sleeves_opaque_body"],
                ["lace_yoke_trim", "splicing.lace_yoke_trim"],
                ["allover_placed_print", "splicing.allover_placed_print"],
              ] as const
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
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
                      t("splicing.triggerMode", { label }),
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
              );
            })}
          </div>
        );
      case "fabric_drape":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["full_lined", "fabric.lining.full_lined"],
                ["half_lined", "fabric.lining.half_lined"],
                ["unlined_sheer", "fabric.lining.unlined_sheer"],
              ] as Array<[LiningChoice, MessageKey]>
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { lining: id },
                      t("fabric.triggerLining"),
                    )
                  }
                  className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium transition-colors duration-150"
                  style={{
                    borderColor:
                      garment.lining === id ? "var(--ink)" : "var(--border)",
                    backgroundColor:
                      garment.lining === id ? "var(--ink)" : "var(--surface)",
                    color: garment.lining === id ? "#ffffff" : "var(--ink)",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        );
      case "landmark_pins":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["crew", "neckline.crew"],
                ["v_neck", "neckline.v_neck"],
                ["boat", "neckline.boat"],
                ["square", "neckline.square"],
                ["stand_collar", "neckline.stand_collar"],
              ] as Array<[NecklineChoice, MessageKey]>
            ).map(([id, labelKey]) => {
              const label = t(labelKey);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    onQuickPatch(
                      { neckline: id, trimConfirmed: true },
                      label,
                    )
                  }
                  className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium transition-colors duration-150"
                  style={{
                    borderColor:
                      garment.neckline === id ? "var(--ink)" : "var(--border)",
                    backgroundColor:
                      garment.neckline === id ? "var(--ink)" : "var(--surface)",
                    color: garment.neckline === id ? "#ffffff" : "var(--ink)",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        );
      case "dxf_frame":
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(["S", "M", "L"] as SizeBaseChoice[]).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() =>
                  onQuickPatch(
                    garment.garmentSpec?.schemaVersion === 2
                      ? {
                          sizeBase: size,
                          garmentSpec: {
                            ...garment.garmentSpec,
                            measurements: {
                              ...garment.garmentSpec.measurements,
                              baseSize: size,
                            },
                          },
                        }
                      : { sizeBase: size, patternConfirmed: true },
                    size,
                  )
                }
                className="cursor-pointer rounded-full border px-3.5 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor:
                    garment.sizeBase === size ? "var(--ink)" : "var(--border)",
                  backgroundColor:
                    garment.sizeBase === size ? "var(--ink)" : "var(--surface)",
                  color: garment.sizeBase === size ? "#ffffff" : "var(--ink)",
                }}
              >
                {size}
              </button>
            ))}
          </div>
        );
      default:
        if (!garment.backImage) {
          return (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) onUploadBackPhoto(file);
                    event.target.value = "";
                  }}
                />
                <Upload className="size-3.5" aria-hidden="true" />
                <span>{t("views.uploadBack")}</span>
              </label>
              <button
                type="button"
                onClick={onOpenImageHint}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-92"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>{t("views.aiFillBack")}</span>
              </button>
              <button
                type="button"
                onClick={() => onStepPreset("view_pair")}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-1.5 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span>{t("views.editSettings")}</span>
              </button>
            </div>
          );
        }
        return (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <SuggestionAction
              label={t("tray.confirmViews")}
              onClick={() =>
                onQuickPatch(
                  { viewsConfirmed: true },
                  t("tray.triggerViewsConfirmed"),
                )
              }
            />
          </div>
        );
    }
  }

  return (
    <div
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
            aria-label={t("tray.tourAria")}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="atelier-body font-semibold text-[var(--ink)]">
                {tourStep === 1 ? t("tray.tourTitle1") : t("tray.tourTitle2")}
              </h3>
              <span className="atelier-sm tabular-nums text-[var(--ink-muted)]">
                {tourStep}/2
              </span>
            </div>
            <p className="mt-1.5 mb-3 atelier-sm text-[var(--ink-muted)]">
              {tourStep === 1 ? t("tray.tourBody1") : t("tray.tourBody2")}
            </p>
            <div className="flex items-center justify-end gap-2">
              {tourStep === 1 ? (
                <button
                  type="button"
                  onClick={onTourNext}
                  className="cursor-pointer rounded-full bg-[var(--ink)] px-4 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
                >
                  {t("tray.tourNext")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onTourDismiss}
                  className="cursor-pointer rounded-full bg-[var(--ink)] px-4 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
                >
                  {t("tray.tourGotIt")}
                </button>
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Gumloop-style Floating AI Prompt Strip (toggleable across desktop and smartphone) */}
      <div
        data-canvas-ui="true"
        className={`pointer-events-auto mb-1 w-full max-w-xl flex-col items-center gap-1.5 md:mb-0 lg:max-w-[520px] xl:max-w-xl ${
          aiOpen ? "flex" : "hidden"
        }`}
      >
        <div className="flex flex-wrap items-center justify-center gap-2">
          {isEvaluating ? (
            <Shimmer>{t("tray.evaluating")}</Shimmer>
          ) : errorLine ? (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface)]/92 px-3 py-1 shadow-xs backdrop-blur-md atelier-sm font-medium text-[var(--accent)]">
              {errorLine}
            </span>
          ) : (
            <>
              {statusLine ? (
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface)]/92 px-3 py-1 shadow-xs backdrop-blur-md atelier-sm font-medium text-[var(--ink-muted)] tabular-nums">
                  {statusLine}
                </span>
              ) : null}
              {imageHint &&
              !(activePreset === "view_pair" && imageHint.kind === "missing_input") ? (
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
            title={t("tray.uploadTitle")}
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
            placeholder={t("tray.placeholder")}
            className="min-w-0 flex-1 border-none bg-transparent py-1 atelier-body text-[var(--ink)] outline-none placeholder:text-[var(--ink-muted)]"
          />

          <button
            type="submit"
            disabled={isEvaluating || !text.trim()}
            aria-label={t("tray.sendAria")}
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--ink)] text-white transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-95 disabled:opacity-35"
          >
            <ArrowUp className="size-4" aria-hidden="true" />
          </button>
        </form>
      </div>

      {/* Nike-style Bottom Sculptural Builder Tray (Visible by default on smartphone; hidden by default on desktop/Mac unless toggled) */}
      <div
        data-canvas-ui="true"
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
              aria-label={collapsed ? t("tray.expandAria") : t("tray.collapseAria")}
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
              <span className="hidden sm:inline">{t("tray.askAi")}</span>
            </button>
          </div>

          {/* Nike Center Part Stepper: <- Part X/10 -> */}
          <div className="flex items-center gap-3 sm:gap-5">
            <button
              type="button"
              onClick={() => stepBy(-1)}
              aria-label={t("tray.prevPartAria")}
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
              aria-label={t("tray.nextPartAria")}
              className="flex size-8 cursor-pointer items-center justify-center rounded-full text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
            >
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          {/* Right: Gumloop Progress + Nike Menu Pill */}
          <div className="flex items-center gap-2">
            <span className="hidden atelier-sm font-medium tabular-nums text-[var(--ink-muted)] md:inline">
              {t("tray.progress", { passed: passedCount })}
            </span>
            <button
              type="button"
              onClick={onOpenCatalog}
              aria-label={t("tray.openCatalogAria")}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] sm:px-3"
            >
              <Menu className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t("tray.menu")}</span>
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
