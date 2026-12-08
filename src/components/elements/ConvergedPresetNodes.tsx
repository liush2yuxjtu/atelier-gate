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
import { Check, GripHorizontal } from "lucide-react";
import { motion } from "motion/react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useI18n, type MessageKey } from "../../lib/i18n";
import type {
  CorsetChoice,
  CuffFinishChoice,
  GarmentPackage,
  RuchingChoice,
  RuchingZoneChoice,
  SleeveChoice,
  SleeveCutChoice,
  StrapChoice,
} from "../../lib/types";

interface ConvergedNodeProps {
  garment: GarmentPackage;
  probability: number;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
  onConfirm: (patch: Partial<GarmentPackage>, triggerLabel: string) => void;
}

function PresetHeader({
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
   Converged Card A: Sleeve & Armhole Ease (JEV #1 bucket · 18.9%)
------------------------------------------------------------------ */
const SLEEVE_OPTS: Array<{ id: SleeveChoice; labelKey: MessageKey; d: string }> = [
  { id: "sleeveless", labelKey: "sleeve.style.sleeveless", d: "M 54 34 L 146 34 L 142 74 L 148 134 L 52 134 L 58 74 Z" },
  { id: "cap_sleeve", labelKey: "sleeve.style.cap_sleeve", d: "M 54 34 L 146 34 L 166 50 L 154 64 L 142 62 L 148 134 L 52 134 L 58 62 L 46 64 L 34 50 Z" },
  { id: "short_cap", labelKey: "sleeve.style.short_cap", d: "M 54 34 L 146 34 L 176 62 L 160 80 L 142 68 L 148 134 L 52 134 L 58 68 L 40 80 L 24 62 Z" },
  { id: "three_quarter", labelKey: "sleeve.style.three_quarter", d: "M 54 34 L 146 34 L 184 96 L 166 106 L 142 68 L 148 134 L 52 134 L 58 68 L 34 106 L 16 96 Z" },
  { id: "wrist_long", labelKey: "sleeve.style.wrist_long", d: "M 54 34 L 146 34 L 190 128 L 172 134 L 142 68 L 148 134 L 52 134 L 58 68 L 28 134 L 10 128 Z" },
];

const SLEEVE_CUTS: Array<{ id: SleeveCutChoice; labelKey: MessageKey }> = [
  { id: "set_in", labelKey: "sleeve.cut.set_in" },
  { id: "drop_shoulder", labelKey: "sleeve.cut.drop_shoulder" },
  { id: "raglan", labelKey: "sleeve.cut.raglan" },
  { id: "bishop_puff", labelKey: "sleeve.cut.bishop_puff" },
  { id: "bell_flare", labelKey: "sleeve.cut.bell_flare" },
  { id: "dolman", labelKey: "sleeve.cut.dolman" },
];

const CUFF_FINISHES: Array<{ id: CuffFinishChoice; labelKey: MessageKey }> = [
  { id: "straight_hem", labelKey: "sleeve.cuff.straight_hem" },
  { id: "rib_cuff", labelKey: "sleeve.cuff.rib_cuff" },
  { id: "elastic_gather", labelKey: "sleeve.cuff.elastic_gather" },
  { id: "button_cuff", labelKey: "sleeve.cuff.button_cuff" },
  { id: "slit_thumbhole", labelKey: "sleeve.cuff.slit_thumbhole" },
];

export function SleeveArmholeNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: ConvergedNodeProps) {
  const { t } = useI18n();
  const active =
    SLEEVE_OPTS.find((s) => s.id === garment.sleeveStyle) ?? SLEEVE_OPTS[3];
  const easeScaleY = 0.94 + (garment.armholeEase / 100) * 0.14;

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <PresetHeader
        title={t("card.sleeve_armhole")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />
      <div className="flex items-center justify-center bg-[var(--bg-canvas)] px-6 py-4">
        <svg width="200" height="150" viewBox="0 0 200 150" aria-label={t("sleeve.svgAria")}>
          <motion.g
            animate={{ scaleY: easeScaleY }}
            transition={{ type: "spring", stiffness: 240, damping: 24 }}
            style={{ originX: "100px", originY: "34px" }}
          >
            <motion.path
              d={active.d}
              initial={{ d: active.d }}
              animate={{ d: active.d }}
              transition={{ type: "spring", stiffness: 220, damping: 25 }}
              fill="var(--ink)"
              fillOpacity={0.08}
              stroke="var(--ink)"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </motion.g>
          <circle cx="58" cy="68" r="4" fill="var(--accent)" />
          <circle cx="142" cy="68" r="4" fill="var(--accent)" />
        </svg>
      </div>

      <div className="flex flex-col gap-3.5 p-4">
        <SegmentedControl
          value={garment.sleeveStyle}
          onValueChange={(value) => {
            if (!value) return;
            const opt = SLEEVE_OPTS.find((s) => s.id === value);
            onConfirm(
              { sleeveStyle: value as SleeveChoice, sleeveConfirmed: true },
              t("sleeve.triggerStyle", { label: opt ? t(opt.labelKey) : value }),
            );
          }}
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {SLEEVE_OPTS.map((opt) => (
            <SegmentedControlItem
              key={opt.id}
              value={opt.id}
              className="ui-segmented-item flex-1 text-center"
            >
              {t(opt.labelKey)}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <div className="grid grid-cols-6 gap-1">
          {SLEEVE_CUTS.map((cut) => {
            const activeCut = (garment.sleeveCut ?? "set_in") === cut.id;
            const label = t(cut.labelKey);
            return (
              <button
                key={cut.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    { sleeveCut: cut.id, sleeveConfirmed: true },
                    t("sleeve.triggerCut", { label }),
                  )
                }
                className="cursor-pointer rounded-xl border px-1 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: activeCut ? "var(--ink)" : "var(--border)",
                  backgroundColor: activeCut ? "var(--ink)" : "var(--surface)",
                  color: activeCut ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-5 gap-1">
          {CUFF_FINISHES.map((cuff) => {
            const activeCuff = (garment.cuffFinish ?? "straight_hem") === cuff.id;
            const label = t(cuff.labelKey);
            return (
              <button
                key={cuff.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    { cuffFinish: cuff.id, sleeveConfirmed: true },
                    t("sleeve.triggerCuff", { label }),
                  )
                }
                className="cursor-pointer rounded-xl border px-1 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: activeCuff ? "var(--ink)" : "var(--border)",
                  backgroundColor: activeCuff ? "var(--surface-subtle)" : "var(--surface)",
                  color: "var(--ink)",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <Slider
          min={10}
          max={90}
          step={1}
          value={garment.armholeEase}
          onValueChange={(val) =>
            onConfirm(
              {
                armholeEase: Array.isArray(val) ? val[0] : val,
                sleeveConfirmed: true,
              },
              t("sleeve.triggerEase"),
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)]">
            <span>{t("sleeve.sliderMin")}</span>
            <span>{t("sleeve.sliderMax")}</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label={t("sleeve.sliderAria")} className="ui-slider-thumb" />
          </SliderControl>
        </Slider>

        <button
          type="button"
          onClick={() =>
            onConfirm(
              {
                sleeveStyle: garment.sleeveStyle,
                armholeEase: garment.armholeEase,
                sleeveConfirmed: true,
              },
              t("sleeve.triggerConfirm", { label: t(active.labelKey) }),
            )
          }
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Check className="size-3.5" aria-hidden="true" />
          <span>{t("sleeve.confirmButton")}</span>
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Converged Card B: Strap & Off-Shoulder Anchor (JEV #3 · 11.6%)
------------------------------------------------------------------ */
const STRAP_OPTS: Array<{ id: StrapChoice; labelKey: MessageKey; d: string }> = [
  { id: "spaghetti", labelKey: "strap.spaghetti", d: "M 64 18 L 64 58 M 136 18 L 136 58 M 48 58 Q 100 72 152 58 L 146 124 L 54 124 Z" },
  { id: "halter_tie", labelKey: "strap.halter_tie", d: "M 86 16 L 56 64 M 114 16 L 144 64 M 86 16 Q 100 24 114 16 M 56 64 L 144 64 L 140 124 L 60 124 Z" },
  { id: "off_shoulder", labelKey: "strap.off_shoulder", d: "M 26 62 Q 100 50 174 62 L 166 86 L 146 82 L 142 124 L 58 124 L 54 82 L 34 86 Z" },
  { id: "strapless_grip", labelKey: "strap.strapless_grip", d: "M 52 60 Q 76 48 100 66 Q 124 48 148 60 L 142 124 L 58 124 Z" },
];

export function StrapShoulderNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: ConvergedNodeProps) {
  const { t } = useI18n();
  const active =
    STRAP_OPTS.find((s) => s.id === garment.strapStyle) ?? STRAP_OPTS[1];

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <PresetHeader
        title={t("cardTitle.strap_shoulder")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />
      <div className="flex items-center justify-center bg-[var(--bg-canvas)] px-6 py-4">
        <svg width="200" height="140" viewBox="0 0 200 140" aria-label={t("strap.svgAria")}>
          <line
            x1="28"
            y1="44"
            x2="172"
            y2="44"
            stroke="var(--border-strong)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <motion.path
            d={active.d}
            initial={{ d: active.d }}
            animate={{ d: active.d }}
            transition={{ type: "spring", stiffness: 220, damping: 24 }}
            fill="var(--ink)"
            fillOpacity={0.08}
            stroke="var(--ink)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="grid grid-cols-2 gap-2.5 p-4">
        {STRAP_OPTS.map((opt) => {
          const selected = garment.strapStyle === opt.id;
          const label = t(opt.labelKey);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                onConfirm(
                  { strapStyle: opt.id, trimConfirmed: true },
                  t("strap.triggerSelect", { label }),
                )
              }
              className="cursor-pointer rounded-2xl border px-3 py-2.5 atelier-sm font-semibold transition-colors duration-150"
              style={{
                borderColor: selected ? "var(--ink)" : "var(--border)",
                backgroundColor: selected ? "var(--surface-subtle)" : "var(--surface)",
                color: "var(--ink)",
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Converged Card C: Corset Boning & Darts (JEV 1.000 precision!)
------------------------------------------------------------------ */
const CORSET_OPTS: Array<{ id: CorsetChoice; labelKey: MessageKey; bones: number[] }> = [
  { id: "none", labelKey: "corset.none", bones: [] },
  { id: "front_twin", labelKey: "corset.front_twin", bones: [82, 118] },
  { id: "full_boned", labelKey: "corset.full_boned", bones: [62, 82, 100, 118, 138] },
  { id: "cup_darts", labelKey: "corset.cup_darts", bones: [74, 100, 126] },
];

export function CorsetShapingNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: ConvergedNodeProps) {
  const { t } = useI18n();
  const active =
    CORSET_OPTS.find((c) => c.id === garment.corsetBoning) ?? CORSET_OPTS[1];

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <PresetHeader
        title={t("cardTitle.corset_shaping")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />
      <div className="flex items-center justify-center bg-[var(--bg-canvas)] px-6 py-4">
        <svg width="200" height="148" viewBox="0 0 200 148" aria-label={t("corset.svgAria")}>
          <path
            d="M 56 26 Q 78 16 100 32 Q 122 16 144 26 L 136 122 Q 100 138 64 122 Z"
            fill="var(--ink)"
            fillOpacity={0.07}
            stroke="var(--ink)"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {active.bones.map((bx) => (
            <motion.line
              key={bx}
              x1={bx}
              y1={30}
              x2={bx === 100 ? 100 : bx < 100 ? bx + 6 : bx - 6}
              y2={122}
              initial={{ opacity: 0, pathLength: 0 }}
              animate={{ opacity: 1, pathLength: 1 }}
              transition={{ duration: 0.28 }}
              stroke="var(--accent)"
              strokeWidth="2.2"
              strokeDasharray="5 3"
              strokeLinecap="round"
            />
          ))}
        </svg>
      </div>
      <div className="grid grid-cols-2 gap-2.5 p-4">
        {CORSET_OPTS.map((opt) => {
          const selected = garment.corsetBoning === opt.id;
          const label = t(opt.labelKey);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                onConfirm(
                  { corsetBoning: opt.id, silhouetteConfirmed: true },
                  t("corset.triggerSelect", { label }),
                )
              }
              className="cursor-pointer rounded-2xl border px-3 py-2.5 atelier-sm font-semibold transition-colors duration-150"
              style={{
                borderColor: selected ? "var(--ink)" : "var(--border)",
                backgroundColor: selected ? "var(--surface-subtle)" : "var(--surface)",
                color: "var(--ink)",
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Converged Card D: Ruching, Pleats & Elastic Shirring (JEV #7 · 6.7%)
------------------------------------------------------------------ */
const RUCHING_OPTS: Array<{ id: RuchingChoice; labelKey: MessageKey }> = [
  { id: "smooth", labelKey: "ruching.style.smooth" },
  { id: "side_gather", labelKey: "ruching.style.side_gather" },
  { id: "center_drawstring", labelKey: "ruching.style.center_drawstring" },
  { id: "elastic_shirred", labelKey: "ruching.style.elastic_shirred" },
  { id: "box_pleat", labelKey: "ruching.style.box_pleat" },
  { id: "accordion_pleat", labelKey: "ruching.style.accordion_pleat" },
];

const RUCHING_ZONES: Array<{ id: RuchingZoneChoice; labelKey: MessageKey }> = [
  { id: "center_bust", labelKey: "ruching.zone.center_bust" },
  { id: "side_waist", labelKey: "ruching.zone.side_waist" },
  { id: "shoulder_cap", labelKey: "ruching.zone.shoulder_cap" },
  { id: "all_over", labelKey: "ruching.zone.all_over" },
];

export function RuchingPleatsNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: ConvergedNodeProps) {
  const { t } = useI18n();
  const count =
    garment.ruchingStyle === "smooth"
      ? 1
      : Math.max(3, Math.round(3 + (garment.ruchingDensity / 100) * 6));
  const lines = Array.from({ length: count }, (_, idx) => {
    const y = 24 + (idx / Math.max(1, count - 1)) * 72;
    const amp = garment.ruchingStyle === "smooth" ? 2 : garment.ruchingStyle === "accordion_pleat" ? 12 : 8;
    const d =
      garment.ruchingStyle === "accordion_pleat"
        ? `M 16 ${y} L 56 ${y - amp} L 96 ${y + amp} L 136 ${y - amp} L 176 ${y + amp} L 216 ${y}`
        : `M 16 ${y} Q 66 ${y - amp} 116 ${y} T 216 ${y}`;
    return { idx, d };
  });

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <PresetHeader
        title={t("cardTitle.ruching_pleats")}
        probability={probability}
        dragHandleProps={dragHandleProps}
      />
      <div className="flex items-center justify-center bg-[var(--bg-canvas)] px-5 py-4">
        <svg width="232" height="118" viewBox="0 0 232 118" aria-label={t("ruching.svgAria")}>
          {lines.map((line) => (
            <motion.path
              key={line.idx}
              d={line.d}
              initial={{ d: line.d }}
              animate={{ d: line.d }}
              transition={{ type: "spring", stiffness: 210, damping: 24 }}
              fill="none"
              stroke={line.idx % 2 === 0 ? "var(--ink)" : "var(--accent)"}
              strokeOpacity={line.idx % 2 === 0 ? 0.85 : 0.55}
              strokeWidth="2"
              strokeLinecap="round"
            />
          ))}
        </svg>
      </div>

      <div className="flex flex-col gap-3 p-4">
        <div className="grid grid-cols-3 gap-1.5">
          {RUCHING_OPTS.map((opt) => {
            const active = garment.ruchingStyle === opt.id;
            const label = t(opt.labelKey);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    { ruchingStyle: opt.id, trimConfirmed: true },
                    t("ruching.triggerStyle", { label }),
                  )
                }
                className="cursor-pointer rounded-xl border px-2 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: active ? "var(--ink)" : "var(--border)",
                  backgroundColor: active ? "var(--ink)" : "var(--surface)",
                  color: active ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <SegmentedControl
          value={garment.ruchingZone ?? "side_waist"}
          onValueChange={(value) =>
            onConfirm(
              { ruchingZone: value as RuchingZoneChoice, trimConfirmed: true },
              t("ruching.triggerZone"),
            )
          }
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {RUCHING_ZONES.map((z) => (
            <SegmentedControlItem
              key={z.id}
              value={z.id}
              className="ui-segmented-item flex-1 text-center"
            >
              {t(z.labelKey)}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <Slider
          min={10}
          max={95}
          step={1}
          value={garment.ruchingDensity}
          onValueChange={(val) =>
            onConfirm(
              {
                ruchingDensity: Array.isArray(val) ? val[0] : val,
                trimConfirmed: true,
              },
              t("ruching.triggerDensity"),
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)]">
            <span>{t("ruching.sliderMin")}</span>
            <span>{t("ruching.sliderMax")}</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label={t("ruching.sliderAria")} className="ui-slider-thumb" />
          </SliderControl>
        </Slider>
      </div>
    </div>
  );
}
