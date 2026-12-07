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
const SLEEVE_OPTS: Array<{ id: SleeveChoice; label: string; d: string }> = [
  { id: "sleeveless", label: "无袖", d: "M 54 34 L 146 34 L 142 74 L 148 134 L 52 134 L 58 74 Z" },
  { id: "cap_sleeve", label: "盖袖", d: "M 54 34 L 146 34 L 166 50 L 154 64 L 142 62 L 148 134 L 52 134 L 58 62 L 46 64 L 34 50 Z" },
  { id: "short_cap", label: "短袖", d: "M 54 34 L 146 34 L 176 62 L 160 80 L 142 68 L 148 134 L 52 134 L 58 68 L 40 80 L 24 62 Z" },
  { id: "three_quarter", label: "七分", d: "M 54 34 L 146 34 L 184 96 L 166 106 L 142 68 L 148 134 L 52 134 L 58 68 L 34 106 L 16 96 Z" },
  { id: "wrist_long", label: "长袖", d: "M 54 34 L 146 34 L 190 128 L 172 134 L 142 68 L 148 134 L 52 134 L 58 68 L 28 134 L 10 128 Z" },
];

const SLEEVE_CUTS: Array<{ id: SleeveCutChoice; label: string }> = [
  { id: "set_in", label: "正肩" },
  { id: "drop_shoulder", label: "落肩" },
  { id: "raglan", label: "插肩" },
  { id: "bishop_puff", label: "灯笼" },
  { id: "bell_flare", label: "喇叭" },
  { id: "dolman", label: "蝙蝠" },
];

const CUFF_FINISHES: Array<{ id: CuffFinishChoice; label: string }> = [
  { id: "straight_hem", label: "直筒" },
  { id: "rib_cuff", label: "螺纹" },
  { id: "elastic_gather", label: "橡筋" },
  { id: "button_cuff", label: "扣克夫" },
  { id: "slit_thumbhole", label: "开衩" },
];

