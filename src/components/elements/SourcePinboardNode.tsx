import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Check, FileUp, GripHorizontal, ImagePlus, MapPinPlus, Maximize2, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import {
  useEffect,
  useReducer,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  canPlacePinOnView,
  createInitialPinboardState,
  pinboardTransition,
  type StageView,
} from "../../lib/machines";
import type {
  EvaluationResponse,
  GarmentPackage,
  GateKey,
  GateProbabilities,
  LandmarkPin,
  PinRole,
} from "../../lib/types";
import { DecisionTrace, Shimmer } from "../ai-elements";

interface SourcePinboardNodeProps {
  garment: GarmentPackage;
  gates: GateProbabilities;
  evaluation: EvaluationResponse | null;
  isEvaluating: boolean;
  activeGate: GateKey | null;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
  onSelectGate: (gate: GateKey) => void;
  onSelectPreset: (preset: import("../../lib/types").FixedPresetKind) => void;
  onAddPin: (pin: LandmarkPin) => void;
  onUploadPhoto: (side: "front" | "back", file: File) => void;
  onUploadDxf: (file: File) => void;
  onRunCheck: () => void;
  onExpandReview: () => void;
}

const GATE_LABELS: Array<{ key: GateKey; label: string }> = [
  { key: "views", label: "正背视图" },
  { key: "color", label: "基准取色" },
  { key: "fabric", label: "面料拼料" },
  { key: "trim", label: "领口边饰" },
  { key: "sleeve", label: "袖型肩线" },
  { key: "silhouette", label: "廓形下摆" },
  { key: "closure", label: "穿脱开合" },
  { key: "pattern", label: "基码纸样" },
];

