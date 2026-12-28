import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { AlertTriangle, Check, FileUp, GripHorizontal, HelpCircle, ImagePlus, MapPinPlus, Maximize2, Sparkles, X } from "lucide-react";
import { motion } from "motion/react";
import {
  useEffect,
  useMemo,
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
import { getGarmentClarification } from "../../lib/module01";
import type {
  EvaluationResponse,
  FixedPresetKind,
  GarmentPackage,
  GateKey,
  GateProbabilities,
  LandmarkPin,
  PinRole,
  VisualDoubt,
  VisualDoubtOption,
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
  onSelectPreset: (preset: FixedPresetKind) => void;
  onAddPin: (pin: LandmarkPin) => void;
  onRemovePin?: (pinId: string) => void;
  onApplyDoubtOption?: (doubt: VisualDoubt, option: VisualDoubtOption) => void;
  onMarkDoubtProvisional?: (doubt: VisualDoubt, option: VisualDoubtOption) => void;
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
  onRemovePin,
  onApplyDoubtOption,
  onMarkDoubtProvisional,
  onUploadPhoto,
  onUploadDxf,
  onRunCheck,
  onExpandReview,
}: SourcePinboardNodeProps) {
  const { locale, t, displayGarmentTitle, displayPinLabel } = useI18n();
  const garmentTitle = displayGarmentTitle(garment);
  const [pinboard, dispatchPinboard] = useReducer(
    pinboardTransition,
    undefined,
    createInitialPinboardState,
  );
  const { stageView, pinMode } = pinboard;
  const [pinBarOpen, setPinBarOpen] = useState(false);
  const [activeDoubtId, setActiveDoubtId] = useState<string | null>(null);
  const clarification = useMemo(
    () => getGarmentClarification(garment, gates, locale),
    [garment, gates, locale],
  );
  const activeDoubt = useMemo(
    () => clarification.visualDoubts.find((d) => d.id === activeDoubtId) ?? null,
    [clarification.visualDoubts, activeDoubtId],
  );
  const openDoubtCount = clarification.visualDoubts.filter((d) => d.status === "open").length;
  const gateLabelMap = useMemo(
    () => Object.fromEntries(GATE_LABELS.map((item) => [item.key, item.labelKey])) as Record<GateKey, MessageKey>,
    [],
  );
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

  useEffect(() => {
    setActiveDoubtId(null);
  }, [garment.id]);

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

          {/* Interactive Tailor Landmark Pins (Front & Back) — Rework-Cost Graded (T3-1) + Spot Doubts */}
          {stageView !== "flat" &&
            garment.pins
              .filter((p) => p.side === stageView)
              .map((pin) => {
                const matchedDoubt = clarification.visualDoubts.find(
                  (d) => d.pinId === pin.id,
                );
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
                const isCustomPin = pin.id.startsWith("pin-");
                return (
                  <div
                    key={pin.id}
                    style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                    className="group absolute -translate-x-1/2 -translate-y-1/2"
                  >
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.12 }}
                      whileTap={{ scale: 0.94 }}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        if (matchedDoubt) {
                          setActiveDoubtId((prev) =>
                            prev === matchedDoubt.id ? null : matchedDoubt.id,
                          );
                          return;
                        }
                        if (pin.preset) onSelectPreset(pin.preset);
                        else onSelectGate(pin.gate);
                      }}
                      className="cursor-pointer border-none bg-transparent p-0"
                      aria-label={t("pinboard.pinAria", { label: pinLabel })}
                    >
                      <span
                        className="flex size-6 items-center justify-center rounded-full border-2 border-white shadow-md"
                        style={{
                          backgroundColor:
                            matchedDoubt?.status === "provisional"
                              ? "var(--warn)"
                              : pinPassed
                                ? "var(--pass)"
                                : "var(--accent)",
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
                    </motion.button>
                    {isCustomPin && onRemovePin ? (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onRemovePin(pin.id);
                        }}
                        aria-label={t("m01.removePinAria")}
                        className="absolute -top-2 -right-2 hidden size-4 cursor-pointer items-center justify-center rounded-full bg-[var(--ink)] text-white shadow group-hover:flex"
                      >
                        <X className="size-2.5" aria-hidden="true" />
                      </button>
                    ) : null}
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
                  </div>
                );
              })}

          {/* Unpinned Visual Doubt Rings (Module 01 Step 04) */}
          {stageView !== "flat" &&
            clarification.visualDoubts
              .filter((d) => !d.pinId && d.side === stageView)
              .map((doubt) => {
                const selected = activeDoubtId === doubt.id;
                const dotColor =
                  doubt.status === "resolved"
                    ? "var(--pass)"
                    : doubt.status === "provisional"
                      ? "var(--warn)"
                      : "var(--accent)";
                return (
                  <motion.button
                    key={doubt.id}
                    type="button"
                    data-visual-doubt-pin={doubt.id}
                    whileHover={{ scale: 1.12 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setActiveDoubtId((prev) =>
                        prev === doubt.id ? null : doubt.id,
                      );
                    }}
                    style={{ left: `${doubt.x}%`, top: `${doubt.y}%` }}
                    className="group absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer border-none bg-transparent p-0"
                    aria-label={doubt.title}
                  >
                    <span
                      className="flex size-7 items-center justify-center rounded-full border-2 border-white shadow-md"
                      style={{
                        backgroundColor: dotColor,
                        boxShadow: selected
                          ? "0 0 0 5px rgba(37, 99, 235, 0.28)"
                          : "0 0 0 4px rgba(217, 56, 30, 0.18)",
                      }}
                    >
                      <HelpCircle className="size-3.5 text-white" aria-hidden="true" />
                    </span>
                    <span className="pointer-events-none absolute top-full left-1/2 mt-1.5 whitespace-nowrap rounded-full bg-[var(--ink)]/92 px-2.5 py-0.5 atelier-sm text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                      {doubt.title}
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

      {/* Big Visual 2-Column Gate Chips (Sorted by Rework Cost + Spot Doubts + Conflicts) */}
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
            {clarification.visualDoubts.length > 0 ? (
              <button
                type="button"
                data-open-doubts-btn="true"
                onClick={() =>
                  setActiveDoubtId((prev) =>
                    prev
                      ? null
                      : (clarification.visualDoubts.find((d) => d.status === "open")?.id ??
                        clarification.visualDoubts[0]?.id ??
                        null),
                  )
                }
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
              >
                <HelpCircle className="size-3.5 text-[var(--warn)]" aria-hidden="true" />
                <span>
                  {t("m01.doubtBtn", {
                    count: openDoubtCount || clarification.visualDoubts.length,
                  })}
                </span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onExpandReview}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
            >
              <Maximize2 className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>{t("pinboard.expandReview")}</span>
            </button>
            <button
              type="button"
              onClick={onRunCheck}
              disabled={isEvaluating}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--ink)] px-3 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span>{t("pinboard.recheck")}</span>
            </button>
          </div>
        </div>

        {/* Progressive-Disclosure Conflict & Conditional Trigger Alert Strip */}
        {clarification.contradictions.length > 0 ? (
          <div
            data-contradiction-strip="true"
            className="flex flex-col gap-1.5 rounded-2xl border border-[var(--warn)]/45 bg-[var(--warn-soft)] px-3 py-2.5"
          >
            {clarification.contradictions.slice(0, 2).map((issue) => (
              <button
                key={issue.id}
                type="button"
                onClick={() => onSelectPreset(issue.card)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 text-left text-[13px] text-[var(--ink)] hover:opacity-85"
              >
                <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                  <AlertTriangle
                    className="size-3.5 shrink-0"
                    style={{
                      color: issue.kind === "conflict" ? "var(--accent)" : "var(--warn)",
                    }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{issue.title}</span>
                </span>
                <span className="shrink-0 rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--ink)]">
                  {t("m01.jumpCard")}
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {/* Inline On-Spot Visual Doubt Drawer (2-4 Options with Look / Pattern / Seam Impact) */}
        {activeDoubt ? (
          <div
            data-doubt-drawer={activeDoubt.id}
            data-scrollable="true"
            className="flex max-h-[320px] flex-col gap-2.5 overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-[13px] font-bold text-[var(--ink)]">
                  {t("m01.doubtDrawerTitle", { title: activeDoubt.title })}
                </span>
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor:
                      activeDoubt.status === "resolved"
                        ? "var(--pass-soft)"
                        : activeDoubt.status === "provisional"
                          ? "var(--warn-soft)"
                          : "var(--accent-soft)",
                    color:
                      activeDoubt.status === "resolved"
                        ? "var(--pass)"
                        : activeDoubt.status === "provisional"
                          ? "var(--warn)"
                          : "var(--accent)",
                  }}
                >
                  {activeDoubt.status === "resolved"
                    ? t("m01.resolvedBadge")
                    : activeDoubt.status === "provisional"
                      ? t("m01.provisionalBadge")
                      : t("m01.openBadge")}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveDoubtId(null)}
                aria-label={t("m01.doubtClose")}
                className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            {clarification.visualDoubts.length > 1 ? (
              <div className="flex flex-wrap gap-1">
                {clarification.visualDoubts.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveDoubtId(item.id)}
                    className="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold transition-colors"
                    style={{
                      borderColor:
                        item.id === activeDoubt.id ? "var(--ink)" : "var(--border)",
                      backgroundColor:
                        item.id === activeDoubt.id ? "var(--ink)" : "var(--bg-canvas)",
                      color:
                        item.id === activeDoubt.id ? "var(--selected-ink)" : "var(--ink)",
                    }}
                  >
                    {item.title}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              {activeDoubt.options.map((opt) => {
                const chosen = activeDoubt.chosenOptionId === opt.id;
                const pct =
                  typeof opt.confidencePct === "number" && opt.confidencePct >= 45
                    ? opt.confidencePct
                    : 0;
                return (
                  <div
                    key={opt.id}
                    className="relative overflow-hidden rounded-xl border p-2.5"
                    style={{
                      borderColor: chosen ? "var(--ink)" : "var(--border)",
                      backgroundColor: chosen
                        ? "var(--surface-subtle)"
                        : "var(--bg-canvas)",
                    }}
                  >
                    {pct && !chosen ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--hint-soft)]"
                        style={{ width: `${pct}%` }}
                      />
                    ) : null}
                    <div className="relative z-1 flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-[var(--ink)]">
                        {opt.title}
                      </span>
                      {pct ? (
                        <span className="text-[12px] font-semibold tabular-nums text-[var(--ink-muted)]">
                          {pct}%
                        </span>
                      ) : null}
                    </div>
                    <div className="relative z-1 mt-1.5 grid grid-cols-1 gap-0.5 text-[12px] text-[var(--ink-muted)]">
                      <div>
                        <strong className="text-[var(--ink)]">{t("m01.impactAppearance")}</strong>{" "}
                        {opt.impact.appearance}
                      </div>
                      <div>
                        <strong className="text-[var(--ink)]">{t("m01.impactPattern")}</strong>{" "}
                        {opt.impact.pattern}
                      </div>
                      <div>
                        <strong className="text-[var(--ink)]">{t("m01.impactSeam")}</strong>{" "}
                        {opt.impact.seam}
                      </div>
                    </div>
                    <div className="relative z-1 mt-2 flex flex-wrap items-center gap-1.5">
                      {onApplyDoubtOption ? (
                        <button
                          type="button"
                          onClick={() => onApplyDoubtOption(activeDoubt, opt)}
                          className="cursor-pointer rounded-full bg-[var(--ink)] px-3 py-1 text-[12px] font-semibold text-white transition-opacity hover:opacity-90"
                        >
                          {t("m01.chooseOption")}
                        </button>
                      ) : null}
                      {onMarkDoubtProvisional ? (
                        <button
                          type="button"
                          onClick={() => onMarkDoubtProvisional(activeDoubt, opt)}
                          className="cursor-pointer rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1 text-[12px] font-semibold text-[var(--ink)] transition-colors hover:border-[var(--warn)]"
                        >
                          {t("m01.markProvisional")}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {clarification.followUpQuestions.length > 0 ? (
              <div className="flex flex-col gap-1 rounded-xl bg-[var(--hint-soft)] px-2.5 py-2 text-[12px]">
                <span className="font-bold text-[var(--hint)]">
                  {t("m01.followUpTitle")}
                </span>
                {clarification.followUpQuestions.map((fq) => (
                  <button
                    key={fq.id}
                    type="button"
                    onClick={() => onSelectPreset(fq.card)}
                    className="flex cursor-pointer items-center justify-between gap-2 text-left text-[var(--ink)] hover:underline"
                  >
                    <span>
                      {fq.zone} · {fq.question}
                    </span>
                    <span className="shrink-0 font-semibold text-[var(--hint)]">
                      {t("m01.jumpCard")}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          {clarification.reworkQueue.map((item) => {
            const passed = item.passed;
            const active = activeGate === item.key;
            const labelKey = gateLabelMap[item.key];
            return (
              <button
                key={item.key}
                type="button"
                data-rework-tier={item.tier}
                onClick={() => onSelectGate(item.key)}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-transparent bg-[var(--bg-canvas)]/80 px-3.5 py-2.5 text-left transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-canvas)]"
                style={
                  active
                    ? {
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--accent-soft)",
                      }
                    : item.hasConflict
                      ? {
                          borderColor: "var(--warn)",
                          backgroundColor: "var(--warn-soft)",
                        }
                      : undefined
                }
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor: item.hasConflict
                        ? "var(--warn)"
                        : passed
                          ? "var(--pass)"
                          : "var(--accent)",
                    }}
                  />
                  <span className="truncate atelier-body font-semibold text-[var(--ink)]">
                    {t(labelKey)}
                  </span>
                </span>
                {passed ? (
                  <Check
                    className="size-4 shrink-0 text-[var(--pass)]"
                    strokeWidth={2.8}
                    aria-hidden="true"
                  />
                ) : (
                  <span className="shrink-0 text-[11px] font-semibold text-[var(--ink-muted)]">
                    {t(`m01.tier.${item.tier}` as MessageKey)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
