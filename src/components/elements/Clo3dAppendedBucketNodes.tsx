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
import type {
  GarmentPackage,
  HemFinishChoice,
  HemOcclusionChoice,
  SurfaceFinishChoice,
  SurfaceSplicingChoice,
} from "../../lib/types";

interface NodeCommonProps {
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
const COLOR_SWATCHES: Array<{ hex: string; name: string }> = [
  { hex: "#16151a", name: "暖炭黑" },
  { hex: "#533d4e", name: "暗紫水洗" },
  { hex: "#191a1c", name: "深墨黑" },
  { hex: "#ead7a4", name: "奶油浅黄" },
  { hex: "#c88d55", name: "蜜糖焦糖" },
  { hex: "#e5b8c2", name: "浅粉蕾丝" },
  { hex: "#4a4e54", name: "炭灰针织" },
  { hex: "#1f5f72", name: "孔雀暗蓝" },
];

const FINISH_OPTS: Array<{ id: SurfaceFinishChoice; label: string }> = [
  { id: "matte", label: "哑光" },
  { id: "soft_sheen", label: "微光" },
  { id: "glossy_satin", label: "高光" },
  { id: "washed_vintage", label: "水洗" },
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
}: NodeCommonProps) {
  const hex = garment.baseColorHex || "#16151a";
  const name = garment.baseColorName || "暖炭黑";
  const finish = garment.surfaceFinish ?? "matte";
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
          baseColorName: "图上吸管采样",
          colorConfirmed: true,
        },
        `图上吸管取色 ${sampledHex.toUpperCase()}`,
      );
    } catch {
      // Fallback safely if tainted
    }
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <AppendedNodeHeader
        title="基准取色"
        probability={probability}
        icon={<Pipette className="size-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />}
        dragHandleProps={dragHandleProps}
      />

      {/* Interactive On-Photo Click Eyedropper */}
      {garment.frontImage ? (
        <div
          role="button"
          tabIndex={0}
          aria-label="在成衣图上点击吸管取色"
          onClick={handleEyedropperClick}
          className="group relative aspect-[4/3] w-full cursor-crosshair overflow-hidden bg-[var(--surface-subtle)]"
        >
          <img
            ref={imgRef}
            src={garment.frontImage}
            crossOrigin="anonymous"
            alt="图上吸管取色"
            className="h-full w-full object-cover object-top"
            draggable={false}
          />
          <span className="pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)]/90 px-2.5 py-1 atelier-sm font-medium text-[var(--ink)] backdrop-blur-xs">
            <Pipette className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>点图吸色</span>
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
              aria-label="主色取色器"
              onChange={(e) =>
                onConfirm(
                  {
                    baseColorHex: e.target.value,
                    baseColorName: "自定义主色",
                    colorConfirmed: true,
                  },
                  `主色 ${e.target.value.toUpperCase()}`,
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
            title="撞色/配饰副色"
            className="relative flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 atelier-sm font-medium text-[var(--ink)]"
          >
            <input
              type="color"
              value={garment.secondaryColorHex || "#ffffff"}
              aria-label="撞色副色取色器"
              onChange={(e) =>
                onConfirm(
                  {
                    secondaryColorHex: e.target.value,
                    secondaryColorName: "撞色配边",
                    colorConfirmed: true,
                  },
                  `副色 ${e.target.value.toUpperCase()}`,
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
            <span>{garment.secondaryColorHex ? "撞色" : "+副色"}</span>
          </label>
        </div>

        {/* Surface Luster */}
        <SegmentedControl
          value={finish}
          onValueChange={(value) =>
            onConfirm(
              {
                surfaceFinish: value as SurfaceFinishChoice,
                colorConfirmed: true,
              },
              `表面光泽设为${FINISH_OPTS.find((f) => f.id === value)?.label ?? value}`,
            )
          }
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {FINISH_OPTS.map((opt) => (
            <SegmentedControlItem
              key={opt.id}
              value={opt.id}
              className="ui-segmented-item flex-1 text-center"
            >
              {opt.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <div className="grid grid-cols-4 gap-1.5">
          {COLOR_SWATCHES.map((sw) => {
            const selected = hex.toLowerCase() === sw.hex.toLowerCase();
            return (
              <button
                key={sw.hex}
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      baseColorHex: sw.hex,
                      baseColorName: sw.name,
                      colorConfirmed: true,
                    },
                    `基准色 ${sw.name}`,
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
                  {sw.name}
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
              `锁定基准色 ${name}`,
            )
          }
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Check className="size-3.5" aria-hidden="true" />
          <span>锁定基准主色</span>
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
  label: string;
  pathD: string;
}> = [
  {
    id: "visible_level",
    label: "平齐自然摆",
    pathD: "M 54 26 L 146 26 L 152 94 L 48 94 Z",
  },
  {
    id: "visible_curved",
    label: "微弧前后摆",
    pathD: "M 54 26 L 146 26 L 152 84 Q 100 104 48 84 Z",
  },
  {
    id: "tucked_estimate",
    label: "遮挡高胯估算",
    pathD: "M 54 26 L 146 26 L 150 92 L 50 92 Z",
  },
  {
    id: "split_asymmetric",
    label: "开衩非对称摆",
    pathD: "M 54 26 L 146 26 L 154 98 L 138 78 L 134 94 L 48 86 Z",
  },
];

const HEM_FINISHES: Array<{ id: HemFinishChoice; label: string }> = [
  { id: "twin_needle", label: "双针拷边" },
  { id: "rib_band", label: "螺纹收口" },
  { id: "drawcord_hem", label: "抽绳下摆" },
  { id: "blind_rolled", label: "暗卷边" },
];

export function HemOcclusionNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: NodeCommonProps) {
  const active =
    HEM_OPTIONS.find((o) => o.id === garment.hemOcclusion) ?? HEM_OPTIONS[0];
  const isTucked = active.id === "tucked_estimate";

  return (
    <div className="flex flex-col overflow-hidden rounded-[20px]">
      <AppendedNodeHeader
        title="下摆与遮挡"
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
            aria-label="下摆形态与遮挡动态示意"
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

        <div className="grid grid-cols-2 gap-2">
          {HEM_OPTIONS.map((opt) => {
            const selected = active.id === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      hemOcclusion: opt.id,
                      silhouette: garment.silhouette ?? "skimming",
                      silhouetteConfirmed: true,
                    },
                    `下摆设为${opt.label}`,
                  )
                }
                className="cursor-pointer rounded-xl border px-3 py-2 text-left atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: selected ? "var(--ink)" : "var(--border)",
                  backgroundColor: selected
                    ? "var(--surface-subtle)"
                    : "var(--surface)",
                  color: "var(--ink)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <SegmentedControl
          value={garment.hemFinish ?? "twin_needle"}
          onValueChange={(value) =>
            onConfirm(
              {
                hemFinish: value as HemFinishChoice,
                silhouette: garment.silhouette ?? "skimming",
                silhouetteConfirmed: true,
              },
              `下摆工艺设为${HEM_FINISHES.find((h) => h.id === value)?.label ?? value}`,
            )
          }
          className="ui-segmented w-full justify-between"
        >
          <SegmentedControlIndicator className="ui-segmented-indicator" />
          {HEM_FINISHES.map((fin) => (
            <SegmentedControlItem
              key={fin.id}
              value={fin.id}
              className="ui-segmented-item flex-1 text-center"
            >
              {fin.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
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
  shortLabel: string;
}> = [
  { id: "solid_uniform", shortLabel: "通身纯色" },
  { id: "sheer_sleeves_opaque_body", shortLabel: "网纱拼袖" },
  { id: "lace_yoke_trim", shortLabel: "蕾丝拼肩" },
  { id: "contrast_collar_cuff", shortLabel: "撞色领袖" },
  { id: "chest_placed_graphic", shortLabel: "胸前单花" },
  { id: "allover_placed_print", shortLabel: "定位满印" },
];

export function SurfaceSplicingNode({
  garment,
  probability,
  dragHandleProps,
  onConfirm,
}: NodeCommonProps) {
  const mode = garment.surfaceSplicing ?? "solid_uniform";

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
        title="拼料与印花"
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
            aria-label="拼料分区与印花动态示意"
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

        <div className="grid grid-cols-3 gap-1.5">
          {SPLICING_OPTIONS.map((opt) => {
            const selected = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onConfirm(
                    {
                      surfaceSplicing: opt.id,
                      fabric: garment.fabric ?? "jersey",
                      fabricConfirmed: true,
                    },
                    `拼料设为${opt.shortLabel}`,
                  )
                }
                className="cursor-pointer rounded-xl border px-2 py-2 atelier-sm font-medium transition-colors duration-150"
                style={{
                  borderColor: selected ? "var(--ink)" : "var(--border)",
                  backgroundColor: selected ? "var(--ink)" : "var(--surface)",
                  color: selected ? "#ffffff" : "var(--ink)",
                }}
              >
                {opt.shortLabel}
              </button>
            );
          })}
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
              "调整透视程度",
            )
          }
          className="ui-slider"
        >
          <div className="flex justify-between atelier-sm text-[var(--ink-muted)] tabular-nums">
            <span>拼料透视度</span>
            <span>{garment.sheerOpacity ?? 0}%</span>
          </div>
          <SliderControl className="ui-slider-control">
            <SliderTrack className="ui-slider-track">
              <SliderIndicator className="ui-slider-indicator" />
            </SliderTrack>
            <SliderThumb aria-label="拼料透视度" className="ui-slider-thumb" />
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
              "确认拼料分区",
            )
          }
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
        >
          <Check className="size-3.5" aria-hidden="true" />
          <span>确认拼料分区</span>
        </button>
      </div>
    </div>
  );
}
