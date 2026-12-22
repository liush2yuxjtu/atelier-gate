import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  AlertCircle,
  Check,
  Columns2,
  ExternalLink,
  FileDown,
  GripHorizontal,
  ImageIcon,
  Layers,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useI18n, type MessageKey } from "../../lib/i18n";
import {
  TOTAL_GATES,
  getDetailBatchProgress,
  getVisualApprovalStatusLabel,
  isApprovalBusy,
  isDetailBatchBusy,
  type ApprovalViewMode,
  type DetailBatchMachineState,
  type VisualApprovalMachineState,
} from "../../lib/machines";
import type {
  ApprovalGroup,
  ApprovalPresetId,
  GarmentPackage,
  SpecBlindSpot,
  SpecImageRole,
} from "../../lib/types";
import { Shimmer } from "../ai-elements";

export interface ApprovalPresetOption {
  id: ApprovalPresetId;
  group: ApprovalGroup;
  specRole: SpecImageRole;
  code: string;
  labelKey: MessageKey;
}

export const APPROVAL_GROUP_OPTIONS: Array<{
  id: ApprovalGroup;
  labelKey: MessageKey;
}> = [
  { id: "part_macro", labelKey: "approval.group.part_macro" },
  { id: "missing_view", labelKey: "approval.group.missing_view" },
  { id: "composite_edit", labelKey: "approval.group.composite_edit" },
  { id: "final_handoff", labelKey: "approval.group.final_handoff" },
];

export const APPROVAL_PRESET_OPTIONS: ApprovalPresetOption[] = [
  // C: High-craft key-part zoom-in macro approval (ZS-01..ZS-02 + US-09..US-14)
  { id: "collar_shoulder_zoom", group: "part_macro", specRole: "zoom_in", code: "ZS-01", labelKey: "approval.preset.collar_shoulder_zoom" },
  { id: "back_neck_hairup_zoom", group: "part_macro", specRole: "zoom_in", code: "ZS-02", labelKey: "approval.preset.back_neck_hairup_zoom" },
  { id: "ruching_knot_macro", group: "part_macro", specRole: "zoom_in", code: "US-09", labelKey: "approval.preset.ruching_knot_macro" },
  { id: "corset_boning_macro", group: "part_macro", specRole: "zoom_in", code: "US-10", labelKey: "approval.preset.corset_boning_macro" },
  { id: "lace_sheer_macro", group: "part_macro", specRole: "zoom_in", code: "US-11", labelKey: "approval.preset.lace_sheer_macro" },
  { id: "front_closure_macro", group: "part_macro", specRole: "zoom_in", code: "US-13", labelKey: "approval.preset.front_closure_macro" },
  { id: "side_closure_macro", group: "part_macro", specRole: "zoom_in", code: "US-14", labelKey: "approval.preset.side_closure_macro" },
  { id: "back_closure_macro", group: "part_macro", specRole: "zoom_in", code: "US-12", labelKey: "approval.preset.back_closure_macro" },
  // A: Different angles, missing view & de-occlusion (VA-01 + US-01..US-04)
  { id: "untucked_hem_angle", group: "missing_view", specRole: "different_angle", code: "VA-01", labelKey: "approval.preset.untucked_hem_angle" },
  { id: "missing_back", group: "missing_view", specRole: "different_angle", code: "US-01", labelKey: "approval.preset.missing_back" },
  { id: "unoccluded_front", group: "missing_view", specRole: "different_angle", code: "US-02", labelKey: "approval.preset.unoccluded_front" },
  { id: "front_straighten", group: "missing_view", specRole: "different_angle", code: "US-03", labelKey: "approval.preset.front_straighten" },
  { id: "sketch_to_real", group: "missing_view", specRole: "different_angle", code: "US-04", labelKey: "approval.preset.sketch_to_real" },
  // B: Cross-edit composite preview (US-05..US-08)
  { id: "fabric_silhouette", group: "composite_edit", specRole: "different_angle", code: "US-05", labelKey: "approval.preset.fabric_silhouette" },
  { id: "sleeve_proportion", group: "composite_edit", specRole: "different_angle", code: "US-06", labelKey: "approval.preset.sleeve_proportion" },
  { id: "length_slit", group: "composite_edit", specRole: "different_angle", code: "US-07", labelKey: "approval.preset.length_slit" },
  { id: "neckline_strap_edit", group: "composite_edit", specRole: "zoom_in", code: "US-08", labelKey: "approval.preset.neckline_strap_edit" },
  // E: Final sign-off & 2D/3D handoff (US-17..US-20)
  { id: "final_signoff", group: "final_handoff", specRole: "different_angle", code: "US-17", labelKey: "approval.preset.final_signoff" },
  { id: "style3d_target", group: "final_handoff", specRole: "different_angle", code: "US-18", labelKey: "approval.preset.style3d_target" },
  { id: "size_base_fit", group: "final_handoff", specRole: "different_angle", code: "US-19", labelKey: "approval.preset.size_base_fit" },
  { id: "external_review_sheet", group: "final_handoff", specRole: "different_angle", code: "US-20", labelKey: "approval.preset.external_review_sheet" },
];