export function SourcePinboardNode({
  garment,
  gates,
  evaluation,
  isEvaluating,
  activeGate,
  dragHandleProps,
  onSelectGate,
  onSelectPreset,
  onAddPin,
  onUploadPhoto,
  onUploadDxf,
  onRunCheck,
  onExpandReview,
}: SourcePinboardNodeProps) {
  const [pinboard, dispatchPinboard] = useReducer(
    pinboardTransition,
    undefined,
    createInitialPinboardState,
  );
  const { stageView, pinMode } = pinboard;
  const hasFrontImage = Boolean(garment.frontImage);
  const hasBackImage = Boolean(garment.backImage);
  const activeViewHasImage = canPlacePinOnView(
    stageView,
    hasFrontImage,
    hasBackImage,
  );

  useEffect(() => {
    dispatchPinboard({
      type: "SYNC_IMAGES",
      hasFrontImage,
      hasBackImage,
    });
  }, [hasFrontImage, hasBackImage]);

  function handleStageClick(e: ReactMouseEvent<HTMLDivElement>) {
    if (pinMode.phase !== "placing" || stageView === "flat") return;
    if (!activeViewHasImage) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    const meta: Record<
      PinRole,
      { label: string; gate: GateKey; preset: import("../../lib/types").FixedPresetKind }
    > = {
      craft: { label: "重点工艺区", gate: "trim", preset: "landmark_pins" },
      splice: { label: "异料拼接区", gate: "fabric", preset: "surface_splicing" },
      exclude: { label: "排除搭配区", gate: "views", preset: "view_pair" },
      color: { label: "基准取色点", gate: "color", preset: "color_sampling" },
    };
    const spec = meta[pinMode.role];
    onAddPin({
      id: `pin-${Date.now()}`,
      label: spec.label,
      x: Math.max(8, Math.min(92, x)),
      y: Math.max(8, Math.min(92, y)),
      side: stageView,
      gate: spec.gate,
      preset: spec.preset,
      role: pinMode.role,
    });
    dispatchPinboard({ type: "COMMIT_PIN" });
  }
  const passedCount = GATE_LABELS.filter((g) => gates[g.key] >= 0.72).length;
  const readinessPct = Math.round(
    Math.max(
      0,
      Math.min(
        100,
        ((evaluation?.overallReady ?? 0) * 0.4 +
          (passedCount / GATE_LABELS.length) * 0.6) *
          100,
      ),
    ),
  );
  const ringRadius = 15;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - readinessPct / 100);
  const allReady =
    passedCount === GATE_LABELS.length && (evaluation?.overallReady ?? 0) >= 0.65;

  return (
    <div className="flex flex-col overflow-hidden rounded-[22px]">
      {/* Drag Handle Header */}
      <div
        {...dragHandleProps}
        className="flex cursor-grab items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3 active:cursor-grabbing"
      >
        <h2 className="atelier-heading truncate">{garment.title}</h2>
        <GripHorizontal
          className="size-4 shrink-0 text-[var(--ink-muted)]"
          aria-hidden="true"
        />
      </div>

      {/* Full-Bleed Hero Garment / DXF Stage */}
      <div className="relative bg-[var(--surface-subtle)]">
        {/* Floating Frosted View Switcher + Direct On-Photo Pin Mode */}
        <div className="pointer-events-auto absolute top-3 right-3 left-3 z-10 flex items-center justify-between gap-2">
          <SegmentedControl
            value={stageView}
            onValueChange={(v) =>
              dispatchPinboard({ type: "SET_STAGE_VIEW", view: v as StageView })
            }
            className="ui-segmented border-white/70 bg-[var(--surface)]/86 shadow-sm backdrop-blur-md"
          >
            <SegmentedControlIndicator className="ui-segmented-indicator" />
            <SegmentedControlItem value="front" className="ui-segmented-item">
              正面
            </SegmentedControlItem>
            <SegmentedControlItem value="back" className="ui-segmented-item">
              背面
            </SegmentedControlItem>
            <SegmentedControlItem value="flat" className="ui-segmented-item">
              线稿
            </SegmentedControlItem>
          </SegmentedControl>

          {activeViewHasImage ? (
            <div className="flex items-center gap-1 rounded-full border border-white/70 bg-[var(--surface)]/88 p-0.5 shadow-sm backdrop-blur-md">
              {(
                [
                  ["craft", "标工艺"],
                  ["splice", "标拼料"],
                  ["exclude", "标排除"],
                ] as const
              ).map(([role, label]) => {
                const active =
                  pinMode.phase === "placing" && pinMode.role === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() =>
                      dispatchPinboard({
                        type: "TOGGLE_PIN_ROLE",
                        role,
                        hasActiveImage: activeViewHasImage,
                      })
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 atelier-sm font-medium transition-colors duration-150"
                    style={{
                      backgroundColor: active ? "var(--ink)" : "transparent",
                      color: active ? "#ffffff" : "var(--ink)",
                    }}
                  >
                    {active ? (
                      <MapPinPlus className="size-3.5" aria-hidden="true" />
                    ) : null}
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <div
          onClick={handleStageClick}
          data-stage-view={stageView}
          data-pin-phase={pinMode.phase}
          className={`relative aspect-[3/4] w-full overflow-hidden ${pinMode.phase === "placing" ? "cursor-crosshair" : ""}`}
        >
          {stageView === "flat" ? (
            garment.dxfPreview && garment.dxfPreview.segments.length > 0 ? (
              <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] px-5 pt-16 pb-20">
                <svg
                  viewBox={`${garment.dxfPreview.bounds.minX - 10} ${garment.dxfPreview.bounds.minY - 10} ${Math.max(20, garment.dxfPreview.bounds.maxX - garment.dxfPreview.bounds.minX + 20)} ${Math.max(20, garment.dxfPreview.bounds.maxY - garment.dxfPreview.bounds.minY + 20)}`}
                  className="h-full w-full"
                  preserveAspectRatio="xMidYMid meet"
                  aria-label="已上传 DXF 纸样预览"
                >
                  <g transform="scale(1,-1)">
                    {garment.dxfPreview.segments.map((seg, idx) => (
                      <line
                        key={idx}
                        x1={seg.x1}
                        y1={-seg.y1}
                        x2={seg.x2}
                        y2={-seg.y2}
                        stroke="var(--ink)"
                        strokeWidth="1.35"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </g>
                </svg>
              </div>
            ) : garment.technicalSvg ? (
              <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] px-6 pt-16 pb-20">
                <img
                  src={garment.technicalSvg}
                  alt={`${garment.title} 线稿`}
                  className="max-h-full max-w-full object-contain"
                  draggable={false}
                />
              </div>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] px-6 pt-14 pb-24 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  <FileUp className="size-5" aria-hidden="true" />
                </div>
                <span className="atelier-body font-medium text-[var(--ink)]">
                  暂无 .dxf 纸样
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90">
                  <input
                    type="file"
                    accept=".dxf,.DXF"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onUploadDxf(file);
                      e.target.value = "";
                    }}
                  />
                  <FileUp className="size-3.5" aria-hidden="true" />
                  <span>上传 .dxf</span>
                </label>
              </div>
            )
          ) : stageView === "back" ? (
            garment.backImage ? (
              <img
                src={garment.backImage}
                alt={`${garment.title} 背面`}
                className="h-full w-full object-cover object-top"
                draggable={false}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] px-6 pt-14 pb-24 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  <ImagePlus className="size-5" aria-hidden="true" />
                </div>
                <span className="atelier-body font-medium text-[var(--ink)]">
                  暂无背面图
                </span>
              </div>
            )
          ) : garment.frontImage ? (
            <img
              src={garment.frontImage}
              alt={garment.title}
              className="h-full w-full object-cover object-top"
              draggable={false}
            />
          ) : garment.dxfPreview && garment.dxfPreview.segments.length > 0 ? (
            <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] px-5 pt-16 pb-20">
              <svg
                viewBox={`${garment.dxfPreview.bounds.minX - 10} ${garment.dxfPreview.bounds.minY - 10} ${Math.max(20, garment.dxfPreview.bounds.maxX - garment.dxfPreview.bounds.minX + 20)} ${Math.max(20, garment.dxfPreview.bounds.maxY - garment.dxfPreview.bounds.minY + 20)}`}
                className="h-full w-full"
                preserveAspectRatio="xMidYMid meet"
                aria-label="新项目 DXF 纸样预览"
              >
                <g transform="scale(1,-1)">
                  {garment.dxfPreview.segments.map((seg, idx) => (
                    <line
                      key={idx}
                      x1={seg.x1}
                      y1={-seg.y1}
                      x2={seg.x2}
                      y2={-seg.y2}
                      stroke="var(--ink)"
                      strokeWidth="1.35"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </g>
              </svg>
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-[var(--bg-canvas)] px-6 pt-14 pb-24 text-center">
              <div className="flex size-14 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--accent)] shadow-sm">
                <ImagePlus className="size-6" aria-hidden="true" />
              </div>
              <div className="atelier-body font-semibold text-[var(--ink)]">
                拖入图片或 .dxf
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90">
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
                  <ImagePlus className="size-3.5" aria-hidden="true" />
                  <span>上传正面图</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]">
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
                  <FileUp className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
                  <span>上传 .dxf</span>
                </label>
              </div>
            </div>
          )}

          {/* Interactive Tailor Landmark Pins (Front & Back) */}
          {stageView !== "flat" &&
            garment.pins
              .filter((p) => p.side === stageView)
              .map((pin) => {
                const pinPassed = gates[pin.gate] >= 0.72;
                return (
                  <motion.button
                    key={pin.id}
                    type="button"
                    whileHover={{ scale: 1.12 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (pin.preset) onSelectPreset(pin.preset);
                      else onSelectGate(pin.gate);
                    }}
                    style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                    className="group absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer border-none bg-transparent p-0"
                    aria-label={`核验${pin.label}`}
                  >
                    <span
                      className="flex size-6 items-center justify-center rounded-full border-2 border-white shadow-md"
                      style={{
                        backgroundColor: pinPassed ? "var(--pass)" : "var(--accent)",
                      }}
                    >
                      {pinPassed ? (
                        <Check className="size-3 text-white" strokeWidth={2.8} />
                      ) : (
                        <span className="size-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <span className="pointer-events-none absolute top-full left-1/2 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--ink)]/90 px-2.5 py-0.5 atelier-sm text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                      {pin.label}
                    </span>
                  </motion.button>
                );
              })}

          {/* Crisp Floating Back View Inset */}
          <label
            className="absolute right-3 bottom-3 flex h-28 w-[84px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-white bg-[var(--surface)]/92 shadow-lg transition-transform duration-150 hover:scale-[1.03]"
            title="上传或替换背面参考图"
          >
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onUploadPhoto("back", file);
                event.target.value = "";
              }}
            />
            {garment.backImage ? (
              <img
                src={garment.backImage}
                alt="背面参考图"
                className="h-full w-full object-cover object-top"
                draggable={false}
              />
            ) : (
              <div className="flex flex-col items-center gap-1 px-2 text-center text-[var(--accent)]">
                <ImagePlus className="size-5" aria-hidden="true" />
                <span className="atelier-sm font-semibold">补背图</span>
              </div>
            )}
          </label>

          {/* Compact Readiness Pill Overlay */}
          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full border border-white/70 bg-[var(--surface)]/90 py-1.5 pr-3.5 pl-2 shadow-lg backdrop-blur-md">
            <svg width="38" height="38" viewBox="0 0 38 38" className="shrink-0 -rotate-90">
              <circle
                cx="19"
                cy="19"
                r={ringRadius}
                fill="none"
                stroke="var(--surface-subtle)"
                strokeWidth="3.5"
              />
              <motion.circle
                cx="19"
                cy="19"
                r={ringRadius}
                fill="none"
                stroke={allReady ? "var(--pass)" : "var(--accent)"}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={ringCirc}
                animate={{ strokeDashoffset: ringOffset }}
                transition={{ type: "spring", stiffness: 180, damping: 24 }}
              />
            </svg>
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="atelier-body font-bold text-[var(--ink)]">
                {readinessPct}%
              </span>
              <span className="atelier-sm text-[var(--ink-muted)]">
                {passedCount}/{GATE_LABELS.length} 项通过
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Compact 2-Column Gate Rail */}
      <div className="flex flex-col gap-2.5 px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          {isEvaluating ? (
            <Shimmer>评审中...</Shimmer>
          ) : (
            <span className="min-w-0 truncate atelier-sm font-medium text-[var(--ink-muted)] tabular-nums">
              {evaluation
                ? `${evaluation.visionAttachedCount ?? 0} 张实图 · ${evaluation.latencyMs} ms`
                : "待核验"}
            </span>
          )}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onExpandReview}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
            >
              <Maximize2 className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>展开评审</span>
            </button>
            <button
              type="button"
              onClick={onRunCheck}
              disabled={isEvaluating}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full bg-[var(--ink)] px-3 py-1 atelier-sm font-medium text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span>复核</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {GATE_LABELS.map((item) => {
            const prob = gates[item.key] ?? 0;
            const passed = prob >= 0.72;
            const pct = Math.round(Math.max(0, Math.min(1, prob)) * 100);
            const active = activeGate === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectGate(item.key)}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-transparent bg-[var(--bg-canvas)]/70 px-2.5 py-1.5 text-left transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-canvas)]"
                style={
                  active
                    ? {
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--accent-soft)",
                      }
                    : undefined
                }
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: passed ? "var(--pass)" : "var(--accent)",
                    }}
                  />
                  <span className="truncate atelier-sm font-medium text-[var(--ink)]">
                    {item.label}
                  </span>
                </span>
                <span
                  className="shrink-0 atelier-sm font-semibold tabular-nums"
                  style={{ color: passed ? "var(--pass)" : "var(--ink-muted)" }}
                >
                  {pct}%
                </span>
              </button>
            );
          })}
        </div>

        {evaluation ? (
          <DecisionTrace title="模型判定分布" meta={evaluation.model}>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 atelier-sm text-[var(--ink-muted)] tabular-nums">
              <div className="flex justify-between gap-2">
                <span>推荐</span>
                <span className="truncate font-medium text-[var(--ink)]">
                  {evaluation.nextElement} ({Math.round(evaluation.nextElementConfidence * 100)}%)
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>就绪</span>
                <span className="font-medium text-[var(--ink)]">
                  {Math.round(evaluation.overallReady * 100)}%
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>清晰度</span>
                <span className="font-medium text-[var(--ink)]">
                  {evaluation.clarityScore.toFixed(2)}
                </span>
              </div>
              {typeof evaluation.visionAttachedCount === "number" ? (
                <div className="flex justify-between gap-2">
                  <span>实图</span>
                  <span className="font-medium text-[var(--ink)]">
                    {evaluation.visionAttachedCount} 张实图
                  </span>
                </div>
              ) : null}
              {evaluation.visualSignals ? (
                <>
                  <div className="flex justify-between gap-2">
                    <span>遮挡</span>
                    <span className="font-medium text-[var(--ink)]">
                      {Math.round(evaluation.visualSignals.hemOccluded * 100)}%
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>透视</span>
                    <span className="font-medium text-[var(--ink)]">
                      {Math.round(evaluation.visualSignals.sheerSplicing * 100)}%
                    </span>
                  </div>
                </>
              ) : null}
              {typeof evaluation.costUsd === "number" && evaluation.costUsd > 0 ? (
                <div className="flex justify-between gap-2">
                  <span>费用</span>
                  <span className="font-medium text-[var(--ink)]">
                    ${evaluation.costUsd.toFixed(5)}
                  </span>
                </div>
              ) : null}
            </div>
          </DecisionTrace>
        ) : null}
      </div>
    </div>
  );
}
