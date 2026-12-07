import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  Check,
  Columns2,
  ExternalLink,
  FileDown,
  GripHorizontal,
  ImageIcon,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { motion } from "motion/react";
import { useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  getVisualApprovalStatusLabel,
  isApprovalBusy,
  type ApprovalViewMode,
  type VisualApprovalMachineState,
} from "../../lib/machines";
import type {
  ApprovalGroup,
  ApprovalPresetId,
  GarmentPackage,
} from "../../lib/types";
import { DecisionTrace, Shimmer } from "../ai-elements";

export interface ApprovalPresetOption {
  id: ApprovalPresetId;
  group: ApprovalGroup;
  code: string;
  label: string;
}

export const APPROVAL_GROUP_OPTIONS: Array<{
  id: ApprovalGroup;
  label: string;
}> = [
  { id: "missing_view", label: "A 补全" },
  { id: "composite_edit", label: "B 改款" },
  { id: "part_macro", label: "C 特写" },
  { id: "final_handoff", label: "E 定稿" },
];

export const APPROVAL_PRESET_OPTIONS: ApprovalPresetOption[] = [
  // A: Missing view & de-occlusion (US-01..US-04)
  { id: "missing_back", group: "missing_view", code: "US-01", label: "补齐同款背面" },
  { id: "unoccluded_front", group: "missing_view", code: "US-02", label: "去遮挡标准正视" },
  { id: "front_straighten", group: "missing_view", code: "US-03", label: "斜拍转正面平视" },
  { id: "sketch_to_real", group: "missing_view", code: "US-04", label: "线稿渲染面料图" },
  // B: Cross-edit composite preview (US-05..US-08)
  { id: "fabric_silhouette", group: "composite_edit", code: "US-05", label: "换料与廓形总览" },
  { id: "sleeve_proportion", group: "composite_edit", code: "US-06", label: "袖长与袖口比例" },
  { id: "length_slit", group: "composite_edit", code: "US-07", label: "裙长与开衩重心" },
  { id: "neckline_strap_edit", group: "composite_edit", code: "US-08", label: "改领与肩带支撑" },
  // C: High-craft key-part macro approval (US-09..US-12)
  { id: "ruching_knot_macro", group: "part_macro", code: "US-09", label: "腰侧抽褶结饰" },
  { id: "corset_boning_macro", group: "part_macro", code: "US-10", label: "鱼骨与胸杯省道" },
  { id: "lace_sheer_macro", group: "part_macro", code: "US-11", label: "蕾丝边与透度" },
  { id: "back_closure_macro", group: "part_macro", code: "US-12", label: "后背绑带与拉链" },
  // E: Final sign-off & 2D/3D handoff (US-17..US-20)
  { id: "final_signoff", group: "final_handoff", code: "US-17", label: "定稿总图签核" },
  { id: "style3d_target", group: "final_handoff", code: "US-18", label: "3D纯白靶标图" },
  { id: "size_base_fit", group: "final_handoff", code: "US-19", label: "基码体型试穿" },
  { id: "external_review_sheet", group: "final_handoff", code: "US-20", label: "审稿单页签核卡" },
];

const SILHOUETTE_ZH: Record<string, string> = {
  bodycon: "贴身塑形",
  skimming: "微松顺身",
  draped: "垂坠流动",
  architectural: "雕塑廓形",
};

const FABRIC_ZH: Record<string, string> = {
  satin: "液态真丝缎",
  jersey: "弹力平纹针织",
  twill: "挺括斜纹梭织",
  lace_mesh: "蕾丝弹力网纱",
  heavy_knit: "厚实肌理针织",
};

const NECKLINE_ZH: Record<string, string> = {
  boat: "船领",
  sweetheart: "心形领",
  square: "柔方领",
  halter: "挂脖",
};

const CLOSURE_ZH: Record<string, string> = {
  invisible_zip: "后中隐形拉链",
  lace_up: "束身绑带",
  open_tie: "露背系带",
  pull_on: "高弹套穿",
};

interface ImageApprovalNodeProps {
  garment: GarmentPackage;
  approvalState: VisualApprovalMachineState;
  hintReason: "missing_input" | "ready_finalize" | null;
  dragHandleProps: { onPointerDown: (e: ReactPointerEvent) => void };
  onSelectGroup: (group: ApprovalGroup, firstPreset: ApprovalPresetId) => void;
  onSelectPreset: (preset: ApprovalPresetId) => void;
  onSetViewMode: (viewMode: ApprovalViewMode) => void;
  onGenerate: (presetId: ApprovalPresetId, revisionNote: string) => void;
  onApprove: () => void;
  onRejectAndRegenerate: (revisionNote: string) => void;
  onOpenReadySeal: () => void;
  onExportReviewSheet: () => void;
}