function openImageInNewTab(url: string) {
  if (url.startsWith("data:")) {
    const match = url.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      const bin = atob(match[2]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blobUrl = URL.createObjectURL(
        new Blob([bytes], { type: match[1] }),
      );
      window.open(blobUrl, "_blank", "noopener,noreferrer");
      return;
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

interface ImageApprovalNodeProps {
  garment: GarmentPackage;
  passedCount: number;
  approvalState: VisualApprovalMachineState;
  detailBatch: DetailBatchMachineState;
  plannedBatchCount: number;
  hintReason: "missing_input" | "ready_finalize" | null;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
  onSelectGroup: (group: ApprovalGroup, firstPreset: ApprovalPresetId) => void;
  onSelectPreset: (preset: ApprovalPresetId) => void;
  onSelectBlindSpot: (spot: SpecBlindSpot) => void;
  onSelectCandidate: (candidateId: string) => void;
  onSetViewMode: (viewMode: ApprovalViewMode) => void;
  onGenerate: (
    presetId: ApprovalPresetId,
    revisionNote: string,
    candidateCount?: 1 | 2,
  ) => void;
  onApprove: () => void;
  onRejectAndRegenerate: (revisionNote: string) => void;
  onStartBatchGeneration: (revisionNote?: string) => void;
  onRegenBatchSlot: (
    slotId: string,
    candidateCount: 1 | 2,
    revisionNote?: string,
  ) => void;
  onSelectBatchSlot: (slotId: string) => void;
  onSelectBatchCandidate: (slotId: string, candidateId: string) => void;
  onToggleBatchInclude: (slotId: string) => void;
  onFinalizeBatch: () => void;
  onOpenReadySeal: () => void;
  onExportReviewSheet: () => void;
}

export function ImageApprovalNode({
  garment,
  passedCount,
  approvalState,
  detailBatch,
  plannedBatchCount,
  hintReason,
  dragHandleProps,
  onSelectGroup,
  onSelectPreset,
  onSelectBlindSpot,
  onSelectCandidate,
  onSetViewMode,
  onGenerate,
  onApprove,
  onRejectAndRegenerate,
  onStartBatchGeneration,
  onRegenBatchSlot,
  onSelectBatchSlot,
  onSelectBatchCandidate,
  onToggleBatchInclude,
  onFinalizeBatch,
  onOpenReadySeal,
  onExportReviewSheet,
}: ImageApprovalNodeProps) {
  const { locale, t, displayGarmentTitle } = useI18n();
  const {
    phase,
    artifact,
    candidates,
    selectedCandidateId,
    group: activeGroup,
    preset: activePreset,
    draftNote: initialNote,
    viewMode,
    error: errorLine,
  } = approvalState;
  const isGenerating = isApprovalBusy(approvalState);
  const isBatchBusy = isDetailBatchBusy(detailBatch);
  const batchProgress = getDetailBatchProgress(detailBatch);
  const canFinalizeBatch = passedCount === TOTAL_GATES && batchProgress.includedReady > 0 &&
    !isBatchBusy && !detailBatch.staleAfterEdit;
  const [revisionNote, setRevisionNote] = useState(initialNote);
  useEffect(() => {
    setRevisionNote(initialNote);
  }, [initialNote]);
  const [batchViewMode, setBatchViewMode] = useState<"generated" | "compare">(
    "generated",
  );

  const blindSpots = garment.specBlindSpots ?? [];
  const refUrls = new Set<string>();
  if (garment.frontImage) refUrls.add(garment.frontImage);
  if (garment.backImage) refUrls.add(garment.backImage);

  const lockedGallery = (garment.approvalGallery ?? []).filter(
    (item) =>
      item.status === "approved" &&
      Boolean(item.imageUrl) &&
      item.presetId !== "missing_back" &&
      !refUrls.has(item.imageUrl),
  );
  const lockedZoomCount = lockedGallery.filter(
    (item) =>
      (item.specRole ??
        (item.group === "part_macro" ? "zoom_in" : "different_angle")) ===
      "zoom_in",
  ).length;
  const lockedAngleCount = lockedGallery.length - lockedZoomCount;

  const groupPresets = APPROVAL_PRESET_OPTIONS.filter(
    (p) => p.group === activeGroup,
  );
  const currentPresetMeta =
    APPROVAL_PRESET_OPTIONS.find((p) => p.id === activePreset) ??
    APPROVAL_PRESET_OPTIONS[0];
  const currentPresetLabel = t(currentPresetMeta.labelKey);

  const isApproved = phase === "approved";
  const isMissingBackFlow =
    (artifact?.presetId ?? activePreset) === "missing_back";
  const hasCandidateChoice = candidates.length >= 2 && !isGenerating;
  const hasBatchSlots = detailBatch.slots.length > 0;
  const isBatchFinalized = detailBatch.phase === "finalized";
  const canStartBatch =
    Boolean(garment.frontImage) && Boolean(garment.backImage);

  const activeBatchSlot =
    detailBatch.slots.find((s) => s.id === detailBatch.activeSlotId) ??
    detailBatch.slots.find((s) => s.status === "ready") ??
    detailBatch.slots[0] ??
    null;

  const headerApproved = isBatchFinalized || (isApproved && !hasBatchSlots);
  const statusText = hasBatchSlots
    ? detailBatch.phase === "generating"
      ? t("batch.status.generating", {
          done: batchProgress.done,
          total: batchProgress.total,
        })
      : detailBatch.phase === "finalized"
        ? t("batch.status.finalized", { count: batchProgress.includedReady })
        : detailBatch.phase === "error"
          ? t("batch.status.error")
          : t("batch.status.pending_review", {
              ready: batchProgress.ready,
              total: batchProgress.total,
            })
    : getVisualApprovalStatusLabel(approvalState, locale);

  const statusColor = headerApproved
    ? "var(--pass)"
    : phase === "idle" && !hasBatchSlots
      ? "var(--ink-muted)"
      : "var(--accent)";

  const referenceForPreset = (presetId: ApprovalPresetId | undefined) => {
    if (presetId === "back_closure_macro" || presetId === "back_neck_hairup_zoom") {
      return garment.backImage || garment.frontImage;
    }
    if (presetId === "front_closure_macro" || presetId === "missing_back") {
      return garment.frontImage;
    }
    return garment.frontImage || garment.backImage || undefined;
  };
  const referenceImage = referenceForPreset(activePreset);
  const batchCompareReference = referenceForPreset(activeBatchSlot?.presetId);
  const artifactIsMacro = (artifact?.specRole ?? currentPresetMeta.specRole) === "zoom_in";

  const artifactFocusLabel = artifact
    ? t(`approval.preset.${artifact.presetId}` as MessageKey) ||
      artifact.focusLabel
    : "";

  const singleViewStudio = (
    <div className="flex flex-col gap-3">
      {/* Visual Blind-Spot Spec Switcher (when no batch slots are active) */}
      {!hasBatchSlots && blindSpots.length > 0 ? (
        <div className="flex flex-col gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
          <div className="atelier-sm font-semibold text-[var(--ink)]">
            {t("approval.blindSpotsHeading")}
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {blindSpots.map((spot) => {
              const isActiveSpot = activePreset === spot.presetId;
              const locked = lockedGallery.find(
                (item) => item.presetId === spot.presetId,
              );
              const spotTitle = locale === "en" ? spot.titleEn : spot.titleZh;
              const roleLabel =
                spot.specRole === "zoom_in"
                  ? t("approval.role.zoom_in")
                  : t("approval.role.different_angle");
              return (
                <button
                  key={spot.id}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => onSelectBlindSpot(spot)}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left atelier-sm transition-colors duration-150 disabled:opacity-60"
                  style={{
                    borderColor: isActiveSpot
                      ? "var(--ink)"
                      : locked
                        ? "var(--pass)"
                        : "var(--border)",
                    backgroundColor: isActiveSpot
                      ? "var(--surface)"
                      : "var(--bg-canvas)",
                    color: "var(--ink)",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="shrink-0 rounded-full px-2.5 py-0.5 text-[13px] font-semibold text-white"
                      style={{
                        backgroundColor:
                          spot.specRole === "zoom_in"
                            ? "var(--accent)"
                            : "var(--pass)",
                      }}
                    >
                      {roleLabel}
                    </span>
                    <span className="truncate font-medium">{spotTitle}</span>
                  </div>
                  {locked ? (
                    <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--pass)]">
                      <Check
                        className="size-3.5"
                        strokeWidth={2.6}
                        aria-hidden="true"
                      />
                      <span>
                        {locked.variantLabel
                          ? t("approval.optionBadge", {
                              label: locked.variantLabel,
                            })
                          : t("approval.lockedBadge")}
                      </span>
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {artifact || candidates.length >= 2 ? (
        <details className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)]/60 px-3 py-2">
          <summary className="cursor-pointer select-none atelier-sm font-semibold text-[var(--ink-muted)]">
            {currentPresetLabel}
          </summary>
          <div className="mt-2.5 flex flex-col gap-2">
            <SegmentedControl
              value={activeGroup}
              onValueChange={(value) => {
                const nextGroup = value as ApprovalGroup;
                const firstInGroup = APPROVAL_PRESET_OPTIONS.find(
                  (p) => p.group === nextGroup,
                );
                onSelectGroup(nextGroup, firstInGroup?.id ?? activePreset);
              }}
              className="ui-segmented w-full justify-between"
            >
              <SegmentedControlIndicator className="ui-segmented-indicator" />
              {APPROVAL_GROUP_OPTIONS.map((grp) => (
                <SegmentedControlItem
                  key={grp.id}
                  value={grp.id}
                  className="ui-segmented-item flex-1 text-center"
                >
                  {t(grp.labelKey)}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>

            <div className="grid grid-cols-2 gap-1.5">
              {groupPresets.map((opt) => {
                const selected = activePreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => onSelectPreset(opt.id)}
                    className="flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left atelier-sm transition-colors duration-150 disabled:opacity-60"
                    style={{
                      borderColor: selected ? "var(--ink)" : "var(--border)",
                      backgroundColor: selected
                        ? "var(--surface)"
                        : "var(--surface)",
                      color: "var(--ink)",
                      fontWeight: selected ? 600 : 500,
                    }}
                  >
                    <span className="truncate">{t(opt.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </details>
      ) : (
        <>
          <SegmentedControl
            value={activeGroup}
            onValueChange={(value) => {
              const nextGroup = value as ApprovalGroup;
              const firstInGroup = APPROVAL_PRESET_OPTIONS.find(
                (p) => p.group === nextGroup,
              );
              onSelectGroup(nextGroup, firstInGroup?.id ?? activePreset);
            }}
            className="ui-segmented w-full justify-between"
          >
            <SegmentedControlIndicator className="ui-segmented-indicator" />
            {APPROVAL_GROUP_OPTIONS.map((grp) => (
              <SegmentedControlItem
                key={grp.id}
                value={grp.id}
                className="ui-segmented-item flex-1 text-center"
              >
                {t(grp.labelKey)}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>

          <div className="grid grid-cols-2 gap-1.5">
            {groupPresets.map((opt) => {
              const selected = activePreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => onSelectPreset(opt.id)}
                  className="flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left atelier-sm transition-colors duration-150 disabled:opacity-60"
                  style={{
                    borderColor: selected ? "var(--ink)" : "var(--border)",
                    backgroundColor: selected
                      ? "var(--surface-subtle)"
                      : "var(--surface)",
                    color: "var(--ink)",
                    fontWeight: selected ? 600 : 500,
                  }}
                >
                  <span className="truncate">{t(opt.labelKey)}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Single-View Approval Stage */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-canvas)]">
        {artifact && !isGenerating ? (
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSetViewMode("generated")}
                className="cursor-pointer rounded-full px-2.5 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  backgroundColor:
                    viewMode === "generated" ? "var(--ink)" : "transparent",
                  color:
                    viewMode === "generated" ? "#ffffff" : "var(--ink-muted)",
                }}
              >
                {t("approval.viewGenerated")}
              </button>
              <button
                type="button"
                onClick={() => onSetViewMode("compare")}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 atelier-sm font-medium transition-colors duration-150"
                style={{
                  backgroundColor:
                    viewMode === "compare" ? "var(--ink)" : "transparent",
                  color:
                    viewMode === "compare" ? "#ffffff" : "var(--ink-muted)",
                }}
              >
                <Columns2 className="size-3.5" aria-hidden="true" />
                <span>{t("approval.viewCompare")}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => openImageInNewTab(artifact.imageUrl)}
              className="inline-flex cursor-pointer items-center gap-1 border-none bg-transparent p-0 atelier-sm font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--ink)]"
            >
              <span>{t("approval.openOriginal")}</span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {isGenerating ? (
          <div className="flex h-[340px] flex-col items-center justify-center gap-3 px-6 text-center">
            <motion.div
              animate={{ scale: [0.96, 1.04, 0.96], opacity: [0.7, 1, 0.7] }}
              transition={{
                duration: 1.8,
                repeat: Infinity,
                ease: "easeInOut",
              }}
              className="flex size-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"
            >
              <Sparkles className="size-5" aria-hidden="true" />
            </motion.div>
            <div className="atelier-body font-medium">
              <Shimmer>{t("approval.generating")}</Shimmer>
            </div>
            <p className="m-0 atelier-sm text-[var(--ink-muted)]">
              {currentPresetLabel}
            </p>
          </div>
        ) : hasCandidateChoice ? (
          <div className="flex flex-col gap-2 p-2">
            <div className="grid grid-cols-2 gap-2">
              {candidates.slice(0, 2).map((cand, idx) => {
                const isPicked = selectedCandidateId === cand.id;
                const isLockedCand =
                  lockedGallery.some((item) => item.id === cand.id) ||
                  (isApproved && artifact?.id === cand.id);
                const optLabel = cand.variantLabel || (idx === 0 ? "A" : "B");
                const optTitle =
                  locale === "en"
                    ? cand.optionTitleEn || cand.focusLabel
                    : cand.optionTitle || cand.focusLabel;
                const isMacro = (cand.specRole ?? currentPresetMeta.specRole) === "zoom_in";
                const candRole =
                  isMacro
                    ? t("approval.role.zoom_in")
                    : t("approval.role.different_angle");
                return (
                  <button
                    key={cand.id}
                    type="button"
                    data-candidate-id={cand.id}
                    data-candidate-selected={isPicked ? "true" : "false"}
                    onClick={() => onSelectCandidate(cand.id)}
                    className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border-2 bg-[var(--surface)] text-left transition-all duration-150"
                    style={{
                      borderColor: isLockedCand
                        ? "var(--pass)"
                        : isPicked
                          ? "var(--ink)"
                          : "var(--border)",
                    }}
                  >
                    <div className={`relative w-full overflow-hidden bg-[var(--bg-canvas)] ${isMacro ? "aspect-square" : "aspect-[3/4]"}`}>
                      <img
                        src={cand.imageUrl}
                        alt={optTitle}
                        className={`h-full w-full transition-transform duration-200 group-hover:scale-[1.02] ${isMacro ? "object-contain" : "object-cover object-top"}`}
                        draggable={false}
                      />
                      <span
                        className="pointer-events-none absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 atelier-sm font-semibold text-white"
                        style={{
                          backgroundColor: isLockedCand
                            ? "var(--pass)"
                            : isPicked
                              ? "var(--ink)"
                              : "rgba(17,18,20,0.75)",
                        }}
                      >
                        {t("approval.optionBadge", { label: optLabel })}
                      </span>
                      <span
                        className="pointer-events-none absolute top-2.5 right-2.5 rounded-full px-2.5 py-0.5 atelier-sm font-semibold text-white"
                        style={{
                          backgroundColor:
                            isMacro
                              ? "var(--accent)"
                              : "var(--pass)",
                        }}
                      >
                        {candRole}
                      </span>
                      {isPicked ? (
                        <span
                          className="pointer-events-none absolute right-2 bottom-2 flex size-6 items-center justify-center rounded-full text-white shadow-sm"
                          style={{
                            backgroundColor: isLockedCand
                              ? "var(--pass)"
                              : "var(--ink)",
                          }}
                        >
                          <Check
                            className="size-3.5"
                            strokeWidth={2.8}
                            aria-hidden="true"
                          />
                        </span>
                      ) : null}
                    </div>
                    <div className="border-t border-[var(--border)] px-2.5 py-2 atelier-sm font-medium text-[var(--ink)]">
                      <span className="line-clamp-2 leading-snug">
                        {optTitle}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : artifact ? (
          viewMode === "compare" ? (
            <div className="grid grid-cols-2 gap-px bg-[var(--border)]">
              <div className="flex flex-col bg-[var(--bg-canvas)]">
                <img
                  src={referenceImage}
                  alt={t("approval.refAlt")}
                  className="h-[380px] w-full object-cover object-top"
                  draggable={false}
                />
                <div className="px-3 py-2 text-center atelier-sm font-semibold text-[var(--ink-muted)]">
                  {t("approval.originalLabel")}
                </div>
              </div>
              <div className="flex flex-col bg-[var(--bg-canvas)]">
                <img
                  src={artifact.imageUrl}
                  alt={artifactFocusLabel}
                  className={`h-[380px] w-full ${artifactIsMacro ? "object-contain" : "object-cover object-top"}`}
                  draggable={false}
                />
                <div className="px-3 py-2 text-center atelier-sm font-semibold text-[var(--ink)]">
                  {artifactFocusLabel}
                </div>
              </div>
            </div>
          ) : (
            <img
              src={artifact.imageUrl}
              alt={artifactFocusLabel}
              className="block h-[420px] w-full bg-[var(--bg-canvas)] object-contain"
              draggable={false}
            />
          )
        ) : (
          <div className="flex flex-col">
            <div className="relative h-[320px] w-full overflow-hidden bg-[var(--bg-canvas)]">
              {referenceImage ? (
                <img
                  src={referenceImage}
                  alt={displayGarmentTitle(garment)}
                  className="h-full w-full object-cover object-top"
                  draggable={false}
                />
              ) : (
                <div className="flex h-full items-center justify-center atelier-sm text-[var(--ink-muted)]">
                  {t("approval.noRef")}
                </div>
              )}
              <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-[var(--surface)]/92 px-3.5 py-1 atelier-body font-bold text-[var(--ink)] backdrop-blur-xs">
                {currentPresetLabel}
              </span>
            </div>
          </div>
        )}
      </div>

      {!hasBatchSlots && !artifact ? (
        <input
          type="text"
          value={revisionNote}
          onChange={(e) => setRevisionNote(e.target.value)}
          disabled={isGenerating}
          placeholder={t("approval.notePlaceholder")}
          aria-label={t("approval.noteAria")}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 atelier-sm text-[var(--ink)] outline-none transition-colors duration-150 placeholder:text-[var(--ink-muted)] focus:border-[var(--ink)] disabled:opacity-60"
        />
      ) : null}

      {errorLine ? (
        <p className="m-0 atelier-sm font-medium text-[var(--accent)]">
          {errorLine}
        </p>
      ) : null}

      {!artifact ? (
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => onGenerate(activePreset, revisionNote, 2)}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-5 py-2.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
          >
            <Sparkles className="size-4" aria-hidden="true" />
            <span>
              {isGenerating
                ? t("approval.btnGenerating")
                : t("approval.btnGeneratePair", { label: currentPresetLabel })}
            </span>
          </button>
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => onGenerate(activePreset, revisionNote, 1)}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 atelier-sm font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:border-[var(--ink)] hover:text-[var(--ink)] disabled:opacity-60"
          >
            <span>
              {t("approval.btnGenerateSingle")} · {currentPresetLabel}
            </span>
          </button>
        </div>
      ) : isApproved ? (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => onRejectAndRegenerate(revisionNote)}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] disabled:opacity-60"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>{t("approval.btnRegenerate")}</span>
            </button>
            <button
              type="button"
              onClick={onOpenReadySeal}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--pass)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-92"
            >
              <Check className="size-3.5" strokeWidth={2.6} aria-hidden="true" />
              <span>{t("approval.specSetOpenHandoff")}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onExportReviewSheet}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
          >
            <FileDown
              className="size-3.5 text-[var(--accent)]"
              aria-hidden="true"
            />
            <span>{t("approval.btnExportSheet")}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-[1fr_1.45fr] gap-2">
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => onRejectAndRegenerate(revisionNote)}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] disabled:opacity-60"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>{t("approval.btnRejectRegen")}</span>
          </button>
          <button
            type="button"
            disabled={isGenerating}
            onClick={onApprove}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--pass)] px-4 py-2.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-92 disabled:opacity-60"
          >
            <Check className="size-4" strokeWidth={2.6} aria-hidden="true" />
            <span>
              {isMissingBackFlow
                ? garment.backImage
                  ? t("approval.btnApproveReplaceBack")
                  : t("approval.btnApproveBack")
                : hasCandidateChoice
                  ? t("approval.btnLockChosen")
                  : t("approval.btnApproveDraft")}
            </span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div
      data-approval-phase={phase}
      data-batch-phase={detailBatch.phase}
      className="flex flex-col overflow-hidden rounded-[20px]"
    >
      {/* Drag Handle Header */}
      <div
        {...dragHandleProps}
        className="flex cursor-grab items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5 active:cursor-grabbing"
        style={
          headerApproved ? { backgroundColor: "var(--pass-soft)" } : undefined
        }
      >
        <div className="flex min-w-0 items-center gap-2">
          {headerApproved ? (
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--pass)] text-white">
              <Check className="size-3.5" strokeWidth={2.8} aria-hidden="true" />
            </span>
          ) : (
            <ImageIcon
              className="size-4 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
          )}
          <h3 className="atelier-heading truncate">
            {t("cardTitle.image_approval")}
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <span
            className="atelier-sm font-semibold tabular-nums"
            style={{ color: statusColor }}
          >
            {statusText}
          </span>
          <GripHorizontal
            className="size-4 text-[var(--ink-muted)]"
            aria-hidden="true"
          />
        </div>
      </div>

      <div className="flex flex-col gap-3 p-4">
        {/* Conditional Hint Banner */}
        {hintReason && !hasBatchSlots ? (
          <div
            data-image-hint-reason={hintReason}
            className="rounded-xl border px-3 py-2 atelier-sm font-medium"
            style={
              hintReason === "missing_input"
                ? {
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--ink)",
                  }
                : {
                    borderColor: "var(--pass)",
                    backgroundColor: "var(--pass-soft)",
                    color: "var(--ink)",
                  }
            }
          >
            {hintReason === "missing_input"
              ? t("approval.banner.missing_input")
              : t("approval.banner.ready_finalize")}
          </div>
        ) : null}

        {/* Automatic Batch Detail Image-Set Stage */}
        {hasBatchSlots ? (
          <div className="flex flex-col gap-3">
            {/* Batch Header & Progress Bar */}
            <div className="flex flex-col gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 atelier-sm font-semibold text-[var(--ink)]">
                  <Layers
                    className="size-3.5 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <span>{t("batch.heading")}</span>
                </div>
                <span
                  className="rounded-full px-2.5 py-0.5 text-[13px] font-semibold text-white tabular-nums"
                  style={{
                    backgroundColor: isBatchFinalized
                      ? "var(--pass)"
                      : detailBatch.phase === "error"
                        ? "var(--accent)"
                        : "var(--ink)",
                  }}
                >
                  {statusText}
                </span>
              </div>
              {detailBatch.staleAfterEdit ? (
                <div className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink)]">
                  {t("batch.staleBanner")}
                </div>
              ) : isBatchBusy ? (
                <div className="atelier-sm text-[var(--ink-muted)]">
                  <Shimmer>{t("batch.autoBanner")}</Shimmer>
                </div>
              ) : null}
            </div>

            {/* Multi-Plate Batch Grid */}
            <div
              className="grid max-h-[430px] grid-cols-2 gap-2 overflow-y-auto pr-0.5"
              data-scrollable="true"
            >
              {detailBatch.slots.map((slot) => {
                const isSelected = activeBatchSlot?.id === slot.id;
                const slotTitle =
                  locale === "en"
                    ? slot.titleEnOverride || t(slot.titleKey)
                    : slot.titleZhOverride || t(slot.titleKey);
                const isMacro = slot.specRole === "zoom_in";
                const roleLabel =
                  isMacro
                    ? t("approval.role.zoom_in")
                    : t("approval.role.different_angle");
                const isLockedPlate =
                  isBatchFinalized && slot.included && slot.status === "ready";
                return (
                  <div
                    key={slot.id}
                    data-batch-slot-id={slot.id}
                    data-batch-slot-status={slot.status}
                    className="flex flex-col overflow-hidden rounded-xl border-2 bg-[var(--surface)] transition-all duration-150"
                    style={{
                      borderColor: isLockedPlate
                        ? "var(--pass)"
                        : isSelected
                          ? "var(--ink)"
                          : "var(--border)",
                      opacity:
                        slot.status === "ready" && !slot.included ? 0.56 : 1,
                    }}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectBatchSlot(slot.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectBatchSlot(slot.id);
                        }
                      }}
                      className={`relative w-full cursor-pointer overflow-hidden bg-[var(--bg-canvas)] ${isMacro ? "aspect-square" : "aspect-[3/4]"}`}
                    >
                      {slot.status === "generating" ? (
                        <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center">
                          <motion.div
                            animate={{
                              scale: [0.94, 1.06, 0.94],
                              opacity: [0.65, 1, 0.65],
                            }}
                            transition={{
                              duration: 1.6,
                              repeat: Infinity,
                              ease: "easeInOut",
                            }}
                            className="flex size-9 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"
                          >
                            <Sparkles className="size-4" aria-hidden="true" />
                          </motion.div>
                          <span className="atelier-sm font-medium text-[var(--ink-muted)]">
                            <Shimmer>{t("batch.plateRendering")}</Shimmer>
                          </span>
                        </div>
                      ) : slot.status === "error" ? (
                        <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center">
                          <AlertCircle
                            className="size-6 text-[var(--accent)]"
                            aria-hidden="true"
                          />
                          <span className="atelier-sm font-medium text-[var(--ink)]">
                            {t("batch.plateFailed")}
                          </span>
                          <button
                            type="button"
                            disabled={isBatchBusy}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRegenBatchSlot(slot.id, 1, revisionNote);
                            }}
                            className="cursor-pointer rounded-full bg-[var(--ink)] px-3 py-1 atelier-sm font-semibold text-white disabled:opacity-50"
                          >
                            {t("batch.plateRetry")}
                          </button>
                        </div>
                      ) : slot.artifact ? (
                        <img
                          src={slot.artifact.imageUrl}
                          alt={slotTitle}
                          className={`h-full w-full ${isMacro ? "object-contain" : "object-cover object-top"}`}
                          draggable={false}
                        />
                      ) : null}

                      {/* Role Badge */}
                      <span
                        className="pointer-events-none absolute top-2 left-2 rounded-full px-2.5 py-0.5 atelier-sm font-semibold text-white"
                        style={{
                          backgroundColor:
                            isMacro
                              ? "var(--accent)"
                              : "var(--pass)",
                        }}
                      >
                        {roleLabel}
                      </span>

                      {/* Include/Exclude Checkbox */}
                      {slot.status === "ready" ? (
                        <button
                          type="button"
                          disabled={isBatchBusy}
                          aria-label={t("batch.plateIncludeAria")}
                          aria-pressed={slot.included}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleBatchInclude(slot.id);
                          }}
                          className="absolute top-1.5 right-1.5 flex size-6 cursor-pointer items-center justify-center rounded-full border border-white/80 text-white shadow-xs transition-colors duration-150 disabled:opacity-50"
                          style={{
                            backgroundColor: slot.included
                              ? "var(--pass)"
                              : "rgba(17,18,20,0.45)",
                          }}
                        >
                          {slot.included ? (
                            <Check
                              className="size-3.5"
                              strokeWidth={2.8}
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      ) : null}

                      {/* Inline A/B Candidate Switcher when 2 candidates exist */}
                      {slot.status === "ready" && slot.candidates.length >= 2 ? (
                        <div className="absolute right-1.5 bottom-1.5 left-1.5 flex items-center justify-center gap-1">
                          {slot.candidates.slice(0, 2).map((cand, idx) => {
                            const label =
                              cand.variantLabel || (idx === 0 ? "A" : "B");
                            const activeCand =
                              slot.selectedCandidateId === cand.id;
                            return (
                              <button
                                key={cand.id}
                                type="button"
                                disabled={isBatchBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectBatchCandidate(slot.id, cand.id);
                                }}
                                className="cursor-pointer rounded-full px-2.5 py-0.5 text-[13px] font-semibold backdrop-blur-xs transition-colors duration-150 disabled:opacity-50"
                                style={{
                                  backgroundColor: activeCand
                                    ? "var(--ink)"
                                    : "rgba(255,255,255,0.88)",
                                  color: activeCand ? "#ffffff" : "var(--ink)",
                                }}
                              >
                                {t("approval.optionBadge", { label })}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>

                    {/* Plate Footer */}
                    <div className="flex items-center justify-between gap-1.5 border-t border-[var(--border)] px-2.5 py-2">
                      <span
                        className="truncate atelier-sm font-semibold text-[var(--ink)]"
                        title={slotTitle}
                      >
                        {slotTitle}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isBatchBusy}
                          title={t("batch.plateRegen")}
                          onClick={() =>
                            onRegenBatchSlot(slot.id, 1, revisionNote)
                          }
                          className="inline-flex cursor-pointer items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[13px] font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] disabled:opacity-50"
                        >
                          <RefreshCw className="size-2.5" aria-hidden="true" />
                          <span>{t("batch.plateRegen")}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBatchBusy}
                          title={t("batch.plateAb")}
                          onClick={() =>
                            onRegenBatchSlot(slot.id, 2, revisionNote)
                          }
                          className="cursor-pointer rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[13px] font-semibold text-[var(--ink-muted)] transition-colors duration-150 hover:border-[var(--ink)] hover:text-[var(--ink)] disabled:opacity-50"
                        >
                          {t("batch.plateAb")}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Active Plate Enlarged Inspector / Compare */}
            {activeBatchSlot?.artifact ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-canvas)]">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-batch-view-mode="generated"
                      onClick={() => setBatchViewMode("generated")}
                      className="cursor-pointer rounded-full border px-3 py-1 text-[13px] font-semibold transition-colors duration-150"
                      style={{
                        backgroundColor:
                          batchViewMode === "generated"
                            ? "var(--ink)"
                            : "var(--surface-subtle)",
                        borderColor:
                          batchViewMode === "generated"
                            ? "var(--ink)"
                            : "var(--border)",
                        color:
                          batchViewMode === "generated"
                            ? "#ffffff"
                            : "var(--ink)",
                      }}
                    >
                      {t("approval.viewGenerated")}
                    </button>
                    <button
                      type="button"
                      data-batch-view-mode="compare"
                      onClick={() => setBatchViewMode("compare")}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-semibold transition-colors duration-150"
                      style={{
                        backgroundColor:
                          batchViewMode === "compare"
                            ? "var(--ink)"
                            : "var(--surface-subtle)",
                        borderColor:
                          batchViewMode === "compare"
                            ? "var(--ink)"
                            : "var(--border)",
                        color:
                          batchViewMode === "compare"
                            ? "#ffffff"
                            : "var(--ink)",
                      }}
                    >
                      <Columns2 className="size-3.5" aria-hidden="true" />
                      <span>{t("approval.viewCompare")}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      activeBatchSlot.artifact &&
                      openImageInNewTab(activeBatchSlot.artifact.imageUrl)
                    }
                    className="inline-flex cursor-pointer items-center gap-1 border-none bg-transparent p-0 text-[14px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    <span>{t("approval.openOriginal")}</span>
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </button>
                </div>

                {batchViewMode === "compare" ? (
                  <div className="grid grid-cols-2 gap-px bg-[var(--border)]">
                    <div className="flex flex-col bg-[var(--bg-canvas)]">
                      <img
                        src={batchCompareReference}
                        alt={t("approval.refAlt")}
                        className="h-[220px] w-full object-cover object-top"
                        draggable={false}
                      />
                      <div className="px-2 py-1 text-center text-[13px] text-[var(--ink-muted)]">
                        {t("approval.originalLabel")}
                      </div>
                    </div>
                    <div className="flex flex-col bg-[var(--bg-canvas)]">
                      <img
                        src={activeBatchSlot.artifact.imageUrl}
                        alt={t("batch.selectedInspector")}
                        className={`h-[220px] w-full ${activeBatchSlot.specRole === "zoom_in" ? "object-contain" : "object-cover object-top"}`}
                        draggable={false}
                      />
                      <div className="truncate px-2 py-1 text-center text-[13px] font-medium text-[var(--ink)]">
                        {locale === "en"
                          ? activeBatchSlot.titleEnOverride ||
                            t(activeBatchSlot.titleKey)
                          : activeBatchSlot.titleZhOverride ||
                            t(activeBatchSlot.titleKey)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 p-2.5">
                    <img
                      src={activeBatchSlot.artifact.imageUrl}
                      alt={t("batch.selectedInspector")}
                      className={`w-[112px] shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] ${activeBatchSlot.specRole === "zoom_in" ? "h-[112px] object-contain" : "h-[156px] object-cover object-top"}`}
                      draggable={false}
                    />
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="atelier-sm font-semibold text-[var(--ink)]">
                        {locale === "en"
                          ? activeBatchSlot.titleEnOverride ||
                            t(activeBatchSlot.titleKey)
                          : activeBatchSlot.titleZhOverride ||
                            t(activeBatchSlot.titleKey)}
                      </span>
                      <p className="m-0 text-[14px] leading-relaxed text-[var(--ink-muted)]">
                        {locale === "en"
                          ? activeBatchSlot.reasonEnOverride ||
                            t(activeBatchSlot.reasonKey)
                          : activeBatchSlot.reasonZhOverride ||
                            t(activeBatchSlot.reasonKey)}
                      </p>
                      {(() => {
                        const slotHeading = (
                          locale === "en"
                            ? activeBatchSlot.titleEnOverride ||
                              t(activeBatchSlot.titleKey)
                            : activeBatchSlot.titleZhOverride ||
                              t(activeBatchSlot.titleKey)
                        ).trim();
                        const optLabel = (
                          locale === "en"
                            ? activeBatchSlot.artifact.optionTitleEn ||
                              activeBatchSlot.artifact.optionTitle ||
                              ""
                            : activeBatchSlot.artifact.optionTitle || ""
                        ).trim();
                        if (
                          !optLabel ||
                          optLabel.toLowerCase() === slotHeading.toLowerCase()
                        ) {
                          return null;
                        }
                        return (
                          <span className="text-[14px] font-medium text-[var(--ink)]">
                            {optLabel}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {/* Optional Revision Note for Batch / Single-Plate Regen */}
            <input
              type="text"
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              disabled={isBatchBusy}
              placeholder={t("approval.notePlaceholder")}
              aria-label={t("approval.noteAria")}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 atelier-sm text-[var(--ink)] outline-none transition-colors duration-150 placeholder:text-[var(--ink-muted)] focus:border-[var(--ink)] disabled:opacity-60"
            />

            {detailBatch.error ? (
              <p className="m-0 atelier-sm font-medium text-[var(--accent)]">
                {detailBatch.error}
              </p>
            ) : null}

            {/* Batch Action Bar */}
            {detailBatch.phase === "pending_review" ? (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={!canFinalizeBatch}
                  onClick={onFinalizeBatch}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--pass)] px-5 py-2.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Check className="size-4" strokeWidth={2.6} aria-hidden="true" />
                  <span>
                    {passedCount < TOTAL_GATES
                      ? t("batch.confirmGatesBeforeFinalize")
                      : batchProgress.includedReady > 0
                      ? t("batch.btnFinalizeAll", {
                          count: batchProgress.includedReady,
                        })
                      : t("batch.btnFinalizeDisabled")}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isBatchBusy}
                  onClick={() => onStartBatchGeneration(revisionNote)}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] disabled:opacity-60"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>
                    {t("batch.btnRegenAll", { count: plannedBatchCount })}
                  </span>
                </button>
              </div>
            ) : detailBatch.phase === "finalized" ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isBatchBusy}
                  onClick={() => onStartBatchGeneration(revisionNote)}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] disabled:opacity-60"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>
                    {t("batch.btnRegenAll", { count: plannedBatchCount })}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onOpenReadySeal}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--pass)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-92"
                >
                  <Check
                    className="size-3.5"
                    strokeWidth={2.6}
                    aria-hidden="true"
                  />
                  <span>{t("approval.specSetOpenHandoff")}</span>
                </button>
              </div>
            ) : detailBatch.phase === "error" ? (
              <button
                type="button"
                onClick={() => onStartBatchGeneration(revisionNote)}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-5 py-2.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                <span>
                  {t("batch.btnRegenAll", { count: plannedBatchCount })}
                </span>
              </button>
            ) : null}

            {/* Collapsible Single-View / Missing-Back Studio */}
            <details
              open={isMissingBackFlow && (isGenerating || Boolean(artifact))}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <summary className="cursor-pointer select-none atelier-sm font-medium text-[var(--ink-muted)]">
                {t("batch.singleToolsToggle")}
              </summary>
              <div className="mt-3">{singleViewStudio}</div>
            </details>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* One-Click Batch Generation CTA when both front & back are present */}
            {canStartBatch && (passedCount === TOTAL_GATES || !isMissingBackFlow) ? (
              <button
                type="button"
                disabled={isGenerating || isBatchBusy}
                onClick={() => onStartBatchGeneration(revisionNote)}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--pass)] px-5 py-2.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-92 disabled:opacity-60"
              >
                <Layers className="size-4" aria-hidden="true" />
                <span>
                  {t("batch.btnStartBatch", { count: plannedBatchCount })}
                </span>
              </button>
            ) : null}
            {singleViewStudio}
          </div>
        )}

        {/* Live Design Spec Image Set Strip */}
        {lockedGallery.length > 0 ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--pass-soft)] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex -space-x-1.5">
                {lockedGallery.slice(0, 5).map((item) => (
                  <img
                    key={item.id}
                    src={item.imageUrl}
                    alt={item.focusLabel}
                    className="size-8 rounded-lg border-2 border-[var(--surface)] object-cover object-top"
                  />
                ))}
              </div>
              <span className="truncate atelier-sm font-semibold text-[var(--ink)]">
                {t("approval.specSetSummary", {
                  zoom: lockedZoomCount,
                  angle: lockedAngleCount,
                })}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenReadySeal}
              className="shrink-0 cursor-pointer rounded-full bg-[var(--pass)] px-3 py-1 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
            >
              {t("approval.btnSignoffExport")}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
