import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { Check, GripHorizontal, Layers, Pipette, Scissors } from "lucide-react";
import { motion } from "motion/react";
import {
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { resolveOptionHintVisual } from "../../lib/optionHints";
import type {
  GarmentPackage,
  HemFinishChoice,
  HemOcclusionChoice,
  NodeHintProps,
  SurfaceFinishChoice,
  SurfaceSplicingChoice,
} from "../../lib/types";
import {
  FieldHintBanner,
  OptionHintBar,
  OptionHintProb,
} from "./OptionHintPrimitives";

interface NodeCommonProps extends NodeHintProps {
  garment: GarmentPackage;
  probability: number;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
  onConfirm: (patch: Partial<GarmentPackage>, triggerLabel: string) => void;
}

function AppendedNodeHeader({
  title,
  probability,
  icon,
  dragHandleProps,
}: {
  title: string;
  probability: number;
  icon: React.JSX.Element;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
}) {
  const passed = probability >= 0.72;
  return (
    <div
      {...dragHandleProps}
      className="flex cursor-grab items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5 active:cursor-grabbing"
    >
      <div className="flex min-w-0 items-center gap-2">
        {icon}
        <h3 className="atelier-heading truncate">{title}</h3>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        <span
          className="atelier-sm font-semibold tabular-nums"
          style={{ color: passed ? "var(--pass)" : "var(--accent)" }}
        >
          {Math.round(probability * 100)}%
        </span>
        <GripHorizontal
          className="size-4 text-[var(--ink-muted)]"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Appended Fixed Bucket #11:
   Direct On-Photo Click Eyedropper + Swatches + Contrast + Surface Luster
------------------------------------------------------------------ */
const COLOR_SWATCHES: Array<{ hex: string; nameKey: MessageKey }> = [
  { hex: "#16151a", nameKey: "color.swatch.warmCharcoal" },
  { hex: "#533d4e", nameKey: "color.swatch.washedPlum" },
  { hex: "#191a1c", nameKey: "color.swatch.deepInk" },
  { hex: "#ead7a4", nameKey: "color.swatch.butterCream" },
  { hex: "#c88d55", nameKey: "color.swatch.honeyCaramel" },
  { hex: "#e5b8c2", nameKey: "color.swatch.blushLace" },
  { hex: "#4a4e54", nameKey: "color.swatch.charcoalKnit" },
  { hex: "#1f5f72", nameKey: "color.swatch.deepPeacock" },
];

const FINISH_OPTS: Array<{ id: SurfaceFinishChoice; labelKey: MessageKey }> = [
  { id: "matte", labelKey: "color.finish.matte" },
  { id: "soft_sheen", labelKey: "color.finish.soft_sheen" },
  { id: "glossy_satin", labelKey: "color.finish.glossy_satin" },
  { id: "washed_vintage", labelKey: "color.finish.washed_vintage" },
];

function hexToRgbLabel(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "RGB(22,21,26)";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `RGB(${r},${g},${b})`;
}

export function ColorSamplingNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
  optionHints,
  showHints = true,
  isEvaluatingHints = false,
}: NodeCommonProps) {
  const { t, displayColorName } = useI18n();
  const hex = garment.baseColorHex || "#16151a";
  const name = displayColorName(
    garment.baseColorName,
    "color.swatch.warmCharcoal",
  );
  const finish = garment.surfaceFinish ?? "matte";
  const finishConfirmedValue = garment.colorConfirmed ? finish : null;
  const finishHint = optionHints?.surfaceFinish;
  const labelForFinish = (val: string) => {
    const found = FINISH_OPTS.find((f) => f.id === val);
    return found ? t(found.labelKey) : val;
  };
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [pickPoint, setPickPoint] = useState<{ x: number; y: number } | null>(
    null,
  );

  function handleEyedropperClick(e: ReactMouseEvent<HTMLDivElement>) {
    const img = imgRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) return;
    const rect = img.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setPickPoint({ x: rx * 100, y: ry * 100 });

    try {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      // Match object-cover object-top mapping so sampled pixel equals visible click point
      const imgAspect = img.naturalWidth / img.naturalHeight;
      const boxAspect = rect.width / rect.height;
      let sx = 0;
      let sy = 0;
      if (imgAspect > boxAspect) {
        const visibleW = img.naturalHeight * boxAspect;
        const cropX = (img.naturalWidth - visibleW) / 2;
        sx = Math.round(cropX + rx * visibleW);
        sy = Math.round(ry * img.naturalHeight);
      } else {
        const visibleH = img.naturalWidth / boxAspect;
        sx = Math.round(rx * img.naturalWidth);
        sy = Math.round(ry * visibleH);
      }
      const px = Math.max(0, Math.min(img.naturalWidth - 1, sx));
      const py = Math.max(0, Math.min(img.naturalHeight - 1, sy));
      const data = ctx.getImageData(px, py, 1, 1).data;
      const sampledHex = `#${[data[0], data[1], data[2]]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("")}`;
      onConfirm(
        {
          baseColorHex: sampledHex,
          baseColorName: t("project.eyedropperColor"),
          colorConfirmed: true,
        },
        t("color.triggerEyedropper", { hex: sampledHex.toUpperCase() }),
      );
    } catch {
      // Fallback safely if tainted
    }
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <AppendedNodeHeader
        title={t("card.color_sampling")}
        probability={probability}
        icon={<Pipette className="size-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />}
        dragHandleProps={dragHandleProps}
      />

      {/* Interactive On-Photo Click Eyedropper */}
      {garment.frontImage ? (
        <div
          role="button"
          tabIndex={0}
          aria-label={t("color.eyedropperAria")}
          onClick={handleEyedropperClick}
          className="group relative aspect-[4/3] w-full cursor-crosshair overflow-hidden bg-[var(--surface-subtle)]"
        >
          <img
            ref={imgRef}
            src={garment.frontImage}
            crossOrigin="anonymous"
            alt={t("color.eyedropperAlt")}
            className="h-full w-full object-cover object-top"
            draggable={false}
          />
          <span className="pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)]/90 px-2.5 py-1 atelier-sm font-medium text-[var(--ink)] backdrop-blur-xs">
            <Pipette className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>{t("color.eyedropperBadge")}</span>
          </span>
          {pickPoint ? (
            <span
              className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
              style={{
                left: `${pickPoint.x}%`,
                top: `${pickPoint.y}%`,
                backgroundColor: hex,
              }}
            />
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
          <label className="relative flex size-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-black/15 shadow-inner">
            <input
              type="color"
              value={hex}
              aria-label={t("color.primaryPickerAria")}
              onChange={(e) =>
                onConfirm(
                  {
                    baseColorHex: e.target.value,
                    baseColorName: t("project.customColor"),
                    colorConfirmed: true,
                  },
                  t("color.triggerPrimary", { hex: e.target.value.toUpperCase() }),
                )
              }
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <span className="block size-full" style={{ backgroundColor: hex }} />
          </label>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="truncate atelier-sm font-semibold text-[var(--ink)]">
              {name}
            </div>
            <div className="atelier-sm tabular-nums text-[var(--ink-muted)]">
              {hex.toUpperCase()} · {hexToRgbLabel(hex)}
            </div>
          </div>

          {/* Contrast Secondary Color Picker */}
          <label
            title={t("color.secondaryTitle")}
            className="relative flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 atelier-sm font-medium text-[var(--ink)]"
          >
            <input
              type="color"
              value={garment.secondaryColorHex || "#ffffff"}
              aria-label={t("color.secondaryPickerAria")}
              onChange={(e) =>
                onConfirm(
                  {
                    secondaryColorHex: e.target.value,
                    secondaryColorName: t("project.contrastTrimColor"),
                    colorConfirmed: true,
                  },
                  t("color.triggerSecondary", { hex: e.target.value.toUpperCase() }),
                )
              }
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <span
              className="size-4 rounded-full border border-black/15"
              style={{
                backgroundColor: garment.secondaryColorHex || "transparent",
              }}
            />
            <span>
              {garment.secondaryColorHex
                ? t("color.contrastActive")
                : t("color.addContrast")}
            </span>
          </label>
        </div>

        {/* Surface Luster */}
        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={finishHint}
            confirmedValue={finishConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForFinish}
          />
          <SegmentedControl
            value={finish}
            data-confirmed={garment.colorConfirmed ? "true" : "false"}
            onValueChange={(value) => {
              if (!value) return;
              const opt = FINISH_OPTS.find((f) => f.id === value);
              onConfirm(
                {
                  surfaceFinish: value as SurfaceFinishChoice,
                  colorConfirmed: true,
                },
                t("color.triggerFinish", { label: opt ? t(opt.labelKey) : value }),
              );
            }}
            className="ui-segmented luna-seg w-full justify-between"
          >
            <SegmentedControlIndicator className="ui-segmented-indicator" />
            {FINISH_OPTS.map((opt) => {
              const visual = resolveOptionHintVisual(
                finishHint,
                opt.id,
                finishConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              const selected = finishConfirmedValue === opt.id;
              return (
                <SegmentedControlItem
                  key={opt.id}
                  value={opt.id}
                  data-hint={visual.dataHint}
                  data-selected={selected ? "true" : undefined}
                  onClick={() => {
                    if (!garment.colorConfirmed && opt.id === finish) {
                      onConfirm(
                        {
                          surfaceFinish: opt.id,
                          colorConfirmed: true,
                        },
                        t("color.triggerFinish", { label: t(opt.labelKey) }),
                      );
                    }
                  }}
                  className="ui-segmented-item luna-seg-item flex-1 text-center"
                >
                  <span>{t(opt.labelKey)}</span>
                  <OptionHintProb visual={visual} />
                  <OptionHintBar
                    barWidthPct={visual.barWidthPct}
                    isLoading={isEvaluatingHints && showHints}
                  />
                </SegmentedControlItem>
              );
            })}
          </SegmentedControl>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {COLOR_SWATCHES.map((sw) => {
            const selected = hex.toLowerCase() === sw.hex.toLowerCase();
            const swatchLabel = t(sw.nameKey);
            return (
              <button
                key={sw.hex}
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      baseColorHex: sw.hex,
                      baseColorName: swatchLabel,
                      colorConfirmed: true,
                    },
                    t("color.triggerSwatch", { label: swatchLabel }),
                  )
                }
                className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border px-1.5 py-1.5 transition-colors duration-150"
                style={{
                  borderColor: selected ? "var(--ink)" : "var(--border)",
                  backgroundColor: selected
                    ? "var(--surface-subtle)"
                    : "var(--surface)",
                }}
              >
                <span
                  className="size-5 rounded-full border border-black/15"
                  style={{ backgroundColor: sw.hex }}
                />
                <span className="truncate atelier-sm font-medium text-[var(--ink)]">
                  {swatchLabel}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() =>
            onConfirm(
              {
                baseColorHex: hex,
                baseColorName: name,
                colorConfirmed: true,
              },
              t("color.triggerLock", { label: name }),
            )
          }
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Check className="size-3.5" aria-hidden="true" />
          <span>{t("color.lockButton")}</span>
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Appended Fixed Bucket #12:
   Hem Shape, Occlusion Boundary & Hem Finish
------------------------------------------------------------------ */
const HEM_OPTIONS: Array<{
  id: HemOcclusionChoice;
  labelKey: MessageKey;
  pathD: string;
}> = [
  {
    id: "visible_level",
    labelKey: "hem.visible_level",
    pathD: "M 54 26 L 146 26 L 152 94 L 48 94 Z",
  },
  {
    id: "visible_curved",
    labelKey: "hem.visible_curved",
    pathD: "M 54 26 L 146 26 L 152 84 Q 100 104 48 84 Z",
  },
  {
    id: "tucked_estimate",
    labelKey: "hem.tucked_estimate",
    pathD: "M 54 26 L 146 26 L 150 92 L 50 92 Z",
  },
  {
    id: "split_asymmetric",
    labelKey: "hem.split_asymmetric",
    pathD: "M 54 26 L 146 26 L 154 98 L 138 78 L 134 94 L 48 86 Z",
  },
];

const HEM_FINISHES: Array<{ id: HemFinishChoice; labelKey: MessageKey }> = [
  { id: "twin_needle", labelKey: "hem.finish.twin_needle" },
  { id: "rib_band", labelKey: "hem.finish.rib_band" },
  { id: "drawcord_hem", labelKey: "hem.finish.drawcord_hem" },
  { id: "blind_rolled", labelKey: "hem.finish.blind_rolled" },
];

export function HemOcclusionNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
  optionHints,
  showHints = true,
  isEvaluatingHints = false,
}: NodeCommonProps) {
  const { t } = useI18n();
  const active =
    HEM_OPTIONS.find((o) => o.id === garment.hemOcclusion) ?? HEM_OPTIONS[0];
  const isTucked = active.id === "tucked_estimate";
  const hemConfirmedValue = garment.silhouetteConfirmed ? active.id : null;
  const hemFinCurrent = garment.hemFinish ?? "twin_needle";
  const hemFinConfirmedValue = garment.silhouetteConfirmed ? hemFinCurrent : null;
  const hemHint = optionHints?.hemOcclusion;
  const hemFinHint = optionHints?.hemFinish;
  const labelForHem = (val: string) => {
    const found = HEM_OPTIONS.find((o) => o.id === val);
    return found ? t(found.labelKey) : val;
  };
  const labelForHemFin = (val: string) => {
    const found = HEM_FINISHES.find((h) => h.id === val);
    return found ? t(found.labelKey) : val;
  };

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <AppendedNodeHeader
        title={t("card.hem_occlusion")}
        probability={probability}
        icon={<Scissors className="size-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />}
        dragHandleProps={dragHandleProps}
      />

      <div className="flex flex-col gap-3.5 p-4">
        <div className="flex flex-col items-center rounded-2xl bg-[var(--bg-canvas)] py-3">
          <svg
            width="200"
            height="118"
            viewBox="0 0 200 118"
            aria-label={t("hem.svgAria")}
          >
            <motion.path
              d={active.pathD}
              initial={{ d: active.pathD }}
              animate={{ d: active.pathD }}
              transition={{ type: "spring", stiffness: 260, damping: 24 }}
              fill="var(--surface)"
              stroke="var(--ink)"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {isTucked ? (
              <>
                <rect
                  x="38"
                  y="74"
                  width="124"
                  height="32"
                  rx="6"
                  fill="var(--accent-soft)"
                  stroke="var(--accent)"
                  strokeWidth="1.6"
                  strokeDasharray="4 3"
                />
                <line
                  x1="50"
                  y1="92"
                  x2="150"
                  y2="92"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  strokeDasharray="3 3"
                />
              </>
            ) : null}
          </svg>
        </div>

        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={hemHint}
            confirmedValue={hemConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForHem}
          />
          <div className="grid grid-cols-2 gap-2">
            {HEM_OPTIONS.map((opt) => {
              const selected = hemConfirmedValue === opt.id;
              const label = t(opt.labelKey);
              const visual = resolveOptionHintVisual(
                hemHint,
                opt.id,
                hemConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-selected={selected ? "true" : undefined}
                  data-hint={visual.dataHint}
                  onClick={() =>
                    onConfirm(
                      {
                        hemOcclusion: opt.id,
                        silhouette: garment.silhouette ?? "skimming",
                        silhouetteConfirmed: true,
                      },
                      t("hem.triggerOcclusion", { label }),
                    )
                  }
                  className="luna-opt flex min-h-[44px] cursor-pointer flex-col items-start justify-center gap-0.5 rounded-xl px-3 py-2 text-left atelier-sm font-medium"
                >
                  <span className="truncate">{selected ? `✓ ${label}` : label}</span>
                  <OptionHintProb visual={visual} className="justify-start" />
                  <OptionHintBar
                    barWidthPct={visual.barWidthPct}
                    isLoading={isEvaluatingHints && showHints}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={hemFinHint}
            confirmedValue={hemFinConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForHemFin}
          />
          <SegmentedControl
            value={hemFinCurrent}
            data-confirmed={garment.silhouetteConfirmed ? "true" : "false"}
            onValueChange={(value) => {
              if (!value) return;
              const opt = HEM_FINISHES.find((h) => h.id === value);
              onConfirm(
                {
                  hemFinish: value as HemFinishChoice,
                  silhouette: garment.silhouette ?? "skimming",
                  silhouetteConfirmed: true,
                },
                t("hem.triggerFinish", { label: opt ? t(opt.labelKey) : value }),
              );
            }}
            className="ui-segmented luna-seg w-full justify-between"
          >
            <SegmentedControlIndicator className="ui-segmented-indicator" />
            {HEM_FINISHES.map((fin) => {
              const visual = resolveOptionHintVisual(
                hemFinHint,
                fin.id,
                hemFinConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              const selected = hemFinConfirmedValue === fin.id;
              return (
                <SegmentedControlItem
                  key={fin.id}
                  value={fin.id}
                  data-hint={visual.dataHint}
                  data-selected={selected ? "true" : undefined}
                  onClick={() => {
                    if (!garment.silhouetteConfirmed && fin.id === hemFinCurrent) {
                      onConfirm(
                        {
                          hemFinish: fin.id,
                          silhouette: garment.silhouette ?? "skimming",
                          silhouetteConfirmed: true,
                        },
                        t("hem.triggerFinish", { label: t(fin.labelKey) }),
                      );
                    }
                  }}
                  className="ui-segmented-item luna-seg-item flex-1 text-center"
                >
                  <span>{t(fin.labelKey)}</span>
                  <OptionHintProb visual={visual} />
                  <OptionHintBar
                    barWidthPct={visual.barWidthPct}
                    isLoading={isEvaluatingHints && showHints}
                  />
                </SegmentedControlItem>
              );
            })}
          </SegmentedControl>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Appended Fixed Bucket #13:
   6-Way Multi-Fabric Splicing, Sheer Zoning & Opacity Slider
------------------------------------------------------------------ */
const SPLICING_OPTIONS: Array<{
  id: SurfaceSplicingChoice;
  labelKey: MessageKey;
}> = [
  { id: "solid_uniform", labelKey: "splicing.solid_uniform" },
  { id: "sheer_sleeves_opaque_body", labelKey: "splicing.sheer_sleeves_opaque_body" },
  { id: "lace_yoke_trim", labelKey: "splicing.lace_yoke_trim" },
  { id: "contrast_collar_cuff", labelKey: "splicing.contrast_collar_cuff" },
  { id: "chest_placed_graphic", labelKey: "splicing.chest_placed_graphic" },
  { id: "allover_placed_print", labelKey: "splicing.allover_placed_print" },
];

export function SurfaceSplicingNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
  optionHints,
  showHints = true,
  isEvaluatingHints = false,
}: NodeCommonProps) {
  const { t } = useI18n();
  const mode = garment.surfaceSplicing ?? "solid_uniform";
  const splicingConfirmedValue = garment.fabricConfirmed ? mode : null;
  const splicingHint = optionHints?.surfaceSplicing;
  const labelForSplicing = (val: string) => {
    const found = SPLICING_OPTIONS.find((s) => s.id === val);
    return found ? t(found.labelKey) : val;
  };

  const sleeveFill =
    mode === "sheer_sleeves_opaque_body"
      ? "var(--accent-soft)"
      : mode === "contrast_collar_cuff"
        ? "var(--surface-subtle)"
        : "var(--surface)";
  const yokeFill =
    mode === "lace_yoke_trim" || mode === "contrast_collar_cuff"
      ? "var(--accent-soft)"
      : "var(--surface)";

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <AppendedNodeHeader
        title={t("card.surface_splicing")}
        probability={probability}
        icon={<Layers className="size-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />}
        dragHandleProps={dragHandleProps}
      />

      <div className="flex flex-col gap-3.5 p-4">
        <div className="flex flex-col items-center gap-1.5 rounded-2xl bg-[var(--bg-canvas)] py-3">
          <svg
            width="200"
            height="118"
            viewBox="0 0 200 118"
            aria-label={t("splicing.svgAria")}
          >
            <path
              d="M 62 24 L 24 68 L 38 78 L 62 50 Z"
              fill={sleeveFill}
              stroke={
                mode === "sheer_sleeves_opaque_body"
                  ? "var(--accent)"
                  : "var(--ink)"
              }
              strokeWidth="1.8"
              strokeDasharray={
                mode === "sheer_sleeves_opaque_body" ? "3 2" : undefined
              }
            />
            <path
              d="M 138 24 L 176 68 L 162 78 L 138 50 Z"
              fill={sleeveFill}
              stroke={
                mode === "sheer_sleeves_opaque_body"
                  ? "var(--accent)"
                  : "var(--ink)"
              }
              strokeWidth="1.8"
              strokeDasharray={
                mode === "sheer_sleeves_opaque_body" ? "3 2" : undefined
              }
            />
            <path
              d="M 62 24 L 138 24 L 142 104 L 58 104 Z"
              fill="var(--surface)"
              stroke="var(--ink)"
              strokeWidth="1.8"
            />
            <path
              d="M 62 24 L 138 24 L 139 44 L 61 44 Z"
              fill={yokeFill}
              stroke={
                mode === "lace_yoke_trim" || mode === "contrast_collar_cuff"
                  ? "var(--accent)"
                  : "none"
              }
              strokeWidth="1.5"
              strokeDasharray={mode === "lace_yoke_trim" ? "3 2" : undefined}
            />
            {mode === "chest_placed_graphic" ? (
              <rect
                x="84"
                y="46"
                width="32"
                height="24"
                rx="5"
                fill="var(--accent-soft)"
                stroke="var(--accent)"
                strokeWidth="1.6"
              />
            ) : null}
            {mode === "allover_placed_print" ? (
              <g fill="var(--accent)" opacity="0.72">
                <circle cx="80" cy="44" r="3.2" />
                <circle cx="118" cy="48" r="3.2" />
                <circle cx="98" cy="66" r="3.5" />
                <circle cx="76" cy="84" r="3" />
                <circle cx="122" cy="86" r="3.2" />
              </g>
            ) : null}
          </svg>
        </div>

        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={splicingHint}
            confirmedValue={splicingConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForSplicing}
          />
          <div className="grid grid-cols-3 gap-1.5">
            {SPLICING_OPTIONS.map((opt) => {
              const selected = splicingConfirmedValue === opt.id;
              const label = t(opt.labelKey);
              const visual = resolveOptionHintVisual(
                splicingHint,
                opt.id,
                splicingConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-selected={selected ? "true" : undefined}
                  data-hint={visual.dataHint}
                  onClick={() =>
                    onConfirm(
                      {
                        surfaceSplicing: opt.id,
                        fabric: garment.fabric ?? "jersey",
                        fabricConfirmed: true,
                      },
                      t("splicing.triggerMode", { label }),
                    )
                  }
                  className="luna-opt flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-2 atelier-sm font-medium"
                >
                  <span className="truncate">{selected ? `✓ ${label}` : label}</span>
                  <OptionHintProb visual={visual} />
                  <OptionHintBar
                    barWidthPct={visual.barWidthPct}
                    isLoading={isEvaluatingHints && showHints}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <Slider
          min={0}
          max={85}
          step={5}
          value={garment.sheerOpacity ?? 0}
          onValueChange={(val) =>
            onConfirm(
              {
                sheerOpacity: Array.isArray(val) ? val[0] : val,
                fabric: garment.fabric ?? "lace_mesh",
                fabricConfirmed: true,
              },
              t("splicing.triggerSheer"),
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
            <span>{t("splicing.sheerLabel")}</span>
            <span>{garment.sheerOpacity ?? 0}%</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label={t("splicing.sheerAria")} className="ui-slider-thumb" />
          </SliderControl>
        </Slider>

        <button
          type="button"
          onClick={() =>
            onConfirm(
              {
                surfaceSplicing: mode,
                fabric: garment.fabric ?? "jersey",
                fabricConfirmed: true,
              },
              t("splicing.triggerConfirm"),
            )
          }
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Check className="size-3.5" aria-hidden="true" />
          <span>{t("splicing.confirmButton")}</span>
        </button>
      </div>
    </div>
  );
}
