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
import { Check, ExternalLink, FileUp, FolderArchive, GripHorizontal, Images, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, type PointerEvent as ReactPointerEvent } from "react";
import { renderDxfToPngDataUrl } from "../../lib/dxf";
import { useI18n, type MessageKey } from "../../lib/i18n";
import { resolveOptionHintVisual } from "../../lib/optionHints";
import type {
  AvatarStandardChoice,
  ClosureChoice,
  ClosureLocationChoice,
  EdgeFinishChoice,
  EvaluationResponse,
  GarmentPackage,
  HandoffPackReceipt,
  HardwareFinishChoice,
  NecklineChoice,
  NodeHintProps,
  SizeBaseChoice,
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
   Element 4: Closure & Back Construction Studio (Animated Vectors)
------------------------------------------------------------------ */
const CLOSURE_OPTIONS: Array<{
  id: ClosureChoice;
  labelKey: MessageKey;
  defaultLoc: ClosureLocationChoice;
  defaultHw: HardwareFinishChoice;
  renderSvg: (active: boolean) => React.JSX.Element;
}> = [
  {
    id: "pull_on",
    labelKey: "closure.pull_on",
    defaultLoc: "none",
    defaultHw: "none",
    renderSvg: (active) => (
      <svg width="44" height="44" viewBox="0 0 56 56" aria-hidden="true">
        <path d="M 12 28 Q 28 18 44 28 Q 28 38 12 28 Z" fill="none" stroke={active ? "var(--accent)" : "currentColor"} strokeWidth="2.2" />
      </svg>
    ),
  },
  {
    id: "invisible_zip",
    labelKey: "closure.invisible_zip",
    defaultLoc: "center_back",
    defaultHw: "dyed_to_match",
    renderSvg: (active) => (
      <svg width="44" height="44" viewBox="0 0 56 56" aria-hidden="true">
        <line x1="28" y1="8" x2="28" y2="48" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
        <rect x="24" y={active ? 22 : 12} width="8" height="10" rx="2.5" fill="var(--accent)" />
      </svg>
    ),
  },
  {
    id: "side_zip",
    labelKey: "closure.side_zip",
    defaultLoc: "left_side",
    defaultHw: "dyed_to_match",
    renderSvg: (active) => (
      <svg width="44" height="44" viewBox="0 0 56 56" aria-hidden="true">
        <path d="M 16 10 L 40 10 L 42 46 L 14 46 Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <line x1="15" y1="16" x2="15" y2="38" stroke={active ? "var(--accent)" : "currentColor"} strokeWidth="2.6" strokeDasharray="3 2" />
      </svg>
    ),
  },
  {
    id: "front_half_zip",
    labelKey: "closure.front_half_zip",
    defaultLoc: "center_front",
    defaultHw: "silver_metal",
    renderSvg: (active) => (
      <svg width="44" height="44" viewBox="0 0 56 56" aria-hidden="true">
        <path d="M 18 10 L 38 10" stroke="currentColor" strokeWidth="2" />
        <line x1="28" y1="10" x2="28" y2="30" stroke={active ? "var(--accent)" : "currentColor"} strokeWidth="2.4" />
        <circle cx="28" cy="30" r="4" fill="var(--accent)" />
      </svg>
    ),
  },
  {
    id: "front_full_zip",
    labelKey: "closure.front_full_zip",
    defaultLoc: "center_front",
    defaultHw: "silver_metal",
    renderSvg: (active) => (
      <svg width="44" height="44" viewBox="0 0 56 56" aria-hidden="true">
        <line x1="26" y1="8" x2="26" y2="48" stroke={active ? "var(--accent)" : "currentColor"} strokeWidth="2" />
        <line x1="30" y1="8" x2="30" y2="48" stroke={active ? "var(--accent)" : "currentColor"} strokeWidth="2" />
        <rect x="24" y="20" width="8" height="9" rx="2" fill="var(--accent)" />
      </svg>
    ),
  },
  {
    id: "button_placket",
    labelKey: "closure.button_placket",
    defaultLoc: "center_front",
    defaultHw: "dyed_to_match",
    renderSvg: (active) => (
      <svg width="44" height="44" viewBox="0 0 56 56" aria-hidden="true">
        <rect x="23" y="8" width="10" height="40" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
        {[16, 26, 36, 44].map((cy) => (
          <circle key={cy} cx="28" cy={cy} r="2.6" fill={active ? "var(--accent)" : "currentColor"} />
        ))}
      </svg>
    ),
  },
  {
    id: "lace_up",
    labelKey: "closure.lace_up",
    defaultLoc: "center_back",
    defaultHw: "silver_metal",
    renderSvg: (active) => (
      <svg width="44" height="44" viewBox="0 0 56 56" aria-hidden="true">
        <path d="M 18 12 L 38 22 M 38 12 L 18 22 M 18 24 L 38 34 M 38 24 L 18 34 M 18 36 L 38 46 M 38 36 L 18 46" stroke={active ? "var(--accent)" : "currentColor"} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: "open_tie",
    labelKey: "closure.open_tie",
    defaultLoc: "center_back",
    defaultHw: "none",
    renderSvg: (active) => (
      <svg width="44" height="44" viewBox="0 0 56 56" aria-hidden="true">
        <path d="M 14 14 Q 28 36 42 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M 28 25 C 20 34, 18 42, 15 48 M 28 25 C 36 34, 38 42, 41 48" fill="none" stroke={active ? "var(--accent)" : "currentColor"} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
];

const CLOSURE_LOCS: Array<{ id: ClosureLocationChoice; labelKey: MessageKey }> = [
  { id: "none", labelKey: "closure.loc.none" },
  { id: "center_front", labelKey: "closure.loc.center_front" },
  { id: "center_back", labelKey: "closure.loc.center_back" },
  { id: "left_side", labelKey: "closure.loc.left_side" },
];

const HARDWARE_OPTS: Array<{ id: HardwareFinishChoice; labelKey: MessageKey }> = [
  { id: "none", labelKey: "closure.hw.none" },
  { id: "dyed_to_match", labelKey: "closure.hw.dyed_to_match" },
  { id: "silver_metal", labelKey: "closure.hw.silver_metal" },
  { id: "matte_black", labelKey: "closure.hw.matte_black" },
  { id: "antique_brass", labelKey: "closure.hw.antique_brass" },
];

export function ClosureStudioNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
  optionHints,
  showHints = true,
  isEvaluatingHints = false,
}: NodeCommonProps) {
  const { t } = useI18n();
  const closureConfirmedValue =
    garment.closure && garment.closureConfirmed ? garment.closure : null;
  const locCurrent = garment.closureLocation ?? "none";
  const locConfirmedValue = garment.closureConfirmed ? locCurrent : null;
  const hwCurrent = garment.hardwareFinish ?? "none";
  const hwConfirmedValue = garment.closureConfirmed ? hwCurrent : null;
  const closureHint = optionHints?.closure;
  const locHint = optionHints?.closureLocation;
  const hwHint = optionHints?.hardwareFinish;
  const labelForClosure = (val: string) => {
    const found = CLOSURE_OPTIONS.find((o) => o.id === val);
    return found ? t(found.labelKey) : val;
  };
  const labelForLoc = (val: string) => {
    const found = CLOSURE_LOCS.find((o) => o.id === val);
    return found ? t(found.labelKey) : val;
  };
  const labelForHw = (val: string) => {
    const found = HARDWARE_OPTS.find((o) => o.id === val);
    return found ? t(found.labelKey) : val;
  };
  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title={t("cardTitle.closure_studio")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />

      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-2">
          <FieldHintBanner
            hint={closureHint}
            confirmedValue={closureConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForClosure}
          />
          <div className="grid grid-cols-2 gap-2">
            {CLOSURE_OPTIONS.map((opt) => {
              const selected = closureConfirmedValue === opt.id;
              const label = t(opt.labelKey);
              const visual = resolveOptionHintVisual(
                closureHint,
                opt.id,
                closureConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              return (
                <motion.button
                  key={opt.id}
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  data-selected={selected ? "true" : undefined}
                  data-hint={visual.dataHint}
                  onClick={() =>
                    onConfirm(
                      {
                        closure: opt.id,
                        closureLocation: opt.defaultLoc,
                        hardwareFinish: opt.defaultHw,
                        closureConfirmed: true,
                      },
                      t("closure.triggerClosure", { label }),
                    )
                  }
                  className="luna-opt luna-opt-card flex cursor-pointer items-center gap-2 rounded-2xl px-2.5 py-2 text-left"
                >
                  <OptionConfirmedCheck />
                  <span className="shrink-0">{opt.renderSvg(selected)}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span
                      className={`truncate atelier-sm font-semibold ${selected ? "pr-5" : ""}`}
                    >
                      {label}
                    </span>
                    <OptionHintProb visual={visual} className="justify-start" />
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

        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={locHint}
            confirmedValue={locConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            suppressAbstain={closureHint?.status === "abstain"}
            formatChoiceLabel={labelForLoc}
          />
          <SegmentedControl
            value={locCurrent}
            data-confirmed={garment.closureConfirmed ? "true" : "false"}
            onValueChange={(value) =>
              onConfirm(
                {
                  closure: garment.closure ?? "pull_on",
                  closureLocation: value as ClosureLocationChoice,
                  closureConfirmed: true,
                },
                t("closure.triggerLocation"),
              )
            }
            className="ui-segmented luna-seg w-full justify-between"
          >
            <SegmentedControlIndicator className="ui-segmented-indicator" />
            {CLOSURE_LOCS.map((loc) => {
              const visual = resolveOptionHintVisual(
                locHint,
                loc.id,
                locConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              const selected = locConfirmedValue === loc.id;
              return (
                <SegmentedControlItem
                  key={loc.id}
                  value={loc.id}
                  data-hint={visual.dataHint}
                  data-selected={selected ? "true" : undefined}
                  onClick={() => {
                    if (!garment.closureConfirmed && loc.id === locCurrent) {
                      onConfirm(
                        {
                          closure: garment.closure ?? "pull_on",
                          closureLocation: loc.id,
                          closureConfirmed: true,
                        },
                        t("closure.triggerLocation"),
                      );
                    }
                  }}
                  className="ui-segmented-item luna-seg-item flex-1 text-center"
                >
                  <span>{t(loc.labelKey)}</span>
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
            hint={hwHint}
            confirmedValue={hwConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            suppressAbstain={closureHint?.status === "abstain"}
            formatChoiceLabel={labelForHw}
          />
          <div className="grid grid-cols-5 gap-1">
            {HARDWARE_OPTS.map((hw) => {
              const active = hwConfirmedValue === hw.id;
              const label = t(hw.labelKey);
              const visual = resolveOptionHintVisual(
                hwHint,
                hw.id,
                hwConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              return (
                <button
                  key={hw.id}
                  type="button"
                  data-selected={active ? "true" : undefined}
                  data-hint={visual.dataHint}
                  onClick={() =>
                    onConfirm(
                      {
                        closure: garment.closure ?? "pull_on",
                        hardwareFinish: hw.id,
                        closureConfirmed: true,
                      },
                      t("closure.triggerHardware", { label }),
                    )
                  }
                  className="luna-opt flex min-h-[40px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 atelier-sm font-medium"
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
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Element 5: 10-Neckline & 8-Trim Visual Picker
------------------------------------------------------------------ */
const NECKLINES: Array<{ id: NecklineChoice; labelKey: MessageKey; d: string }> = [
  { id: "crew", labelKey: "neckline.crew", d: "M 16 14 Q 32 32 48 14" },
  { id: "v_neck", labelKey: "neckline.v_neck", d: "M 14 12 L 32 34 L 50 12" },
  { id: "boat", labelKey: "neckline.boat", d: "M 10 22 Q 32 28 54 22" },
  { id: "square", labelKey: "neckline.square", d: "M 12 14 L 16 30 L 48 30 L 52 14" },
  { id: "sweetheart", labelKey: "neckline.sweetheart", d: "M 10 20 Q 21 12 32 27 Q 43 12 54 20" },
  { id: "stand_collar", labelKey: "neckline.stand_collar", d: "M 20 10 L 44 10 L 46 24 L 18 24 Z" },
  { id: "polo_collar", labelKey: "neckline.polo_collar", d: "M 14 14 L 26 28 L 32 16 L 38 28 L 50 14" },
  { id: "halter", labelKey: "neckline.halter", d: "M 22 10 L 12 32 M 42 10 L 52 32 M 22 10 Q 32 14 42 10" },
  { id: "criss_cross", labelKey: "neckline.criss_cross", d: "M 12 12 L 46 34 M 52 12 L 18 34" },
  { id: "cowl_off", labelKey: "neckline.cowl_off", d: "M 10 16 Q 32 36 54 16 M 16 20 Q 32 30 48 20" },
];

const FINISHES: Array<{ id: EdgeFinishChoice; labelKey: MessageKey }> = [
  { id: "clean_faced", labelKey: "edgeFinish.clean_faced" },
  { id: "rib_binding", labelKey: "edgeFinish.rib_binding" },
  { id: "lace_trim", labelKey: "edgeFinish.lace_trim" },
  { id: "lettuce_ruffle", labelKey: "edgeFinish.lettuce_ruffle" },
  { id: "ruched", labelKey: "edgeFinish.ruched" },
  { id: "boned_seam", labelKey: "edgeFinish.boned_seam" },
  { id: "piping_bound", labelKey: "edgeFinish.piping_bound" },
  { id: "raw_fringe", labelKey: "edgeFinish.raw_fringe" },
];

export function LandmarkPinsNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
  optionHints,
  showHints = true,
  isEvaluatingHints = false,
}: NodeCommonProps) {
  const { t } = useI18n();
  const neckConfirmedValue =
    garment.neckline && garment.trimConfirmed ? garment.neckline : null;
  const finishConfirmedValue =
    garment.edgeFinish && garment.trimConfirmed ? garment.edgeFinish : null;
  const neckHint = optionHints?.neckline;
  const finishHint = optionHints?.edgeFinish;
  const labelForNeck = (val: string) => {
    const found = NECKLINES.find((n) => n.id === val);
    return found ? t(found.labelKey) : val;
  };
  const labelForFinish = (val: string) => {
    const found = FINISHES.find((f) => f.id === val);
    return found ? t(found.labelKey) : val;
  };
  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title={t("card.landmark_pins")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />

      <div className="flex flex-col gap-3.5 p-4">
        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={neckHint}
            confirmedValue={neckConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForNeck}
          />
          <div className="grid grid-cols-5 gap-1.5">
            {NECKLINES.map((neck) => {
              const selected = neckConfirmedValue === neck.id;
              const label = t(neck.labelKey);
              const visual = resolveOptionHintVisual(
                neckHint,
                neck.id,
                neckConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              return (
                <button
                  key={neck.id}
                  type="button"
                  data-selected={selected ? "true" : undefined}
                  data-hint={visual.dataHint}
                  onClick={() =>
                    onConfirm(
                      {
                        neckline: neck.id,
                        edgeFinish: garment.edgeFinish ?? "clean_faced",
                        trimConfirmed: true,
                      },
                      t("neckline.triggerNeck", { label }),
                    )
                  }
                  className="luna-opt luna-opt-card flex min-h-[66px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-2"
                >
                  <OptionConfirmedCheck />
                  <svg width="42" height="24" viewBox="0 0 64 40" aria-hidden="true">
                    <path
                      d={neck.d}
                      fill="none"
                      stroke={selected ? "var(--accent)" : "var(--ink)"}
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="truncate text-[12px] font-medium text-[var(--ink)]">
                    {label}
                  </span>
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

        <div className="flex flex-col gap-1.5">
          <FieldHintBanner
            hint={finishHint}
            confirmedValue={finishConfirmedValue}
            showHints={showHints}
            isLoading={isEvaluatingHints}
            formatChoiceLabel={labelForFinish}
          />
          <div className="grid grid-cols-4 gap-1.5">
            {FINISHES.map((fin) => {
              const active = finishConfirmedValue === fin.id;
              const label = t(fin.labelKey);
              const visual = resolveOptionHintVisual(
                finishHint,
                fin.id,
                finishConfirmedValue,
                showHints,
                isEvaluatingHints,
              );
              return (
                <button
                  key={fin.id}
                  type="button"
                  data-selected={active ? "true" : undefined}
                  data-hint={visual.dataHint}
                  onClick={() =>
                    onConfirm(
                      {
                        neckline: garment.neckline ?? "crew",
                        edgeFinish: fin.id,
                        trimConfirmed: true,
                      },
                      t("neckline.triggerFinish", { label }),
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
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Element 6: DXF Pattern & Base Avatar Size Frame
------------------------------------------------------------------ */
const SIZES: SizeBaseChoice[] = ["XS", "S", "M", "L", "XL", "F"];
const AVATAR_STDS: Array<{ id: AvatarStandardChoice; labelKey: MessageKey }> = [
  { id: "mia_apose", labelKey: "pattern.avatar.mia_apose" },
  { id: "cn_165_84a", labelKey: "pattern.avatar.cn_165_84a" },
  { id: "us_4_std", labelKey: "pattern.avatar.us_4_std" },
];

export function DxfPatternNode({
  garment,
  probability,
  dragHandleProps,
  onUploadDxf,
  onConfirm,
}: NodeCommonProps & {
  onUploadDxf: (file: File) => void;
}) {
  const { t } = useI18n();
  const preview = garment.dxfPreview;
  const viewBox = preview
    ? `${preview.bounds.minX - 10} ${preview.bounds.minY - 10} ${Math.max(20, preview.bounds.maxX - preview.bounds.minX + 20)} ${Math.max(20, preview.bounds.maxY - preview.bounds.minY + 20)}`
    : "0 0 100 100";

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title={t("card.dxf_frame")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />

      {/* BIG DXF Vector Frame or Technical Flat */}
      <label className="group relative flex h-72 cursor-pointer items-center justify-center overflow-hidden bg-[var(--bg-canvas)] p-4">
        <input
          type="file"
          accept=".dxf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadDxf(file);
            e.target.value = "";
          }}
        />
        {preview && preview.segments.length > 0 ? (
          <svg
            viewBox={viewBox}
            className="h-full w-full"
            preserveAspectRatio="xMidYMid meet"
            aria-label={t("pattern.dxfPreviewAria")}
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
                  strokeWidth="1.25"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          </svg>
        ) : garment.technicalSvg ? (
          <img
            src={garment.technicalSvg}
            alt={t("pattern.flatAlt")}
            className="h-full w-auto object-contain opacity-90 transition-transform duration-200 group-hover:scale-[1.03]"
            draggable={false}
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-[var(--ink-muted)]">
            <FileUp className="size-6 text-[var(--accent)]" aria-hidden="true" />
            <span className="atelier-sm font-medium">{t("pattern.dropDxf")}</span>
          </div>
        )}

        <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)]/92 px-3 py-1 atelier-sm font-medium text-[var(--ink)] shadow-sm">
          <FileUp className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{garment.dxfName ? garment.dxfName : t("pattern.uploadDxf")}</span>
        </span>
      </label>

      <div className="flex flex-col gap-3 p-4">
        <SegmentedControl
          value={
            SIZES.includes((garment.sizeBase ?? "M") as SizeBaseChoice)
              ? (garment.sizeBase ?? "M")
              : "M"
          }
          onValueChange={(value) => {
            if (!value) return;
            onConfirm(
              { sizeBase: value as SizeBaseChoice, patternConfirmed: true },
              t("pattern.triggerSize", { size: value }),
            );
          }}
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {SIZES.map((sz) => (
            <SegmentedControlItem
              key={sz}
              value={sz}
              className="ui-segmented-item flex-1 text-center tabular-nums"
            >
              {sz}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <SegmentedControl
          value={garment.avatarStandard ?? "mia_apose"}
          onValueChange={(value) =>
            onConfirm(
              {
                sizeBase: garment.sizeBase ?? "M",
                avatarStandard: value as AvatarStandardChoice,
                patternConfirmed: true,
              },
              t("pattern.triggerAvatar"),
            )
          }
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {AVATAR_STDS.map((av) => (
            <SegmentedControlItem
              key={av.id}
              value={av.id}
              className="ui-segmented-item flex-1 text-center"
            >
              {t(av.labelKey)}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <div className="grid grid-cols-2 gap-3">
          <Slider
            min={38}
            max={135}
            step={1}
            value={garment.garmentLengthCm ?? 58}
            onValueChange={(val) =>
              onConfirm(
                {
                  sizeBase: garment.sizeBase ?? "M",
                  garmentLengthCm: Array.isArray(val) ? val[0] : val,
                  patternConfirmed: true,
                },
                t("pattern.triggerLength"),
              )
            }
            className="ui-slider"
          >
            <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
              <span>{t("pattern.lengthLabel")}</span>
              <span>{garment.garmentLengthCm ?? 58} cm</span>
            </div>
            <SliderControl className="ui-slider-control">
              <SliderTrack className="ui-slider-track">
                <SliderIndicator className="ui-slider-indicator" />
              </SliderTrack>
              <SliderThumb aria-label={t("pattern.lengthAria")} className="ui-slider-thumb" />
            </SliderControl>
          </Slider>

          <Slider
            min={0}
            max={24}
            step={1}
            value={garment.chestEaseCm ?? 6}
            onValueChange={(val) =>
              onConfirm(
                {
                  sizeBase: garment.sizeBase ?? "M",
                  chestEaseCm: Array.isArray(val) ? val[0] : val,
                  patternConfirmed: true,
                },
                t("pattern.triggerChestEase"),
              )
            }
            className="ui-slider"
          >
            <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
              <span>{t("pattern.chestEaseLabel")}</span>
              <span>+{garment.chestEaseCm ?? 6} cm</span>
            </div>
            <SliderControl className="ui-slider-control">
              <SliderTrack className="ui-slider-track">
                <SliderIndicator className="ui-slider-indicator" />
              </SliderTrack>
              <SliderThumb aria-label={t("pattern.chestEaseAria")} className="ui-slider-thumb" />
            </SliderControl>
          </Slider>
        </div>

        <button
          type="button"
          onClick={() =>
            onConfirm(
              { sizeBase: garment.sizeBase ?? "M", patternConfirmed: true },
              t("pattern.triggerLock"),
            )
          }
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Check className="size-3.5" aria-hidden="true" />
          <span>{t("pattern.lockButton")}</span>
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Element 7: Pattern-Ready Atelier Seal (Export Spec)
------------------------------------------------------------------ */
export function ReadySealNode({
  garment,
  handoffPack,
  isPackingHandoff,
  isBatchGenerating,
  batchProgress,
  batchStaleAfterEdit,
  dragHandleProps,
  onExportZipPack,
  onOpenGallery,
  onOpenImageApproval,
  onTriggerBatchGenerate,
}: {
  garment: GarmentPackage;
  evaluation: EvaluationResponse | null;
  handoffPack: HandoffPackReceipt | null;
  isPackingHandoff: boolean;
  isBatchGenerating?: boolean;
  batchProgress?: { done: number; total: number };
  batchStaleAfterEdit?: boolean;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
  onExportZipPack: () => void;
  onOpenGallery: () => void;
  onOpenImageApproval: () => void;
  onTriggerBatchGenerate?: () => void;
}) {
  const { locale, t, displayGarmentTitle, displayColorName } = useI18n();
  const garmentTitle = displayGarmentTitle(garment);
  const silhouetteLabel = garment.silhouette
    ? t(`silhouette.${garment.silhouette}` as MessageKey)
    : t("readySeal.tbd");
  const fabricLabel = garment.fabric
    ? t(`fabric.${garment.fabric}.name` as MessageKey)
    : t("readySeal.tbd");

  const dxfThumbUrl = useMemo(
    () => (garment.dxfPreview ? renderDxfToPngDataUrl(garment.dxfPreview) : null),
    [garment.dxfPreview],
  );

  const packThumbs: Array<{
    src: string;
    label: string;
    role: "reference" | "zoom_in" | "different_angle";
  }> = [];
  if (garment.frontImage) {
    packThumbs.push({
      src: garment.frontImage,
      label: t("readySeal.thumbFront"),
      role: "reference",
    });
  }
  if (garment.backImage) {
    packThumbs.push({
      src: garment.backImage,
      label: t("readySeal.thumbBack"),
      role: "reference",
    });
  }
  if (dxfThumbUrl) {
    packThumbs.push({
      src: dxfThumbUrl,
      label: t("readySeal.thumbDxf"),
      role: "reference",
    });
  } else if (garment.technicalSvg) {
    packThumbs.push({
      src: garment.technicalSvg,
      label: t("readySeal.thumbFlat"),
      role: "reference",
    });
  }
  const visualsByPreset = new Map<string, NonNullable<GarmentPackage["approvalArtifact"]>>();
  for (const a of garment.approvalGallery ?? []) {
    if (!a?.imageUrl || a.status === "rejected" || a.presetId === "missing_back") continue;
    visualsByPreset.set(a.presetId || a.storyCode || a.id, a);
  }
  if (
    garment.approvalArtifact?.imageUrl &&
    garment.approvalArtifact.status !== "rejected" &&
    garment.approvalArtifact.presetId !== "missing_back"
  ) {
    const key =
      garment.approvalArtifact.presetId ||
      garment.approvalArtifact.storyCode ||
      garment.approvalArtifact.id;
    if (
      garment.approvalArtifact.status === "approved" ||
      !visualsByPreset.has(key)
    ) {
      visualsByPreset.set(key, garment.approvalArtifact);
    }
  }
  for (const v of visualsByPreset.values()) {
    if (v.imageUrl && !packThumbs.some((tItem) => tItem.src === v.imageUrl)) {
      const role: "zoom_in" | "different_angle" =
        v.specRole ?? (v.group === "part_macro" ? "zoom_in" : "different_angle");
      const presetFallback = v.presetId
        ? t(`approval.preset.${v.presetId}` as MessageKey)
        : "";
      const caption =
        locale === "en"
          ? v.optionTitleEn || presetFallback || v.focusLabel || v.storyCode || t("readySeal.thumbApproval")
          : v.optionTitle || presetFallback || v.focusLabel || v.storyCode || t("readySeal.thumbApproval");
      packThumbs.push({
        src: v.imageUrl,
        label: caption,
        role,
      });
    }
  }

  const refCount = packThumbs.filter((i) => i.role === "reference").length;
  const zoomCount = packThumbs.filter((i) => i.role === "zoom_in").length;
  const angleCount = packThumbs.filter((i) => i.role === "different_angle").length;
  const detailPlateCount = zoomCount + angleCount;
  const approvedVisual = Boolean(garment.humanApproved) && detailPlateCount > 0;

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <div
        {...dragHandleProps}
        className="flex cursor-grab items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--pass-soft)] px-5 py-4 active:cursor-grabbing"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-full bg-[var(--pass)] text-white">
            <Check className="size-4" strokeWidth={2.8} aria-hidden="true" />
          </span>
          <h3 className="atelier-heading">{t("cardTitle.ready_seal")}</h3>
        </div>
        <GripHorizontal className="size-4 text-[var(--pass)]" aria-hidden="true" />
      </div>

      <div className="flex flex-col gap-3.5 p-4">
        <div className="flex items-center justify-between gap-2 atelier-sm">
          <span className="truncate font-semibold text-[var(--ink)]">
            {garmentTitle}
          </span>
          <span className="shrink-0 tabular-nums text-[var(--ink-muted)]">
            {t("readySeal.imageCount", {
              count: packThumbs.length,
              size: garment.sizeBase ?? "M / US 10",
            })}
          </span>
        </div>

        {/* Design Spec Image Set Breakdown Pill (No JSON) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 atelier-sm">
          <span className="font-semibold text-[var(--ink)] tabular-nums">
            {t("readySeal.setBreakdown", {
              ref: refCount,
              zoom: zoomCount,
              angle: angleCount,
            })}
          </span>
          <span className="rounded-full bg-[var(--pass)] px-2.5 py-0.5 text-[11px] font-semibold text-white">
            {t("readySeal.noJsonBadge")}
          </span>
        </div>

        {/* BIG Design Spec Image Set Grid (Reference + Zoom-In + Different Angle — all plates visible) */}
        <div
          className={
            packThumbs.length > 4
              ? "grid grid-cols-3 gap-2"
              : "grid grid-cols-2 gap-2.5"
          }
        >
          {packThumbs.map((thumb, idx) => {
            const badgeText =
              thumb.role === "zoom_in"
                ? t("readySeal.roleZoom")
                : thumb.role === "different_angle"
                  ? t("readySeal.roleAngle")
                  : t("readySeal.roleRef");
            const badgeBg =
              thumb.role === "zoom_in"
                ? "var(--accent)"
                : thumb.role === "different_angle"
                  ? "var(--pass)"
                  : "var(--ink)";
            return (
              <div
                key={`${thumb.src}-${idx}`}
                className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-canvas)]"
              >
                <img
                  src={thumb.src}
                  alt={thumb.label}
                  className="h-full w-full object-cover object-top"
                  draggable={false}
                />
                <span
                  className="pointer-events-none absolute top-2 left-2 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
                  style={{ backgroundColor: badgeBg }}
                >
                  {badgeText}
                </span>
                <span className="pointer-events-none absolute right-2 bottom-2 left-2 truncate rounded-full bg-[var(--surface)]/92 px-2.5 py-0.5 atelier-sm font-medium text-[var(--ink)] backdrop-blur-xs">
                  {thumb.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Minimal Spec Strip */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-y border-[var(--border)] py-2.5 atelier-sm">
          <div className="flex justify-between gap-2">
            <span className="text-[var(--ink-muted)]">{t("readySeal.specColor")}</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
              <span
                className="size-3 rounded-full border border-black/15"
                style={{ backgroundColor: garment.baseColorHex || "#16151a" }}
              />
              <span>
                {displayColorName(
                  garment.baseColorName,
                  "readySeal.sampledFallback",
                )}
              </span>
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--ink-muted)]">{t("readySeal.specFabric")}</span>
            <span className="truncate font-medium text-[var(--ink)]">
              {fabricLabel}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--ink-muted)]">{t("readySeal.specSilhouette")}</span>
            <span className="truncate font-medium text-[var(--ink)]">
              {silhouetteLabel}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--ink-muted)]">{t("readySeal.specSignoff")}</span>
            <span
              className="font-semibold"
              style={{
                color:
                  approvedVisual && !batchStaleAfterEdit
                    ? "var(--pass)"
                    : "var(--accent)",
              }}
            >
              {approvedVisual
                ? t("readySeal.approvedCount", { count: detailPlateCount })
                : t("readySeal.referenceOnly")}
            </span>
          </div>
        </div>

        {isBatchGenerating ? (
          <button
            type="button"
            onClick={onOpenImageApproval}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150"
          >
            <Sparkles className="size-4 text-[var(--accent)]" aria-hidden="true" />
            <span className="tabular-nums">
              {t("readySeal.batchGenerating", {
                done: batchProgress?.done ?? 0,
                total: batchProgress?.total ?? 5,
              })}
            </span>
          </button>
        ) : !approvedVisual ? (
          <div className="flex flex-col gap-2">
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 atelier-sm font-medium text-[var(--ink)]">
              {t("readySeal.referenceOnlyWarning")}
            </div>
            <button
              type="button"
              onClick={onTriggerBatchGenerate ?? onOpenImageApproval}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-4 py-2.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
            >
              <Sparkles className="size-4 text-[var(--accent)]" aria-hidden="true" />
              <span>{t("readySeal.generateVisual")}</span>
            </button>
          </div>
        ) : batchStaleAfterEdit ? (
          <div className="flex flex-col gap-2">
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 atelier-sm font-medium text-[var(--ink)]">
              {t("readySeal.staleWarning")}
            </div>
            <button
              type="button"
              onClick={onTriggerBatchGenerate ?? onOpenImageApproval}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
            >
              <Sparkles className="size-4 text-[var(--accent)]" aria-hidden="true" />
              <span>{t("readySeal.regenerateBatch")}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenImageApproval}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 atelier-sm font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:border-[var(--ink)] hover:text-[var(--ink)]"
          >
            <Sparkles className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>{t("readySeal.regenerateBatch")}</span>
          </button>
        )}

        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={isPackingHandoff}
            onClick={onExportZipPack}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--pass)] px-5 py-2.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-92 disabled:opacity-60"
          >
            <FolderArchive className="size-4" aria-hidden="true" />
            <span>
              {isPackingHandoff
                ? t("readySeal.packing")
                : t("readySeal.downloadZip")}
            </span>
          </button>

          <button
            type="button"
            disabled={isPackingHandoff}
            onClick={onOpenGallery}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] disabled:opacity-60"
          >
            <Images className="size-4 text-[var(--accent)]" aria-hidden="true" />
            <span>{t("readySeal.openGallery")}</span>
            <ExternalLink className="size-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
          </button>
        </div>

        {handoffPack ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--pass-soft)] px-3 py-2 atelier-sm">
            <span className="font-medium text-[var(--ink)] tabular-nums">
              {t("readySeal.receiptMeta", {
                count: handoffPack.imageCount,
                kb: (handoffPack.zipBytes / 1024).toFixed(0),
              })}
            </span>
            <a
              href={handoffPack.galleryUrl}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-[var(--pass)] underline"
            >
              {t("readySeal.openGalleryLink")}
            </a>
          </div>
        ) : null}
      </div>
    </div>
  );
}