export function ImageApprovalNode({
  garment,
  approvalState,
  hintReason,
  dragHandleProps,
  onSelectGroup,
  onSelectPreset,
  onSetViewMode,
  onGenerate,
  onApprove,
  onRejectAndRegenerate,
  onOpenReadySeal,
  onExportReviewSheet,
}: ImageApprovalNodeProps) {
  const {
    phase,
    artifact,
    group: activeGroup,
    preset: activePreset,
    draftNote: initialNote,
    viewMode,
    error: errorLine,
  } = approvalState;
  const isGenerating = isApprovalBusy(approvalState);
  const [revisionNote, setRevisionNote] = useState(initialNote);

  const groupPresets = APPROVAL_PRESET_OPTIONS.filter(
    (p) => p.group === activeGroup,
  );
  const currentPresetMeta =
    APPROVAL_PRESET_OPTIONS.find((p) => p.id === activePreset) ??
    APPROVAL_PRESET_OPTIONS[0];

  const isApproved = phase === "approved";
  const isMissingBackFlow = (artifact?.presetId ?? activePreset) === "missing_back";

  const statusText = getVisualApprovalStatusLabel(approvalState);

  const statusColor =
    phase === "approved"
      ? "var(--pass)"
      : phase === "idle"
        ? "var(--ink-muted)"
        : "var(--accent)";

  const referenceImage =
    activePreset === "back_closure_macro" && garment.backImage
      ? garment.backImage
      : garment.frontImage;

  const traitPairs: Array<[string, string]> = [
    [
      "廓形",
      garment.silhouette
        ? SILHOUETTE_ZH[garment.silhouette] ?? garment.silhouette
        : "沿用原图",
    ],
    [
      "面料",
      garment.fabric ? FABRIC_ZH[garment.fabric] ?? garment.fabric : "沿用原图",
    ],
    [
      "领口",
      garment.neckline
        ? NECKLINE_ZH[garment.neckline] ?? garment.neckline
        : "沿用原图",
    ],
    [
      "后背",
      garment.closure
        ? CLOSURE_ZH[garment.closure] ?? garment.closure
        : "沿用原图",
    ],
  ];

  return (
    <div
      data-approval-phase={phase}
      className="flex flex-col overflow-hidden rounded-[20px]"
    >
      {/* Drag Handle Header */}
      <div
        {...dragHandleProps}
        className="flex cursor-grab items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5 active:cursor-grabbing"
        style={isApproved ? { backgroundColor: "var(--pass-soft)" } : undefined}
      >
        <div className="flex min-w-0 items-center gap-2">
          {isApproved ? (
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--pass)] text-white">
              <Check className="size-3.5" strokeWidth={2.8} aria-hidden="true" />
            </span>
          ) : (
            <ImageIcon
              className="size-4 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
          )}
          <h3 className="atelier-heading truncate">关键部件视觉签核</h3>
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
        {/* Conditional Hint Banner: Shown ONLY when inputs are missing OR all 6 specs are ready to finalize */}
        {hintReason ? (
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
              ? "缺背面图 · 点击下方手动补全"
              : "8/8 通过 · 可生成定稿签核图"}
          </div>
        ) : null}

        {/* ABCE 4-Group Selector */}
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
              {grp.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        {/* 4 User-Story Presets inside active ABCE group */}
        <div className="grid grid-cols-2 gap-1.5">
          {groupPresets.map((opt) => {
            const selected = activePreset === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isGenerating}
                onClick={() => onSelectPreset(opt.id)}
                className="flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left atelier-sm transition-colors duration-150 disabled:opacity-60"
                style={{
                  borderColor: selected ? "var(--ink)" : "var(--border)",
                  backgroundColor: selected
                    ? "var(--surface-subtle)"
                    : "var(--surface)",
                  color: "var(--ink)",
                  fontWeight: selected ? 600 : 400,
                }}
              >
                <span className="truncate">{opt.label}</span>
                <span className="shrink-0 tabular-nums text-[var(--ink-muted)]">
                  {opt.code}
                </span>
              </button>
            );
          })}
        </div>

        {/* Visual Approval Stage */}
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
                  签核成图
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
                  <span>原图对比</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const url = artifact.imageUrl;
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
                }}
                className="inline-flex cursor-pointer items-center gap-1 border-none bg-transparent p-0 atelier-sm font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--ink)]"
              >
                <span>原图查看</span>
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {isGenerating ? (
            <div className="flex h-[380px] flex-col items-center justify-center gap-3 px-6 text-center">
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
                <Shimmer>正在生成签核图...</Shimmer>
              </div>
              <p className="m-0 atelier-sm text-[var(--ink-muted)]">
                {currentPresetMeta.code} · {currentPresetMeta.label}
              </p>
            </div>
          ) : artifact ? (
            viewMode === "compare" ? (
              <div className="grid grid-cols-2 gap-px bg-[var(--border)]">
                <div className="flex flex-col bg-[var(--bg-canvas)]">
                  <img
                    src={referenceImage}
                    alt="参考原图"
                    className="h-[340px] w-full object-cover object-top"
                    draggable={false}
                  />
                  <div className="px-2.5 py-1.5 text-center atelier-sm text-[var(--ink-muted)]">
                    原图
                  </div>
                </div>
                <div className="flex flex-col bg-[var(--bg-canvas)]">
                  <img
                    src={artifact.imageUrl}
                    alt={artifact.focusLabel}
                    className="h-[340px] w-full object-cover object-top"
                    draggable={false}
                  />
                  <div className="px-2.5 py-1.5 text-center atelier-sm font-medium text-[var(--ink)]">
                    {artifact.storyCode} · {artifact.focusLabel}
                  </div>
                </div>
              </div>
            ) : (
              <img
                src={artifact.imageUrl}
                alt={artifact.focusLabel}
                className="block h-[400px] w-full bg-[var(--bg-canvas)] object-contain"
                draggable={false}
              />
            )
          ) : (
            <div className="flex flex-col">
              <div className="relative h-[260px] w-full overflow-hidden bg-[var(--bg-canvas)]">
                {referenceImage ? (
                  <img
                    src={referenceImage}
                    alt={garment.title}
                    className="h-full w-full object-cover object-top"
                    draggable={false}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center atelier-sm text-[var(--ink-muted)]">
                    暂无参考图
                  </div>
                )}
                <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-[var(--surface)]/90 px-3 py-1 atelier-sm font-semibold text-[var(--ink)] backdrop-blur-xs">
                  {currentPresetMeta.code} · {currentPresetMeta.label}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 atelier-sm">
                {traitPairs.map(([k, v]) => (
                  <div key={k} className="flex flex-col min-w-0">
                    <span className="text-[var(--ink-muted)]">{k}</span>
                    <span className="truncate font-medium text-[var(--ink)]">
                      {v}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Revision Note Input */}
        <input
          type="text"
          value={revisionNote}
          onChange={(e) => setRevisionNote(e.target.value)}
          disabled={isGenerating}
          placeholder="可选修改意见，如：领口收窄"
          aria-label="关键部件生成或重绘意见"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 atelier-sm text-[var(--ink)] outline-none transition-colors duration-150 placeholder:text-[var(--ink-muted)] focus:border-[var(--ink)] disabled:opacity-60"
        />

        {errorLine ? (
          <p className="m-0 atelier-sm font-medium text-[var(--accent)]">
            {errorLine}
          </p>
        ) : null}

        {/* Manual Trigger & Human Approval Action Controls */}
        {!artifact ? (
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => onGenerate(activePreset, revisionNote)}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-5 py-2.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
          >
            <Sparkles className="size-4" aria-hidden="true" />
            <span>
              {isGenerating
                ? "生成中..."
                : `手动生成 · ${currentPresetMeta.label}`}
            </span>
          </button>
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
                <span>重绘</span>
              </button>
              <button
                type="button"
                onClick={onOpenReadySeal}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[var(--pass)] px-4 py-2 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-92"
              >
                <Check className="size-3.5" strokeWidth={2.6} aria-hidden="true" />
                <span>签收导出</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onExportReviewSheet}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
            >
              <FileDown className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>导出审稿单页</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_1.35fr] gap-2">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => onRejectAndRegenerate(revisionNote)}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)] disabled:opacity-60"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>退回重绘</span>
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
                    ? "批准替换背图"
                    : "批准补背图"
                  : "批准进入起版"}
              </span>
            </button>
          </div>
        )}

        {/* Provenance & OAuth Receipt Trace */}
        {artifact ? (
          <DecisionTrace
            title="Pi Codex OAuth 签核凭证"
            meta={`${artifact.storyCode} · ${artifact.model} · ${(artifact.latencyMs / 1000).toFixed(1)} s`}
            defaultOpen={false}
          >
            <div className="flex flex-col gap-1.5 atelier-sm tabular-nums text-[var(--ink-muted)]">
              <div className="flex items-center justify-between gap-2">
                <span>授权来源</span>
                <span className="font-medium text-[var(--ink)]">
                  {artifact.authSource}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>分辨率</span>
                <span className="font-medium text-[var(--ink)]">
                  {artifact.size}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>SHA-256</span>
                <span className="font-medium text-[var(--ink)]">
                  {artifact.sha256.slice(0, 14)}
                </span>
              </div>
            </div>
          </DecisionTrace>
        ) : null}
      </div>
    </div>
  );
}
