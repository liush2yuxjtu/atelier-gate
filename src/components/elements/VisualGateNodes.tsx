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
import type {
  FabricChoice,
  GarmentPackage,
  LengthChoice,
  LiningChoice,
  ScopeTargetChoice,
  SilhouetteChoice,
} from "../../lib/types";

interface NodeCommonProps {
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
const SCOPE_TARGET_OPTIONS: ReadonlyArray<readonly [ScopeTargetChoice, string]> = [
  ["top_only", "仅上衣"],
  ["dress_only", "连衣裙"],
  ["full_set", "整套"],
  ["bottom_only", "仅下装"],
];

const SCOPE_TARGET_LABELS: Record<ScopeTargetChoice, string> = {
  top_only: "仅上衣",
  dress_only: "连衣裙",
  full_set: "整套",
  bottom_only: "仅下装",
};

export function ViewPairNode({
  garment,
  probability,
  dragHandleProps,
  sampleBackAsset,
  onUploadPhoto,
  onConfirm,
  onRequestMissingBackImage,
}: NodeCommonProps & {
  sampleBackAsset: string | null;
  onUploadPhoto: (side: "front" | "back", file: File) => void;
  onRequestMissingBackImage: () => void;
}) {
  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title="正背视图"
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
              alt="正面参考"
              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
              draggable={false}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 px-4 text-center">
              <div className="flex size-11 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                <ImagePlus className="size-5" aria-hidden="true" />
              </div>
              <span className="atelier-sm font-medium text-[var(--ink)]">
                上传正面图
              </span>
            </div>
          )}
          <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-[var(--surface)]/88 px-2.5 py-0.5 atelier-sm font-medium text-[var(--ink)] backdrop-blur-xs">
            正面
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
              alt="背面参考"
              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
              draggable={false}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 px-4 text-center">
              <div className="flex size-11 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                <ImagePlus className="size-5" aria-hidden="true" />
              </div>
              <span className="atelier-sm font-medium text-[var(--ink)]">
                补背面图
              </span>
            </div>
          )}
          <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-[var(--surface)]/88 px-2.5 py-0.5 atelier-sm font-medium text-[var(--ink)] backdrop-blur-xs">
            {garment.backImage ? "背面" : "待补背"}
          </span>
        </label>
      </div>

      {/* Non-text Scope & Styling Exclusion Controls */}
      <div className="flex flex-col gap-2.5 border-t border-[var(--border)] px-3.5 py-3">
        <SegmentedControl
          value={garment.scopeTarget ?? "top_only"}
          onValueChange={(value) => {
            const nextScope = value as ScopeTargetChoice;
            onConfirm(
              {
                scopeTarget: nextScope,
                viewsConfirmed: Boolean(garment.frontImage && garment.backImage),
              },
              `目标范围设为${SCOPE_TARGET_LABELS[nextScope] ?? nextScope}`,
            );
          }}
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {SCOPE_TARGET_OPTIONS.map(([val, label]) => (
            <SegmentedControlItem
              key={val}
              value={val}
              className="ui-segmented-item flex-1 text-center"
            >
              {label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onConfirm(
                { excludeLowerGarment: garment.excludeLowerGarment === false },
                "切换剥离下装",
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
            <span>剥离下装</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onConfirm(
                { excludeAccessories: garment.excludeAccessories === false },
                "切换剥离配饰",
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
            <span>剥离发饰包</span>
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
              <span>AI 补全背图</span>
            </button>
            {sampleBackAsset ? (
              <button
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      backImage: sampleBackAsset,
                      viewsConfirmed: true,
                      backNote: "同款背面图",
                    },
                    "已载入背图",
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
              >
                <Upload className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>载入背图</span>
              </button>
            ) : null}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                onConfirm({ viewsConfirmed: true }, "确认正背视图")
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
            >
              <Check className="size-3.5" aria-hidden="true" />
              <span>确认正背视图</span>
            </button>
            <button
              type="button"
              onClick={onRequestMissingBackImage}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
            >
              <Sparkles className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>AI 生图</span>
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
  label: string;
  path: string;
}> = [
  {
    value: "bodycon",
    label: "贴身塑形",
    path: "M 76 28 Q 100 38 124 28 L 136 62 Q 124 94 128 134 Q 134 174 124 224 L 76 224 Q 66 174 72 134 Q 76 94 64 62 Z",
  },
  {
    value: "skimming",
    label: "微松顺身",
    path: "M 72 28 Q 100 36 128 28 L 142 64 Q 132 100 138 142 L 146 224 L 54 224 L 62 142 Q 68 100 58 64 Z",
  },
  {
    value: "draped",
    label: "垂坠流动",
    path: "M 68 28 Q 100 44 132 28 L 148 68 Q 136 106 154 156 Q 164 194 156 226 L 44 226 Q 36 194 46 156 Q 64 106 52 68 Z",
  },
  {
    value: "architectural",
    label: "雕塑廓形",
    path: "M 70 26 L 130 26 L 140 62 L 122 106 L 168 224 L 32 224 L 78 106 L 60 62 Z",
  },
];

export function SilhouetteStageNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: NodeCommonProps) {
  const current = garment.silhouette ?? "skimming";
  const activeOpt =
    SILHOUETTE_OPTIONS.find((item) => item.value === current) ?? SILHOUETTE_OPTIONS[1];
  const easeScaleX = 0.88 + (garment.easeLevel / 100) * 0.24;

  const easeWord =
    garment.easeLevel < 30
      ? "紧贴"
      : garment.easeLevel < 65
        ? "微松"
        : "宽松";

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title="廓形与衣长"
        probability={probability}
        dragHandleProps={dragHandleProps}
      />

      {/* Interactive Morphing Silhouette Stage */}
      <div className="relative flex items-center justify-center bg-[var(--bg-canvas)] px-6 py-5">
        <svg width="200" height="236" viewBox="0 0 200 248" aria-label="廓形动态示意">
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
      <div className="flex flex-col gap-4 p-4">
        <SegmentedControl
          value={current}
          onValueChange={(value) =>
            onConfirm(
              { silhouette: value as SilhouetteChoice, silhouetteConfirmed: true },
              `廓形切换为${SILHOUETTE_OPTIONS.find((o) => o.value === value)?.label ?? value}`,
            )
          }
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {SILHOUETTE_OPTIONS.map((opt) => (
            <SegmentedControlItem
              key={opt.value}
              value={opt.value}
              className="ui-segmented-item flex-1 text-center"
            >
              {opt.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              ["crop", "露腰"],
              ["waist", "齐腰"],
              ["hip", "盖胯"],
              ["tunic", "过臀"],
              ["mini", "短裙"],
              ["midi", "过膝"],
              ["maxi", "及踝"],
              ["high_slit", "高开衩"],
            ] as const
          ).map(([val, label]) => {
            const active = garment.garmentLength === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      silhouette: current,
                      garmentLength: val as LengthChoice,
                      silhouetteConfirmed: true,
                    },
                    `衣长设为${label}`,
                  )
                }
                className="cursor-pointer rounded-xl border px-2 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: active ? "var(--ink)" : "var(--border)",
                  backgroundColor: active
                    ? "var(--ink)"
                    : "var(--surface)",
                  color: active ? "#ffffff" : "var(--ink)",
                }}
              >
                {label}
              </button>
            );
          })}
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
              "微调松紧余量",
            )
          }
          className="ui-slider"
        >
          <div className="flex items-center justify-between atelier-sm text-[var(--ink-muted)]">
            <span>贴身</span>
            <span>宽松呼吸感</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label="松紧余量" className="ui-slider-thumb" />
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
  name: string;
  feel: string;
  gradient: string;
  drape: number;
  stretch: number;
  gsm: number;
}> = [
  {
    id: "satin",
    name: "真丝缎",
    feel: "丝滑垂坠",
    gradient: "linear-gradient(135deg, #27292e 0%, #636773 48%, #1d1f23 100%)",
    drape: 92,
    stretch: 28,
    gsm: 135,
  },
  {
    id: "jersey",
    name: "弹力针织",
    feel: "柔贴高弹",
    gradient: "linear-gradient(135deg, #32373d 0%, #4d555e 55%, #24282d 100%)",
    drape: 78,
    stretch: 86,
    gsm: 190,
  },
  {
    id: "rib_knit",
    name: "坑条罗纹",
    feel: "竖纹回弹",
    gradient: "repeating-linear-gradient(90deg, #3c3a40 0 4px, #58555f 4px 8px)",
    drape: 58,
    stretch: 92,
    gsm: 245,
  },
  {
    id: "twill",
    name: "斜纹梭织",
    feel: "立骨有型",
    gradient: "linear-gradient(135deg, #dfd7c4 0%, #f3efe4 52%, #cbc1ab 100%)",
    drape: 24,
    stretch: 14,
    gsm: 260,
  },
  {
    id: "poplin",
    name: "纯棉府绸",
    feel: "干爽挺括",
    gradient: "linear-gradient(135deg, #f3f1eb 0%, #ffffff 50%, #e1ddd2 100%)",
    drape: 34,
    stretch: 10,
    gsm: 130,
  },
  {
    id: "denim",
    name: "丹宁牛仔",
    feel: "厚实耐磨",
    gradient: "linear-gradient(135deg, #2b425c 0%, #4a6b8a 52%, #1d2f42 100%)",
    drape: 16,
    stretch: 18,
    gsm: 360,
  },
  {
    id: "lace_mesh",
    name: "蕾丝网纱",
    feel: "轻透微弹",
    gradient: "linear-gradient(135deg, #d7b278 0%, #f0d8a8 52%, #b98d4f 100%)",
    drape: 66,
    stretch: 76,
    gsm: 110,
  },
  {
    id: "chiffon",
    name: "轻盈雪纺",
    feel: "飘逸微透",
    gradient: "linear-gradient(135deg, #ebe4ec 0%, #fbf7fc 55%, #d6cad8 100%)",
    drape: 95,
    stretch: 12,
    gsm: 95,
  },
  {
    id: "heavy_knit",
    name: "毛衣针织",
    feel: "丰盈包覆",
    gradient: "linear-gradient(135deg, #5d5148 0%, #86766a 50%, #453c35 100%)",
    drape: 45,
    stretch: 64,
    gsm: 340,
  },
  {
    id: "french_terry",
    name: "卫衣毛圈",
    feel: "软糯有骨",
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
}: NodeCommonProps) {
  const amp = 6 + (garment.drapeLevel / 100) * 20;
  const freq = 1 + (garment.stretchLevel / 100) * 1.4;
  const wavePath = `M 0 36 Q ${40 / freq} ${36 - amp}, ${80 / freq} 36 T ${160 / freq} 36 T ${240 / freq} 36 T 360 36`;

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title="面料垂坠与弹力"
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
          aria-label="面料垂坠波纹"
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
      <div className="grid grid-cols-2 gap-2.5 p-4">
        {FABRIC_SWATCHES.map((swatch) => {
          const selected = garment.fabric === swatch.id;
          return (
            <motion.button
              key={swatch.id}
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() =>
                onConfirm(
                  {
                    fabric: swatch.id,
                    drapeLevel: swatch.drape,
                    stretchLevel: swatch.stretch,
                    gsmWeight: swatch.gsm,
                    fabricConfirmed: true,
                  },
                  `面料选择${swatch.name}`,
                )
              }
              className="flex cursor-pointer items-center gap-3 rounded-2xl border p-2.5 text-left transition-colors duration-150"
              style={{
                borderColor: selected ? "var(--ink)" : "var(--border)",
                backgroundColor: selected ? "var(--surface-subtle)" : "var(--surface)",
              }}
            >
              <span
                className="size-10 shrink-0 rounded-xl shadow-inner"
                style={{ background: swatch.gradient }}
              />
              <span className="min-w-0">
                <span className="block truncate atelier-sm font-semibold text-[var(--ink)]">
                  {swatch.name}
                </span>
                <span className="block truncate atelier-sm text-[var(--ink-muted)]">
                  {swatch.feel}
                </span>
              </span>
            </motion.button>
          );
        })}
      </div>

      {/* Lining & Drape Qualitative Controls */}
      <div className="flex flex-col gap-3 border-t border-[var(--border)] px-4 py-3.5">
        <SegmentedControl
          value={garment.lining}
          onValueChange={(value) =>
            onConfirm(
              {
                fabric: garment.fabric ?? "satin",
                lining: value as LiningChoice,
                fabricConfirmed: true,
              },
              "确认里衬与透视层级",
            )
          }
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {(
            [
              ["full_lined", "全里不透"],
              ["half_lined", "半里内衬"],
              ["unlined_sheer", "无里微透"],
            ] as const
          ).map(([val, label]) => (
            <SegmentedControlItem
              key={val}
              value={val}
              className="ui-segmented-item flex-1 text-center"
            >
              {label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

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
              "调整面料垂坠感",
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
            <span>垂坠度</span>
            <span>{garment.drapeLevel}</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label="面料垂坠感" className="ui-slider-thumb" />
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
              "调整弹力回弹",
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
            <span>弹力回弹</span>
            <span>{garment.stretchLevel}</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label="面料弹力回弹" className="ui-slider-thumb" />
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
              "调整克重厚度",
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
            <span>克重厚度</span>
            <span>{garment.gsmWeight ?? 200} GSM</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label="面料克重" className="ui-slider-thumb" />
          </SliderControl>
        </Slider>
      </div>
    </div>
  );
}