export function SleeveArmholeNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: ConvergedNodeProps) {
  const active =
    SLEEVE_OPTS.find((s) => s.id === garment.sleeveStyle) ?? SLEEVE_OPTS[3];
  const easeScaleY = 0.94 + (garment.armholeEase / 100) * 0.14;

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <PresetHeader
        title="袖型与袖口"
        probability={probability}
        dragHandleProps={dragHandleProps}
      />
      <div className="flex items-center justify-center bg-[var(--bg-canvas)] px-6 py-4">
        <svg width="200" height="150" viewBox="0 0 200 150" aria-label="袖长与袖窿动态示意">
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
          onValueChange={(value) =>
            onConfirm(
              { sleeveStyle: value as SleeveChoice, sleeveConfirmed: true },
              `袖型选择${SLEEVE_OPTS.find((s) => s.id === value)?.label ?? value}`,
            )
          }
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {SLEEVE_OPTS.map((opt) => (
            <SegmentedControlItem
              key={opt.id}
              value={opt.id}
              className="ui-segmented-item flex-1 text-center"
            >
              {opt.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <div className="grid grid-cols-6 gap-1">
          {SLEEVE_CUTS.map((cut) => {
            const activeCut = (garment.sleeveCut ?? "set_in") === cut.id;
            return (
              <button
                key={cut.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    { sleeveCut: cut.id, sleeveConfirmed: true },
                    `肩线袖型设为${cut.label}`,
                  )
                }
                className="cursor-pointer rounded-xl border px-1 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: activeCut ? "var(--ink)" : "var(--border)",
                  backgroundColor: activeCut ? "var(--ink)" : "var(--surface)",
                  color: activeCut ? "#ffffff" : "var(--ink)",
                }}
              >
                {cut.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-5 gap-1">
          {CUFF_FINISHES.map((cuff) => {
            const activeCuff = (garment.cuffFinish ?? "straight_hem") === cuff.id;
            return (
              <button
                key={cuff.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    { cuffFinish: cuff.id, sleeveConfirmed: true },
                    `袖口工艺设为${cuff.label}`,
                  )
                }
                className="cursor-pointer rounded-xl border px-1 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: activeCuff ? "var(--ink)" : "var(--border)",
                  backgroundColor: activeCuff ? "var(--surface-subtle)" : "var(--surface)",
                  color: "var(--ink)",
                }}
              >
                {cuff.label}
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
              "微调袖窿与小臂余量",
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)]">
            <span>贴臂收口</span>
            <span>抬臂舒展</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label="袖窿松量" className="ui-slider-thumb" />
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
              `确认袖型${active.label}`,
            )
          }
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Check className="size-3.5" aria-hidden="true" />
          <span>确认袖型</span>
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Converged Card B: Strap & Off-Shoulder Anchor (JEV #3 · 11.6%)
------------------------------------------------------------------ */
const STRAP_OPTS: Array<{ id: StrapChoice; label: string; d: string }> = [
  { id: "spaghetti", label: "细肩带", d: "M 64 18 L 64 58 M 136 18 L 136 58 M 48 58 Q 100 72 152 58 L 146 124 L 54 124 Z" },
  { id: "halter_tie", label: "挂脖系带", d: "M 86 16 L 56 64 M 114 16 L 144 64 M 86 16 Q 100 24 114 16 M 56 64 L 144 64 L 140 124 L 60 124 Z" },
  { id: "off_shoulder", label: "一字露肩", d: "M 26 62 Q 100 50 174 62 L 166 86 L 146 82 L 142 124 L 58 124 L 54 82 L 34 86 Z" },
  { id: "strapless_grip", label: "抹胸防滑", d: "M 52 60 Q 76 48 100 66 Q 124 48 148 60 L 142 124 L 58 124 Z" },
];

export function StrapShoulderNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: ConvergedNodeProps) {
  const active =
    STRAP_OPTS.find((s) => s.id === garment.strapStyle) ?? STRAP_OPTS[1];

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <PresetHeader
        title="肩带与露肩锚点"
        probability={probability}
        dragHandleProps={dragHandleProps}
      />
      <div className="flex items-center justify-center bg-[var(--bg-canvas)] px-6 py-4">
        <svg width="200" height="140" viewBox="0 0 200 140" aria-label="肩带承重锚点示意">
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
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                onConfirm(
                  { strapStyle: opt.id, trimConfirmed: true },
                  `肩部锚点选择${opt.label}`,
                )
              }
              className="cursor-pointer rounded-2xl border px-3 py-2.5 atelier-sm font-semibold transition-colors duration-150"
              style={{
                borderColor: selected ? "var(--ink)" : "var(--border)",
                backgroundColor: selected ? "var(--surface-subtle)" : "var(--surface)",
                color: "var(--ink)",
              }}
            >
              {opt.label}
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
const CORSET_OPTS: Array<{ id: CorsetChoice; label: string; bones: number[] }> = [
  { id: "none", label: "自然无骨", bones: [] },
  { id: "front_twin", label: "前片双骨", bones: [82, 118] },
  { id: "full_boned", label: "全周鱼骨", bones: [62, 82, 100, 118, 138] },
  { id: "cup_darts", label: "立体胸杯省", bones: [74, 100, 126] },
];

export function CorsetShapingNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: ConvergedNodeProps) {
  const active =
    CORSET_OPTS.find((c) => c.id === garment.corsetBoning) ?? CORSET_OPTS[1];

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <PresetHeader
        title="束身鱼骨与省道"
        probability={probability}
        dragHandleProps={dragHandleProps}
      />
      <div className="flex items-center justify-center bg-[var(--bg-canvas)] px-6 py-4">
        <svg width="200" height="148" viewBox="0 0 200 148" aria-label="束身鱼骨通道示意">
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
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                onConfirm(
                  { corsetBoning: opt.id, silhouetteConfirmed: true },
                  `束身塑形选择${opt.label}`,
                )
              }
              className="cursor-pointer rounded-2xl border px-3 py-2.5 atelier-sm font-semibold transition-colors duration-150"
              style={{
                borderColor: selected ? "var(--ink)" : "var(--border)",
                backgroundColor: selected ? "var(--surface-subtle)" : "var(--surface)",
                color: "var(--ink)",
              }}
            >
              {opt.label}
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
const RUCHING_OPTS: Array<{ id: RuchingChoice; label: string }> = [
  { id: "smooth", label: "无褶" },
  { id: "side_gather", label: "腰侧褶" },
  { id: "center_drawstring", label: "前中抽绳" },
  { id: "elastic_shirred", label: "橡筋缩褶" },
  { id: "box_pleat", label: "工字褶" },
  { id: "accordion_pleat", label: "风琴褶" },
];

const RUCHING_ZONES: Array<{ id: RuchingZoneChoice; label: string }> = [
  { id: "center_bust", label: "胸中" },
  { id: "side_waist", label: "腰侧" },
  { id: "shoulder_cap", label: "肩头" },
  { id: "all_over", label: "全身" },
];

export function RuchingPleatsNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: ConvergedNodeProps) {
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
        title="抽褶、打褶与橡筋"
        probability={probability}
        dragHandleProps={dragHandleProps}
      />
      <div className="flex items-center justify-center bg-[var(--bg-canvas)] px-5 py-4">
        <svg width="232" height="118" viewBox="0 0 232 118" aria-label="褶皱密度动态示意">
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
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    { ruchingStyle: opt.id, trimConfirmed: true },
                    `褶皱设为${opt.label}`,
                  )
                }
                className="cursor-pointer rounded-xl border px-2 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: active ? "var(--ink)" : "var(--border)",
                  backgroundColor: active ? "var(--ink)" : "var(--surface)",
                  color: active ? "#ffffff" : "var(--ink)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <SegmentedControl
          value={garment.ruchingZone ?? "side_waist"}
          onValueChange={(value) =>
            onConfirm(
              { ruchingZone: value as RuchingZoneChoice, trimConfirmed: true },
              "调整褶皱位置",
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
              {z.label}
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
              "微调抽褶疏密感",
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)]">
            <span>疏朗自然</span>
            <span>细密饱满</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label="褶皱密度" className="ui-slider-thumb" />
          </SliderControl>
        </Slider>
      </div>
    </div>
  );
}
