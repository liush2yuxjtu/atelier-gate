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
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useI18n, type MessageKey } from "../../lib/i18n";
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
import { Shimmer } from "../ai-elements";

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

const GATE_LABELS: Array<{ key: GateKey; labelKey: MessageKey }> = [
  { key: "views", labelKey: "gate.views" },
  { key: "color", labelKey: "gate.color" },
  { key: "fabric", labelKey: "gate.fabric" },
  { key: "trim", labelKey: "gate.trim" },
  { key: "sleeve", labelKey: "gate.sleeve" },
  { key: "silhouette", labelKey: "gate.silhouette" },
  { key: "closure", labelKey: "gate.closure" },
  { key: "pattern", labelKey: "gate.pattern" },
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
  const { t, displayGarmentTitle, displayPinLabel } = useI18n();
  const garmentTitle = displayGarmentTitle(garment);
  const [pinboard, dispatchPinboard] = useReducer(
    pinboardTransition,
    undefined,
    createInitialPinboardState,
  );
  const { stageView, pinMode } = pinboard;
  const [pinBarOpen, setPinBarOpen] = useState(false);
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
      { labelKey: MessageKey; gate: GateKey; preset: import("../../lib/types").FixedPresetKind }
    > = {
      craft: { labelKey: "pinboard.pinLabelCraft", gate: "trim", preset: "landmark_pins" },
      splice: { labelKey: "pinboard.pinLabelSplice", gate: "fabric", preset: "surface_splicing" },
      exclude: { labelKey: "pinboard.pinLabelExclude", gate: "views", preset: "view_pair" },
      color: { labelKey: "pinboard.pinLabelColor", gate: "color", preset: "color_sampling" },
    };
    const spec = meta[pinMode.role];
    onAddPin({
      id: `pin-${Date.now()}`,
      label: t(spec.labelKey),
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
        <h2 className="atelier-heading truncate">{garmentTitle}</h2>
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
              {t("pinboard.tabFront")}
            </SegmentedControlItem>
            <SegmentedControlItem value="back" className="ui-segmented-item">
              {t("pinboard.tabBack")}
            </SegmentedControlItem>
            <SegmentedControlItem value="flat" className="ui-segmented-item">
              {t("pinboard.tabFlat")}
            </SegmentedControlItem>
          </SegmentedControl>

          {activeViewHasImage ? (
            <div className="flex items-center gap-1 rounded-full border border-white/70 bg-[var(--surface)]/90 p-1 shadow-sm backdrop-blur-md">
              {pinBarOpen || pinMode.phase === "placing" ? (
                (
                  [
                    ["craft", "pinboard.pinBtnCraft"],
                    ["splice", "pinboard.pinBtnSplice"],
                    ["exclude", "pinboard.pinBtnExclude"],
                  ] as const
                ).map(([role, labelKey]) => {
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
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 atelier-sm font-semibold transition-colors duration-150"
                      style={{
                        backgroundColor: active ? "var(--ink)" : "transparent",
                        color: active ? "#ffffff" : "var(--ink)",
                      }}
                    >
                      {active ? (
                        <MapPinPlus className="size-3.5" aria-hidden="true" />
                      ) : null}
                      <span>{t(labelKey)}</span>
                    </button>
                  );
                })
              ) : null}
              <button
                type="button"
                aria-label={t("pinboard.pinBtnCraft")}
                title={t("pinboard.pinBtnCraft")}
                onClick={() => setPinBarOpen((prev) => !prev)}
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
              >
                <MapPinPlus className="size-4" aria-hidden="true" />
              </button>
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
                  aria-label={t("pinboard.dxfPreviewAria")}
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
                  alt={t("pinboard.flatAlt", { title: garmentTitle })}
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
                  {t("pinboard.noDxf")}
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
                  <span>{t("pinboard.uploadDxf")}</span>
                </label>
              </div>
            )
          ) : stageView === "back" ? (
            garment.backImage ? (
              <img
                src={garment.backImage}
                alt={t("pinboard.backAlt", { title: garmentTitle })}
                className="h-full w-full object-cover object-top"
                draggable={false}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] px-6 pt-14 pb-24 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  <ImagePlus className="size-5" aria-hidden="true" />
                </div>
                <span className="atelier-body font-medium text-[var(--ink)]">
                  {t("pinboard.noBack")}
                </span>
              </div>
            )
          ) : garment.frontImage ? (
            <img
              src={garment.frontImage}
              alt={garmentTitle}
              className="h-full w-full object-cover object-top"
              draggable={false}
            />
          ) : garment.dxfPreview && garment.dxfPreview.segments.length > 0 ? (
            <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] px-5 pt-16 pb-20">
              <svg
                viewBox={`${garment.dxfPreview.bounds.minX - 10} ${garment.dxfPreview.bounds.minY - 10} ${Math.max(20, garment.dxfPreview.bounds.maxX - garment.dxfPreview.bounds.minX + 20)} ${Math.max(20, garment.dxfPreview.bounds.maxY - garment.dxfPreview.bounds.minY + 20)}`}
                className="h-full w-full"
                preserveAspectRatio="xMidYMid meet"
                aria-label={t("pinboard.newDxfPreviewAria")}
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
                {t("pinboard.dropPrompt")}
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
                  <span>{t("pinboard.uploadFront")}</span>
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
                  <span>{t("pinboard.uploadDxf")}</span>
                </label>
              </div>
            </div>
          )}

          {/* Interactive Tailor Landmark Pins (Front & Back) — Rework-Cost Graded (T3-1) */}
          {stageView !== "flat" &&
            garment.pins
              .filter((p) => p.side === stageView)
              .map((pin) => {
                const pinPassed = gates[pin.gate] >= 0.72;
                const pinLabel = displayPinLabel(garment.id, pin);
                const isWholeGarmentRework =
                  pin.gate === "silhouette" ||
                  pin.gate === "fabric" ||
                  pin.gate === "sleeve" ||
                  pin.gate === "pattern";
                const reworkLabel = isWholeGarmentRework
                  ? t("pinboard.reworkWhole")
                  : t("pinboard.reworkLocal");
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
                    aria-label={t("pinboard.pinAria", { label: pinLabel })}
                  >
                    <span
                      className="flex size-6 items-center justify-center rounded-full border-2 border-white shadow-md"
                      style={{
                        backgroundColor: pinPassed ? "var(--pass)" : "var(--accent)",
                        boxShadow:
                          !pinPassed && isWholeGarmentRework
                            ? "0 0 0 5px rgba(217, 56, 30, 0.24), 0 3px 10px rgba(0,0,0,0.28)"
                            : undefined,
                      }}
                    >
                      {pinPassed ? (
                        <Check className="size-3 text-white" strokeWidth={2.8} />
                      ) : (
                        <span className="size-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <span className="pointer-events-none absolute top-full left-1/2 mt-1.5 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--ink)]/92 px-2.5 py-0.5 atelier-sm text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                      <span>{pinLabel}</span>
                      {!pinPassed ? (
                        <span
                          className="rounded-full px-1.5 text-[11px] font-bold"
                          style={{
                            backgroundColor: isWholeGarmentRework
                              ? "var(--accent)"
                              : "var(--warn)",
                          }}
                        >
                          {reworkLabel}
                        </span>
                      ) : null}
                    </span>
                  </motion.button>
                );
              })}

          {/* Back-View 3-State Provenance Badge (T3-2) */}
          {stageView === "back" ? (
            <span
              data-back-provenance={
                !garment.backImage
                  ? "missing"
                  : garment.backImageSource === "ai_generated"
                    ? "ai_generated"
                    : "real_photo"
              }
              className="pointer-events-none absolute top-14 left-3 z-10 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold backdrop-blur-md"
              style={{
                borderColor:
                  !garment.backImage || garment.backImageSource === "ai_generated"
                    ? "var(--warn)"
                    : "var(--border)",
                backgroundColor:
                  !garment.backImage || garment.backImageSource === "ai_generated"
                    ? "var(--warn-soft)"
                    : "var(--surface)",
                color:
                  !garment.backImage || garment.backImageSource === "ai_generated"
                    ? "var(--warn)"
                    : "var(--ink)",
              }}
            >
              {!garment.backImage
                ? t("pinboard.backProvMissing")
                : garment.backImageSource === "ai_generated"
                  ? t("pinboard.backProvAi")
                  : t("pinboard.backProvReal")}
            </span>
          ) : null}

          {/* Crisp Floating Back View Inset */}
          <label
            className="absolute right-3 bottom-3 flex h-28 w-[84px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-white bg-[var(--surface)]/92 shadow-lg transition-transform duration-150 hover:scale-[1.03]"
            title={t("pinboard.backInsetTitle")}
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
              <>
                <img
                  src={garment.backImage}
                  alt={t("pinboard.backInsetAlt")}
                  className="h-full w-full object-cover object-top"
                  draggable={false}
                />
                <span
                  className="pointer-events-none absolute bottom-1 left-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor:
                      garment.backImageSource === "ai_generated"
                        ? "var(--warn)"
                        : "rgba(17, 18, 20, 0.78)",
                    color: "#ffffff",
                  }}
                >
                  {garment.backImageSource === "ai_generated"
                    ? t("pinboard.backShortAi")
                    : t("pinboard.backShortReal")}
                </span>
              </>
            ) : (
              <div className="flex flex-col items-center gap-1 px-2 text-center text-[var(--accent)]">
                <ImagePlus className="size-5" aria-hidden="true" />
                <span className="atelier-sm font-semibold">
                  {t("pinboard.addBackShort")}
                </span>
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
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="atelier-body font-bold text-[var(--ink)]">
                {passedCount}/{GATE_LABELS.length}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Big Visual 2-Column Gate Chips (No % clutter) */}
      <div className="flex flex-col gap-3 px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          {isEvaluating ? (
            <Shimmer>{t("pinboard.evaluating")}</Shimmer>
          ) : (
            <span className="atelier-sm font-semibold text-[var(--ink-muted)] tabular-nums">
              {passedCount}/{GATE_LABELS.length}
            </span>
          )}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onExpandReview}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
            >
              <Maximize2 className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>{t("pinboard.expandReview")}</span>
            </button>
            <button
              type="button"
              onClick={onRunCheck}
              disabled={isEvaluating}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--ink)] px-3.5 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span>{t("pinboard.recheck")}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {GATE_LABELS.map((item) => {
            const prob = gates[item.key] ?? 0;
            const passed = prob >= 0.72;
            const active = activeGate === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectGate(item.key)}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-transparent bg-[var(--bg-canvas)]/80 px-3.5 py-2.5 text-left transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-canvas)]"
                style={
                  active
                    ? {
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--accent-soft)",
                      }
                    : undefined
                }
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor: passed ? "var(--pass)" : "var(--accent)",
                    }}
                  />
                  <span className="truncate atelier-body font-semibold text-[var(--ink)]">
                    {t(item.labelKey)}
                  </span>
                </span>
                {passed ? (
                  <Check
                    className="size-4 shrink-0 text-[var(--pass)]"
                    strokeWidth={2.8}
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
