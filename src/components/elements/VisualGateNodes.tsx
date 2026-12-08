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
import { Check, GripHorizontal, ImagePlus, Sparkles, Upload } from "lucide-react";
import { motion } from "motion/react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { resolveOptionHintVisual } from "../../lib/optionHints";
import type {
  FabricChoice,
  GarmentPackage,
  LengthChoice,
  LiningChoice,
  NodeHintProps,
  ScopeTargetChoice,
  SilhouetteChoice,
} from "../../lib/types";
import {
  FieldHintBanner,
  OptionConfirmedCheck,
  OptionHintBar,
  OptionHintProb,
} from "./OptionHintPrimitives";

interface NodeCommonProps extends NodeHintProps {
  garment: GarmentPackage;
  probability: number;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
  onConfirm: (patch: Partial<GarmentPackage>, triggerLabel: string) => void;
}

function NodeHeader({
  title,
  probability,
  dragHandleProps,
}: {
  title: string;
  probability: number;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
}) {
  const passed = probability >= 0.72;
  return (
    <div
      {...dragHandleProps}
      className="flex cursor-grab items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5 active:cursor-grabbing"
    >
      <h3 className="atelier-heading truncate">{title}</h3>
      <div className="flex shrink-0 items-center gap-2.5">
        <span
          className="atelier-sm font-semibold tabular-nums"
          style={{ color: passed ? "var(--pass)" : "var(--accent)" }}
        >
          {Math.round(probability * 100)}%
        </span>
        <GripHorizontal className="size-4 text-[var(--ink-muted)]" aria-hidden="true" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Element 1: View Completeness Lens (Front + Back visual pairing)
------------------------------------------------------------------ */
const SCOPE_TARGET_OPTIONS: ReadonlyArray<readonly [ScopeTargetChoice, MessageKey]> = [
  ["top_only", "views.scope.top_only"],
  ["dress_only", "views.scope.dress_only"],
  ["full_set", "views.scope.full_set"],
  ["bottom_only", "views.scope.bottom_only"],
];

export function ViewPairNode({
  garment,
  probability,
  dragHandleProps,
  sampleBackAsset,
  onUploadPhoto,
  onConfirm,
  onRequestMissingBackImage,
  optionHints,
  showHints = true,
  isEvaluatingHints = false,
}: NodeCommonProps & {
  sampleBackAsset: string | null;
  onUploadPhoto: (side: "front" | "back", file: File) => void;
  onRequestMissingBackImage: () => void;
}) {
  const { t } = useI18n();
  const scopeHint = optionHints?.scopeTarget;
  const scopeCurrent = garment.scopeTarget ?? "top_only";
  const scopeConfirmed = Boolean(garment.viewsConfirmed && garment.scopeTarget);
  const scopeConfirmedValue = scopeConfirmed ? scopeCurrent : null;
  const labelForScope = (val: string) => {
    const found = SCOPE_TARGET_OPTIONS.find(([id]) => id === val);
    return found ? t(found[1]) : val;
  };
  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title={t("card.view_pair")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />

      <div className="grid grid-cols-2 gap-3 p-3.5">
        <label className="group relative flex aspect-[3/4] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] transition-colors duration-150 hover:border-[var(--accent)]">
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadPhoto("front", file);
              e.target.value = "";
            }}
          />
          {garment.frontImage ? (
            <img
              src={garment.frontImage}
              alt={t("views.frontAlt")}
              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
              draggable={false}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 px-4 text-center">
              <div className="flex size-11 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                <ImagePlus className="size-5" aria-hidden="true" />
              </div>
              <span className="atelier-sm font-medium text-[var(--ink)]">
                {t("views.uploadFront")}
              </span>
            </div>
          )}
          <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-[var(--surface)]/88 px-2.5 py-0.5 atelier-sm font-medium text-[var(--ink)] backdrop-blur-xs">
            {t("views.badgeFront")}
          </span>
        </label>

        <label className="group relative flex aspect-[3/4] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] transition-colors duration-150 hover:border-[var(--accent)]">
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadPhoto("back", file);
              e.target.value = "";
            }}
          />
          {garment.backImage ? (
            <img
              src={garment.backImage}
              alt={t("views.backAlt")}
              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
              draggable={false}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 px-4 text-center">
              <div className="flex size-11 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                <ImagePlus className="size-5" aria-hidden="true" />
              </div>
              <span className="atelier-sm font-medium text-[var(--ink)]">
                {t("views.addBack")}
              </span>
            </div>
          )}
          <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-[var(--surface)]/88 px-2.5 py-0.5 atelier-sm font-medium text-[var(--ink)] backdrop-blur-xs">
            {garment.backImage ? t("views.badgeBack") : t("views.badgeMissingBack")}
          </span>
        </label>
      </div>

      {/* Non-text Scope & Styling Exclusion Controls */}
      <div className="flex flex-col gap-2.5 border-t border-[var(--border)] px-3.5 py-3">
        <FieldHintBanner
          hint={scopeHint}
          confirmedValue={scopeConfirmedValue}
          showHints={showHints}
          isLoading={isEvaluatingHints}
          formatChoiceLabel={labelForScope}
        />
        <SegmentedControl
          value={scopeCurrent}
          data-confirmed={scopeConfirmed ? "true" : "false"}
          onValueChange={(value) => {
            const nextScope = value as ScopeTargetChoice;
            const scopeLabel = t(`views.scope.${nextScope}` as MessageKey);
            onConfirm(
              {
                scopeTarget: nextScope,
                viewsConfirmed: Boolean(garment.frontImage && garment.backImage),
              },
              t("views.triggerScope", { label: scopeLabel }),
            );
          }}
          className="ui-segmented luna-seg w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {SCOPE_TARGET_OPTIONS.map(([val, labelKey]) => {
            const visual = resolveOptionHintVisual(
              scopeHint,
              val,
              scopeConfirmedValue,
              showHints,
              isEvaluatingHints,
            );
            const selected = scopeConfirmedValue === val;
            return (
              <SegmentedControlItem
                key={val}
                value={val}
                data-hint={visual.dataHint}
                data-selected={selected ? "true" : undefined}
                onClick={() => {
                  if (!scopeConfirmed && val === scopeCurrent) {
                    const scopeLabel = t(labelKey);
                    onConfirm(
                      {
                        scopeTarget: val,
                        viewsConfirmed: Boolean(garment.frontImage && garment.backImage),
                      },
                      t("views.triggerScope", { label: scopeLabel }),
                    );
                  }
                }}
                className="ui-segmented-item luna-seg-item flex-1 text-center"
              >
                <span>{t(labelKey)}</span>
                <OptionHintProb visual={visual} />
                <OptionHintBar
                  barWidthPct={visual.barWidthPct}
                  isLoading={isEvaluatingHints && showHints}
                />
              </SegmentedControlItem>
            );
          })}
        </SegmentedControl>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onConfirm(
                { excludeLowerGarment: garment.excludeLowerGarment === false },
                t("views.triggerExcludeLower"),
              )
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 atelier-sm font-medium transition-colors duration-150"
            style={{
              borderColor:
                garment.excludeLowerGarment !== false
                  ? "var(--ink)"
                  : "var(--border)",
              backgroundColor:
                garment.excludeLowerGarment !== false
                  ? "var(--surface-subtle)"
                  : "var(--surface)",
              color: "var(--ink)",
            }}
          >
            {garment.excludeLowerGarment !== false ? (
              <Check className="size-3.5 text-[var(--pass)]" aria-hidden="true" />
            ) : null}
            <span>{t("views.excludeLower")}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onConfirm(
                { excludeAccessories: garment.excludeAccessories === false },
                t("views.triggerExcludeAccessories"),
              )
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 atelier-sm font-medium transition-colors duration-150"
            style={{
              borderColor:
                garment.excludeAccessories !== false
                  ? "var(--ink)"
                  : "var(--border)",
              backgroundColor:
                garment.excludeAccessories !== false
                  ? "var(--surface-subtle)"
                  : "var(--surface)",
              color: "var(--ink)",
            }}
          >
            {garment.excludeAccessories !== false ? (
              <Check className="size-3.5 text-[var(--pass)]" aria-hidden="true" />
            ) : null}
            <span>{t("views.excludeAccessories")}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-3.5 py-3">
        {!garment.backImage ? (
          <>
            <button
              type="button"
              onClick={onRequestMissingBackImage}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-92"
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span>{t("views.aiFillBack")}</span>
            </button>
            {sampleBackAsset ? (
              <button
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      backImage: sampleBackAsset,
                      viewsConfirmed: true,
                      backNote: t("project.matchingBackNote"),
                    },
                    t("views.triggerLoadedBack"),
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
              >
                <Upload className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>{t("views.loadBack")}</span>
              </button>
            ) : null}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                onConfirm({ viewsConfirmed: true }, t("views.triggerConfirmedViews"))
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
            >
              <Check className="size-3.5" aria-hidden="true" />
              <span>{t("views.confirmViews")}</span>
            </button>
            <button
              type="button"
              onClick={onRequestMissingBackImage}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
            >
              <Sparkles className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>{t("views.aiRender")}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Element 2: Silhouette & Ease Sculptor (Live Morphing Garment SVG)
------------------------------------------------------------------ */
const SILHOUETTE_OPTIONS: Array<{
  value: SilhouetteChoice;
  labelKey: MessageKey;
  path: string;
}> = [
  {
    value: "bodycon",
    labelKey: "silhouette.bodycon",
    path: "M 76 28 Q 100 38 124 28 L 136 62 Q 124 94 128 134 Q 134 174 124 224 L 76 224 Q 66 174 72 134 Q 76 94 64 62 Z",
  },
  {
    value: "skimming",
    labelKey: "silhouette.skimming",
    path: "M 72 28 Q 100 36 128 28 L 142 64 Q 132 100 138 142 L 146 224 L 54 224 L 62 142 Q 68 100 58 64 Z",
  },
  {
    value: "draped",
    labelKey: "silhouette.draped",
    path: "M 68 28 Q 100 44 132 28 L 148 68 Q 136 106 154 156 Q 164 194 156 226 L 44 226 Q 36 194 46 156 Q 64 106 52 68 Z",
  },
  {
    value: "architectural",
    labelKey: "silhouette.architectural",
    path: "M 70 26 L 130 26 L 140 62 L 122 106 L 168 224 L 32 224 L 78 106 L 60 62 Z",
  },
];

export function SilhouetteStageNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
  optionHints,
  showHints = true,
  isEvaluatingHints = false,
}: NodeCommonProps) {
  const { t } = useI18n();
  const current = garment.silhouette ?? "skimming";
  const silConfirmed = Boolean(garment.silhouette && garment.silhouetteConfirmed);
  const silConfirmedValue = silConfirmed ? garment.silhouette : null;
  const lenConfirmedValue = garment.silhouetteConfirmed ? garment.garmentLength : null;
  const silHint = optionHints?.silhouette;
  const lenHint = optionHints?.garmentLength;
  const LENGTH_OPTIONS: ReadonlyArray<readonly [LengthChoice, MessageKey]> = [
    ["crop", "silhouette.length.crop"],
    ["waist", "silhouette.length.waist"],
    ["hip", "silhouette.length.hip"],
    ["tunic", "silhouette.length.tunic"],
    ["mini", "silhouette.length.mini"],
    ["midi", "silhouette.length.midi"],
    ["maxi", "silhouette.length.maxi"],
    ["high_slit", "silhouette.length.high_slit"],
  ];
  const labelForSil = (val: string) => {
    const found = SILHOUETTE_OPTIONS.find((o) => o.value === val);
    return found ? t(found.labelKey) : val;
  };
  const labelForLen = (val: string) => {
    const found = LENGTH_OPTIONS.find(([id]) => id === val);
    return found ? t(found[1]) : val;
  };
  const activeOpt =
    SILHOUETTE_OPTIONS.find((item) => item.value === current) ?? SILHOUETTE_OPTIONS[1];
  const easeScaleX = 0.88 + (garment.easeLevel / 100) * 0.24;

  const easeWord =
    garment.easeLevel < 30
      ? t("silhouette.easeTight")
      : garment.easeLevel < 65
        ? t("silhouette.easeBalanced")
        : t("silhouette.easeRelaxed");

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title={t("card.silhouette_stage")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />

      {/* Interactive Morphing Silhouette Stage */}
      <div className="relative flex items-center justify-center bg-[var(--bg-canvas)] px-6 py-5">
        <svg width="200" height="236" viewBox="0 0 200 248" aria-label={t("silhouette.svgAria")}>
          {/* Reference Center Axis */}
          <line
            x1="100"
            y1="14"
            x2="100"
            y2="236"
            stroke="var(--border-strong)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          {/* Waist Reference Line */}
          <line
            x1="34"
            y1="106"
            x2="166"
            y2="106"
            stroke="var(--border)"
            strokeWidth="1"
          />
          <motion.g
            animate={{ scaleX: easeScaleX }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            style={{ originX: "100px", originY: "120px" }}
          >
            <motion.path
              d={activeOpt.path}
              initial={{ d: activeOpt.path }}
              animate={{ d: activeOpt.path }}
              transition={{ type: "spring", stiffness: 220, damping: 26 }}
              fill="var(--ink)"
              fillOpacity={0.08}
              stroke="var(--ink)"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </motion.g>
        </svg>
        <span className="absolute right-4 bottom-3 atelier-sm font-medium text-[var(--ink-muted)]">
          {easeWord}
        </span>
      </div>

      {/* Controls: @ui-sdk/react SegmentedControl + Slider */}
      <div className="flex flex-col gap-3.5 p-4">
        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={silHint}
            confirmedValue={silConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForSil}
          />
          <SegmentedControl
            value={current}
            data-confirmed={silConfirmed ? "true" : "false"}
            onValueChange={(value) => {
              if (!value) return;
              const opt = SILHOUETTE_OPTIONS.find((o) => o.value === value);
              onConfirm(
                { silhouette: value as SilhouetteChoice, silhouetteConfirmed: true },
                t("silhouette.triggerSwitch", {
                  label: opt ? t(opt.labelKey) : value,
                }),
              );
            }}
            className="ui-segmented luna-seg w-full justify-between"
          >
            <SegmentedControlIndicator className="ui-segmented-indicator" />
            {SILHOUETTE_OPTIONS.map((opt) => {
              const visual = resolveOptionHintVisual(
                silHint,
                opt.value,
                silConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              const selected = silConfirmedValue === opt.value;
              return (
                <SegmentedControlItem
                  key={opt.value}
                  value={opt.value}
                  data-hint={visual.dataHint}
                  data-selected={selected ? "true" : undefined}
                  onClick={() => {
                    if (!silConfirmed && opt.value === current) {
                      onConfirm(
                        { silhouette: opt.value, silhouetteConfirmed: true },
                        t("silhouette.triggerSwitch", { label: t(opt.labelKey) }),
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

        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={lenHint}
            confirmedValue={lenConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForLen}
          />
          <div className="grid grid-cols-4 gap-1.5">
            {LENGTH_OPTIONS.map(([val, labelKey]) => {
              const active = lenConfirmedValue === val;
              const label = t(labelKey);
              const visual = resolveOptionHintVisual(
                lenHint,
                val,
                lenConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              return (
                <button
                  key={val}
                  type="button"
                  data-selected={active ? "true" : undefined}
                  data-hint={visual.dataHint}
                  onClick={() =>
                    onConfirm(
                      {
                        silhouette: current,
                        garmentLength: val,
                        silhouetteConfirmed: true,
                      },
                      t("silhouette.triggerLength", { label }),
                    )
                  }
                  className="luna-opt flex min-h-[42px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1.5 atelier-sm font-medium"
                >
                  <span className="truncate">{active ? `✓ ${label}` : label}</span>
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
          min={5}
          max={95}
          step={1}
          value={garment.easeLevel}
          onValueChange={(val) =>
            onConfirm(
              {
                silhouette: current,
                easeLevel: Array.isArray(val) ? val[0] : val,
                silhouetteConfirmed: true,
              },
              t("silhouette.triggerEase"),
            )
          }
          className="ui-slider"
        >
          <div className="flex items-center justify-between atelier-sm text-[var(--ink-muted)]">
            <span>{t("silhouette.sliderMin")}</span>
            <span>{t("silhouette.sliderMax")}</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label={t("silhouette.sliderAria")} className="ui-slider-thumb" />
          </SliderControl>
        </Slider>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Element 3: Fabric Drape & Handfeel Swatchbook
------------------------------------------------------------------ */
const FABRIC_SWATCHES: Array<{
  id: FabricChoice;
  nameKey: MessageKey;
  feelKey: MessageKey;
  gradient: string;
  drape: number;
  stretch: number;
  gsm: number;
}> = [
  {
    id: "satin",
    nameKey: "fabric.satin.name",
    feelKey: "fabric.satin.feel",
    gradient: "linear-gradient(135deg, #27292e 0%, #636773 48%, #1d1f23 100%)",
    drape: 92,
    stretch: 28,
    gsm: 135,
  },
  {
    id: "jersey",
    nameKey: "fabric.jersey.name",
    feelKey: "fabric.jersey.feel",
    gradient: "linear-gradient(135deg, #32373d 0%, #4d555e 55%, #24282d 100%)",
    drape: 78,
    stretch: 86,
    gsm: 190,
  },
  {
    id: "rib_knit",
    nameKey: "fabric.rib_knit.name",
    feelKey: "fabric.rib_knit.feel",
    gradient: "repeating-linear-gradient(90deg, #3c3a40 0 4px, #58555f 4px 8px)",
    drape: 58,
    stretch: 92,
    gsm: 245,
  },
  {
    id: "twill",
    nameKey: "fabric.twill.name",
    feelKey: "fabric.twill.feel",
    gradient: "linear-gradient(135deg, #dfd7c4 0%, #f3efe4 52%, #cbc1ab 100%)",
    drape: 24,
    stretch: 14,
    gsm: 260,
  },
  {
    id: "poplin",
    nameKey: "fabric.poplin.name",
    feelKey: "fabric.poplin.feel",
    gradient: "linear-gradient(135deg, #f3f1eb 0%, #ffffff 50%, #e1ddd2 100%)",
    drape: 34,
    stretch: 10,
    gsm: 130,
  },
  {
    id: "denim",
    nameKey: "fabric.denim.name",
    feelKey: "fabric.denim.feel",
    gradient: "linear-gradient(135deg, #2b425c 0%, #4a6b8a 52%, #1d2f42 100%)",
    drape: 16,
    stretch: 18,
    gsm: 360,
  },
  {
    id: "lace_mesh",
    nameKey: "fabric.lace_mesh.name",
    feelKey: "fabric.lace_mesh.feel",
    gradient: "linear-gradient(135deg, #d7b278 0%, #f0d8a8 52%, #b98d4f 100%)",
    drape: 66,
    stretch: 76,
    gsm: 110,
  },
  {
    id: "chiffon",
    nameKey: "fabric.chiffon.name",
    feelKey: "fabric.chiffon.feel",
    gradient: "linear-gradient(135deg, #ebe4ec 0%, #fbf7fc 55%, #d6cad8 100%)",
    drape: 95,
    stretch: 12,
    gsm: 95,
  },
  {
    id: "heavy_knit",
    nameKey: "fabric.heavy_knit.name",
    feelKey: "fabric.heavy_knit.feel",
    gradient: "linear-gradient(135deg, #5d5148 0%, #86766a 50%, #453c35 100%)",
    drape: 45,
    stretch: 64,
    gsm: 340,
  },
  {
    id: "french_terry",
    nameKey: "fabric.french_terry.name",
    feelKey: "fabric.french_terry.feel",
    gradient: "linear-gradient(135deg, #74787e 0%, #999ea6 52%, #595d63 100%)",
    drape: 32,
    stretch: 44,
    gsm: 380,
  },
];

export function FabricDrapeNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
  optionHints,
  showHints = true,
  isEvaluatingHints = false,
}: NodeCommonProps) {
  const { t } = useI18n();
  const fabricConfirmedValue =
    garment.fabric && garment.fabricConfirmed ? garment.fabric : null;
  const liningConfirmedValue = garment.fabricConfirmed ? garment.lining : null;
  const fabricHint = optionHints?.fabric;
  const liningHint = optionHints?.lining;
  const LINING_OPTIONS: ReadonlyArray<readonly [LiningChoice, MessageKey]> = [
    ["full_lined", "fabric.lining.full_lined"],
    ["half_lined", "fabric.lining.half_lined"],
    ["unlined_sheer", "fabric.lining.unlined_sheer"],
  ];
  const labelForFabric = (val: string) => {
    const found = FABRIC_SWATCHES.find((s) => s.id === val);
    return found ? t(found.nameKey) : val;
  };
  const labelForLining = (val: string) => {
    const found = LINING_OPTIONS.find(([id]) => id === val);
    return found ? t(found[1]) : val;
  };
  const amp = 6 + (garment.drapeLevel / 100) * 20;
  const freq = 1 + (garment.stretchLevel / 100) * 1.4;
  const wavePath = `M 0 36 Q ${40 / freq} ${36 - amp}, ${80 / freq} 36 T ${160 / freq} 36 T ${240 / freq} 36 T 360 36`;

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title={t("cardTitle.fabric_drape")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />

      {/* Live Cloth Wave Visualizer */}
      <div className="relative overflow-hidden bg-[var(--bg-canvas)] px-4 py-4">
        <svg
          width="100%"
          height="72"
          viewBox="0 0 340 72"
          preserveAspectRatio="none"
          aria-label={t("fabric.waveAria")}
        >
          <g className="cloth-wave-animate">
            <motion.path
              d={wavePath}
              initial={{ d: wavePath }}
              animate={{ d: wavePath }}
              transition={{ type: "spring", stiffness: 200, damping: 24 }}
              fill="none"
              stroke="var(--ink)"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <motion.path
              d={wavePath}
              initial={{ d: wavePath }}
              animate={{ d: wavePath }}
              transition={{ type: "spring", stiffness: 170, damping: 26 }}
              transform="translate(0, 11)"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="1.4"
              strokeOpacity="0.55"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </div>

      {/* Tactile Swatch Grid */}
      <div className="flex flex-col gap-2 p-4">
        <FieldHintBanner
          hint={fabricHint}
          confirmedValue={fabricConfirmedValue}
          showHints={showHints}
          isLoading={isEvaluatingHints}
          formatChoiceLabel={labelForFabric}
        />
        <div className="grid grid-cols-2 gap-2.5">
          {FABRIC_SWATCHES.map((swatch) => {
            const selected = fabricConfirmedValue === swatch.id;
            const swatchName = t(swatch.nameKey);
            const visual = resolveOptionHintVisual(
              fabricHint,
              swatch.id,
              fabricConfirmedValue,
              showHints,
              isEvaluatingHints,
            );
            return (
              <motion.button
                key={swatch.id}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                data-selected={selected ? "true" : undefined}
                data-hint={visual.dataHint}
                onClick={() =>
                  onConfirm(
                    {
                      fabric: swatch.id,
                      drapeLevel: swatch.drape,
                      stretchLevel: swatch.stretch,
                      gsmWeight: swatch.gsm,
                      fabricConfirmed: true,
                    },
                    t("fabric.triggerSelect", { label: swatchName }),
                  )
                }
                className="luna-opt luna-opt-card flex cursor-pointer items-center gap-2.5 rounded-2xl p-2.5 text-left"
              >
                <OptionConfirmedCheck />
                <span
                  className="size-9 shrink-0 rounded-xl shadow-inner"
                  style={{ background: swatch.gradient }}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate atelier-sm font-semibold text-[var(--ink)] ${selected ? "pr-5" : ""}`}
                  >
                    {swatchName}
                  </span>
                  <span className="flex items-baseline justify-between gap-1.5">
                    <span className="truncate atelier-sm text-[var(--ink-muted)]">
                      {t(swatch.feelKey)}
                    </span>
                    <OptionHintProb visual={visual} className="shrink-0" />
                  </span>
                </span>
                <OptionHintBar
                  barWidthPct={visual.barWidthPct}
                  isLoading={isEvaluatingHints && showHints}
                />
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Lining & Drape Qualitative Controls */}
      <div className="flex flex-col gap-3 border-t border-[var(--border)] px-4 py-3.5">
        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={liningHint}
            confirmedValue={liningConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForLining}
          />
          <SegmentedControl
            value={garment.lining}
            data-confirmed={garment.fabricConfirmed ? "true" : "false"}
            onValueChange={(value) =>
              onConfirm(
                {
                  fabric: garment.fabric ?? "satin",
                  lining: value as LiningChoice,
                  fabricConfirmed: true,
                },
                t("fabric.triggerLining"),
              )
            }
            className="ui-segmented luna-seg w-full justify-between"
          >
            <SegmentedControlIndicator className="ui-segmented-indicator" />
            {LINING_OPTIONS.map(([val, labelKey]) => {
              const visual = resolveOptionHintVisual(
                liningHint,
                val,
                liningConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              const selected = liningConfirmedValue === val;
              return (
                <SegmentedControlItem
                  key={val}
                  value={val}
                  data-hint={visual.dataHint}
                  data-selected={selected ? "true" : undefined}
                  onClick={() => {
                    if (!garment.fabricConfirmed && val === garment.lining) {
                      onConfirm(
                        {
                          fabric: garment.fabric ?? "satin",
                          lining: val,
                          fabricConfirmed: true,
                        },
                        t("fabric.triggerLining"),
                      );
                    }
                  }}
                  className="ui-segmented-item luna-seg-item flex-1 text-center"
                >
                  <span>{t(labelKey)}</span>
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

        <Slider
          min={10}
          max={95}
          step={1}
          value={garment.drapeLevel}
          onValueChange={(val) =>
            onConfirm(
              {
                fabric: garment.fabric ?? "jersey",
                drapeLevel: Array.isArray(val) ? val[0] : val,
                fabricConfirmed: true,
              },
              t("fabric.triggerDrape"),
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
            <span>{t("fabric.drapeLabel")}</span>
            <span>{garment.drapeLevel}</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label={t("fabric.drapeAria")} className="ui-slider-thumb" />
          </SliderControl>
        </Slider>

        <Slider
          min={5}
          max={95}
          step={1}
          value={garment.stretchLevel}
          onValueChange={(val) =>
            onConfirm(
              {
                fabric: garment.fabric ?? "jersey",
                stretchLevel: Array.isArray(val) ? val[0] : val,
                fabricConfirmed: true,
              },
              t("fabric.triggerStretch"),
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
            <span>{t("fabric.stretchLabel")}</span>
            <span>{garment.stretchLevel}</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label={t("fabric.stretchAria")} className="ui-slider-thumb" />
          </SliderControl>
        </Slider>

        <Slider
          min={80}
          max={420}
          step={10}
          value={garment.gsmWeight ?? 200}
          onValueChange={(val) =>
            onConfirm(
              {
                fabric: garment.fabric ?? "jersey",
                gsmWeight: Array.isArray(val) ? val[0] : val,
                fabricConfirmed: true,
              },
              t("fabric.triggerGsm"),
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
            <span>{t("fabric.gsmLabel")}</span>
            <span>{garment.gsmWeight ?? 200} GSM</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label={t("fabric.gsmAria")} className="ui-slider-thumb" />
          </SliderControl>
        </Slider>
      </div>
    </div>
  );
}
