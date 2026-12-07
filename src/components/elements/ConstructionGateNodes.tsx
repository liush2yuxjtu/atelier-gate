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
  SizeBaseChoice,
} from "../../lib/types";
import { DecisionTrace } from "../ai-elements";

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
   Element 4: Closure & Back Construction Studio (Animated Vectors)
------------------------------------------------------------------ */
const CLOSURE_OPTIONS: Array<{
  id: ClosureChoice;
  label: string;
  defaultLoc: ClosureLocationChoice;
  defaultHw: HardwareFinishChoice;
  renderSvg: (active: boolean) => React.JSX.Element;
}> = [
  {
    id: "pull_on",
    label: "高弹套穿",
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
    label: "后中隐拉",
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
    label: "侧缝隐拉",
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
    label: "前中半拉链",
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
    label: "前全拉链",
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
    label: "前排门襟扣",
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
    label: "束身绑带",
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
    label: "露背系带",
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

const CLOSURE_LOCS: Array<{ id: ClosureLocationChoice; label: string }> = [
  { id: "none", label: "无" },
  { id: "center_front", label: "前中" },
  { id: "center_back", label: "后中" },
  { id: "left_side", label: "左侧" },
];

const HARDWARE_OPTS: Array<{ id: HardwareFinishChoice; label: string }> = [
  { id: "none", label: "无五金" },
  { id: "dyed_to_match", label: "同色" },
  { id: "silver_metal", label: "亮银" },
  { id: "matte_black", label: "哑黑" },
  { id: "antique_brass", label: "古铜" },
];

export function ClosureStudioNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: NodeCommonProps) {
  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title="穿脱与五金"
        probability={probability}
        dragHandleProps={dragHandleProps}
      />

      <div className="flex flex-col gap-3 p-4">
        <div className="grid grid-cols-2 gap-2">
          {CLOSURE_OPTIONS.map((opt) => {
            const selected = garment.closure === opt.id;
            return (
              <motion.button
                key={opt.id}
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                onClick={() =>
                  onConfirm(
                    {
                      closure: opt.id,
                      closureLocation: opt.defaultLoc,
                      hardwareFinish: opt.defaultHw,
                      closureConfirmed: true,
                    },
                    `穿脱设为${opt.label}`,
                  )
                }
                className="flex cursor-pointer items-center gap-2 rounded-2xl border px-2.5 py-2 text-left transition-colors duration-150"
                style={{
                  borderColor: selected ? "var(--ink)" : "var(--border)",
                  backgroundColor: selected
                    ? "var(--surface-subtle)"
                    : "var(--surface)",
                  color: "var(--ink)",
                }}
              >
                <span className="shrink-0">{opt.renderSvg(selected)}</span>
                <span className="truncate atelier-sm font-semibold">{opt.label}</span>
              </motion.button>
            );
          })}
        </div>

        <SegmentedControl
          value={garment.closureLocation ?? "none"}
          onValueChange={(value) =>
            onConfirm(
              {
                closure: garment.closure ?? "pull_on",
                closureLocation: value as ClosureLocationChoice,
                closureConfirmed: true,
              },
              "确认开合位置",
            )
          }
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {CLOSURE_LOCS.map((loc) => (
            <SegmentedControlItem
              key={loc.id}
              value={loc.id}
              className="ui-segmented-item flex-1 text-center"
            >
              {loc.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <div className="grid grid-cols-5 gap-1">
          {HARDWARE_OPTS.map((hw) => {
            const active = (garment.hardwareFinish ?? "none") === hw.id;
            return (
              <button
                key={hw.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      closure: garment.closure ?? "pull_on",
                      hardwareFinish: hw.id,
                      closureConfirmed: true,
                    },
                    `五金设为${hw.label}`,
                  )
                }
                className="cursor-pointer rounded-xl border px-1 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: active ? "var(--ink)" : "var(--border)",
                  backgroundColor: active ? "var(--ink)" : "var(--surface)",
                  color: active ? "#ffffff" : "var(--ink)",
                }}
              >
                {hw.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Element 5: 10-Neckline & 8-Trim Visual Picker
------------------------------------------------------------------ */
const NECKLINES: Array<{ id: NecklineChoice; label: string; d: string }> = [
  { id: "crew", label: "圆领", d: "M 16 14 Q 32 32 48 14" },
  { id: "v_neck", label: "V 领", d: "M 14 12 L 32 34 L 50 12" },
  { id: "boat", label: "船领", d: "M 10 22 Q 32 28 54 22" },
  { id: "square", label: "柔方领", d: "M 12 14 L 16 30 L 48 30 L 52 14" },
  { id: "sweetheart", label: "心形领", d: "M 10 20 Q 21 12 32 27 Q 43 12 54 20" },
  { id: "stand_collar", label: "立领", d: "M 20 10 L 44 10 L 46 24 L 18 24 Z" },
  { id: "polo_collar", label: "翻领", d: "M 14 14 L 26 28 L 32 16 L 38 28 L 50 14" },
  { id: "halter", label: "挂脖", d: "M 22 10 L 12 32 M 42 10 L 52 32 M 22 10 Q 32 14 42 10" },
  { id: "criss_cross", label: "交叉领", d: "M 12 12 L 46 34 M 52 12 L 18 34" },
  { id: "cowl_off", label: "荡领", d: "M 10 16 Q 32 36 54 16 M 16 20 Q 32 30 48 20" },
];

const FINISHES: Array<{ id: EdgeFinishChoice; label: string }> = [
  { id: "clean_faced", label: "暗包边" },
  { id: "rib_binding", label: "螺纹领" },
  { id: "lace_trim", label: "蕾丝边" },
  { id: "lettuce_ruffle", label: "木耳边" },
  { id: "ruched", label: "抽褶结" },
  { id: "boned_seam", label: "鱼骨线" },
  { id: "piping_bound", label: "滚条边" },
  { id: "raw_fringe", label: "毛边" },
];

export function LandmarkPinsNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: NodeCommonProps) {
  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title="领口与边饰"
        probability={probability}
        dragHandleProps={dragHandleProps}
      />

      <div className="flex flex-col gap-3.5 p-4">
        <div className="grid grid-cols-5 gap-1.5">
          {NECKLINES.map((neck) => {
            const selected = garment.neckline === neck.id;
            return (
              <button
                key={neck.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      neckline: neck.id,
                      edgeFinish: garment.edgeFinish ?? "clean_faced",
                      trimConfirmed: true,
                    },
                    `领口选择${neck.label}`,
                  )
                }
                className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border px-1 py-2 transition-colors duration-150"
                style={{
                  borderColor: selected ? "var(--ink)" : "var(--border)",
                  backgroundColor: selected ? "var(--surface-subtle)" : "var(--surface)",
                }}
              >
                <svg width="46" height="28" viewBox="0 0 64 40" aria-hidden="true">
                  <path
                    d={neck.d}
                    fill="none"
                    stroke={selected ? "var(--accent)" : "var(--ink)"}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="truncate atelier-sm font-medium text-[var(--ink)]">
                  {neck.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {FINISHES.map((fin) => {
            const active = (garment.edgeFinish ?? "clean_faced") === fin.id;
            return (
              <button
                key={fin.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      neckline: garment.neckline ?? "crew",
                      edgeFinish: fin.id,
                      trimConfirmed: true,
                    },
                    `边饰设为${fin.label}`,
                  )
                }
                className="cursor-pointer rounded-xl border px-1.5 py-1.5 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: active ? "var(--ink)" : "var(--border)",
                  backgroundColor: active ? "var(--ink)" : "var(--surface)",
                  color: active ? "#ffffff" : "var(--ink)",
                }}
              >
                {fin.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Element 6: DXF Pattern & Base Avatar Size Frame
------------------------------------------------------------------ */
const SIZES: SizeBaseChoice[] = ["XS", "S", "M", "L", "XL", "F"];
const AVATAR_STDS: Array<{ id: AvatarStandardChoice; label: string }> = [
  { id: "mia_apose", label: "Mia A-Pose" },
  { id: "cn_165_84a", label: "国标 165" },
  { id: "us_4_std", label: "欧美 US4" },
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
  const preview = garment.dxfPreview;
  const viewBox = preview
    ? `${preview.bounds.minX - 10} ${preview.bounds.minY - 10} ${Math.max(20, preview.bounds.maxX - preview.bounds.minX + 20)} ${Math.max(20, preview.bounds.maxY - preview.bounds.minY + 20)}`
    : "0 0 100 100";

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <NodeHeader
        title="基码与纸样"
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
            aria-label="DXF 纸样预览"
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
            alt="款式线稿"
            className="h-full w-auto object-contain opacity-90 transition-transform duration-200 group-hover:scale-[1.03]"
            draggable={false}
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-[var(--ink-muted)]">
            <FileUp className="size-6 text-[var(--accent)]" aria-hidden="true" />
            <span className="atelier-sm font-medium">拖入 .dxf</span>
          </div>
        )}

        <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)]/92 px-3 py-1 atelier-sm font-medium text-[var(--ink)] shadow-sm">
          <FileUp className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{garment.dxfName ? garment.dxfName : "上传 DXF"}</span>
        </span>
      </label>

      <div className="flex flex-col gap-3 p-4">
        <SegmentedControl
          value={
            SIZES.includes((garment.sizeBase ?? "M") as SizeBaseChoice)
              ? (garment.sizeBase ?? "M")
              : "M"
          }
          onValueChange={(value) =>
            onConfirm(
              { sizeBase: value as SizeBaseChoice, patternConfirmed: true },
              `基码 ${value}`,
            )
          }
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
              "确认人台标准",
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
              {av.label}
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
                "调整成衣衣长",
              )
            }
            className="ui-slider"
          >
            <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
              <span>衣长</span>
              <span>{garment.garmentLengthCm ?? 58} cm</span>
            </div>
            <SliderControl className="ui-slider-control">
              <SliderTrack className="ui-slider-track">
                <SliderIndicator className="ui-slider-indicator" />
              </SliderTrack>
              <SliderThumb aria-label="成衣衣长厘米" className="ui-slider-thumb" />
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
                "调整胸围松量",
              )
            }
            className="ui-slider"
          >
            <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
              <span>胸围松量</span>
              <span>+{garment.chestEaseCm ?? 6} cm</span>
            </div>
            <SliderControl className="ui-slider-control">
              <SliderTrack className="ui-slider-track">
                <SliderIndicator className="ui-slider-indicator" />
              </SliderTrack>
              <SliderThumb aria-label="胸围松量厘米" className="ui-slider-thumb" />
            </SliderControl>
          </Slider>
        </div>

        <button
          type="button"
          onClick={() =>
            onConfirm(
              { sizeBase: garment.sizeBase ?? "M", patternConfirmed: true },
              "锁定基码",
            )
          }
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Check className="size-3.5" aria-hidden="true" />
          <span>锁定基码</span>
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Element 7: Pattern-Ready Atelier Seal (Export Spec)
------------------------------------------------------------------ */
const SILHOUETTE_ZH: Record<string, string> = {
  bodycon: "贴身塑形",
  skimming: "微松顺身",
  draped: "垂坠流动",
  architectural: "雕塑廓形",
};

const FABRIC_ZH: Record<string, string> = {
  satin: "液态真丝缎",
  jersey: "弹力平纹针织",
  rib_knit: "坑条罗纹针织",
  twill: "挺括斜纹梭织",
  poplin: "纯棉府绸衬衫布",
  denim: "丹宁牛仔布",
  lace_mesh: "蕾丝弹力网纱",
  chiffon: "轻盈雪纺纱",
  heavy_knit: "厚实毛衣针织",
  french_terry: "卫衣毛圈抓绒",
};

const CLOSURE_ZH: Record<string, string> = {
  pull_on: "高弹套穿",
  invisible_zip: "后中隐形拉链",
  side_zip: "侧缝隐形拉链",
  front_half_zip: "前中半拉链",
  front_full_zip: "前中全拉链",
  button_placket: "前门襟排扣",
  lace_up: "束身绑带",
  open_tie: "露背系带",
};

export function ReadySealNode({
  garment,
  evaluation,
  handoffPack,
  isPackingHandoff,
  dragHandleProps,
  onExportZipPack,
  onOpenGallery,
  onOpenImageApproval,
}: {
  garment: GarmentPackage;
  evaluation: EvaluationResponse | null;
  handoffPack: HandoffPackReceipt | null;
  isPackingHandoff: boolean;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
  onExportZipPack: () => void;
  onOpenGallery: () => void;
  onOpenImageApproval: () => void;
}) {
  const summaryParts = [
    garment.silhouette ? SILHOUETTE_ZH[garment.silhouette] ?? garment.silhouette : null,
    garment.fabric ? FABRIC_ZH[garment.fabric] ?? garment.fabric : null,
    garment.closure ? CLOSURE_ZH[garment.closure] ?? garment.closure : null,
  ].filter(Boolean);
  const approvedVisual =
    garment.humanApproved && garment.approvalArtifact?.status === "approved"
      ? garment.approvalArtifact
      : null;

  const dxfThumbUrl = useMemo(
    () => (garment.dxfPreview ? renderDxfToPngDataUrl(garment.dxfPreview) : null),
    [garment.dxfPreview],
  );

  const packThumbs: Array<{ src: string; label: string }> = [];
  if (garment.frontImage) {
    packThumbs.push({ src: garment.frontImage, label: "正面" });
  }
  if (garment.backImage) {
    packThumbs.push({ src: garment.backImage, label: "背面" });
  }
  if (dxfThumbUrl) {
    packThumbs.push({ src: dxfThumbUrl, label: "DXF 纸样" });
  } else if (garment.technicalSvg) {
    packThumbs.push({ src: garment.technicalSvg, label: "线稿" });
  }
  const visualsByPreset = new Map<string, NonNullable<GarmentPackage["approvalArtifact"]>>();
  for (const a of garment.approvalGallery ?? []) {
    if (!a?.imageUrl || a.status === "rejected") continue;
    visualsByPreset.set(a.presetId || a.storyCode || a.id, a);
  }
  if (
    garment.approvalArtifact?.imageUrl &&
    garment.approvalArtifact.status !== "rejected"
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
    if (v.imageUrl && !packThumbs.some((t) => t.src === v.imageUrl)) {
      packThumbs.push({
        src: v.imageUrl,
        label: v.storyCode || "签核",
      });
    }
  }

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
          <h3 className="atelier-heading">零上下文交付图包</h3>
        </div>
        <GripHorizontal className="size-4 text-[var(--pass)]" aria-hidden="true" />
      </div>

      <div className="flex flex-col gap-3.5 p-4">
        <div className="flex items-center justify-between gap-2 atelier-sm">
          <span className="truncate font-semibold text-[var(--ink)]">
            {garment.title}
          </span>
          <span className="shrink-0 tabular-nums text-[var(--ink-muted)]">
            {packThumbs.length} 张实图 · {garment.sizeBase ?? "M / US 10"}
          </span>
        </div>

        {/* BIG 2-Column Editorial Handoff Image Grid */}
        <div className="grid grid-cols-2 gap-2.5">
          {packThumbs.slice(0, 4).map((thumb, idx) => (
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
              <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-[var(--surface)]/90 px-2.5 py-0.5 atelier-sm font-medium text-[var(--ink)] backdrop-blur-xs">
                {thumb.label}
              </span>
            </div>
          ))}
        </div>

        {/* Minimal Spec Strip */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-y border-[var(--border)] py-2.5 atelier-sm">
          <div className="flex justify-between gap-2">
            <span className="text-[var(--ink-muted)]">主色</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
              <span
                className="size-3 rounded-full border border-black/15"
                style={{ backgroundColor: garment.baseColorHex || "#16151a" }}
              />
              <span>{garment.baseColorName || "已采样"}</span>
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--ink-muted)]">面料</span>
            <span className="truncate font-medium text-[var(--ink)]">
              {garment.fabric ? FABRIC_ZH[garment.fabric] ?? garment.fabric : "待定"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--ink-muted)]">廓形</span>
            <span className="truncate font-medium text-[var(--ink)]">
              {summaryParts[0] || "待定"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--ink-muted)]">签核</span>
            <span
              className="font-semibold"
              style={{ color: approvedVisual ? "var(--pass)" : "var(--accent)" }}
            >
              {approvedVisual ? "已批准" : "参考图"}
            </span>
          </div>
        </div>

        {!approvedVisual ? (
          <button
            type="button"
            onClick={onOpenImageApproval}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
          >
            <Sparkles className="size-4 text-[var(--accent)]" aria-hidden="true" />
            <span>生成视觉签核图</span>
          </button>
        ) : null}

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
                ? "打包中..."
                : "下载零上下文交付图包 (.zip)"}
            </span>
          </button>

          <button
            type="button"
            disabled={isPackingHandoff}
            onClick={onOpenGallery}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] disabled:opacity-60"
          >
            <Images className="size-4 text-[var(--accent)]" aria-hidden="true" />
            <span>打开零上下文交付图库画廊</span>
            <ExternalLink className="size-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
          </button>
        </div>

        {handoffPack ? (
          <DecisionTrace
            title="交付回执"
            meta={`${handoffPack.imageCount} 图 · ${(handoffPack.zipBytes / 1024).toFixed(0)} KB`}
            defaultOpen={true}
          >
            <div className="flex flex-col gap-1.5 atelier-sm tabular-nums text-[var(--ink-muted)]">
              <div className="flex items-center justify-between gap-2">
                <span>包号</span>
                <span className="truncate font-medium text-[var(--ink)]">
                  {handoffPack.packId}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>清单</span>
                <span className="font-medium text-[var(--ink)]">
                  images/ · gallery.html · WORKER_BRIEF.md
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>画廊</span>
                <a
                  href={handoffPack.galleryUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[var(--pass)] underline"
                >
                  打开画廊
                </a>
              </div>
            </div>
          </DecisionTrace>
        ) : evaluation ? (
          <DecisionTrace
            title="核验凭证"
            meta={`${evaluation.latencyMs} ms`}
            defaultOpen={false}
          >
            <div className="flex items-center justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-[var(--pass)]" aria-hidden="true" />
                <span>模型</span>
              </span>
              <span className="font-medium text-[var(--ink)]">{evaluation.model}</span>
            </div>
          </DecisionTrace>
        ) : null}
      </div>
    </div>
  );
}
