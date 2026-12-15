import { Check, Globe, Maximize2, Menu, PanelBottom, Plus, RotateCcw, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
} from "react";
import { BuilderTrayDock } from "./components/canvas/BuilderTrayDock";
import {
  InfiniteCanvas,
  type CameraState,
} from "./components/canvas/InfiniteCanvas";
import { LunaReviewPanel } from "./components/canvas/LunaReviewPanel";
import {
  ColorSamplingNode,
  HemOcclusionNode,
  SurfaceSplicingNode,
} from "./components/elements/Clo3dAppendedBucketNodes";
import {
  ClosureStudioNode,
  DxfPatternNode,
  LandmarkPinsNode,
  ReadySealNode,
} from "./components/elements/ConstructionGateNodes";
import {
  CorsetShapingNode,
  RuchingPleatsNode,
  SleeveArmholeNode,
  StrapShoulderNode,
} from "./components/elements/ConvergedPresetNodes";
import { ImageApprovalNode } from "./components/elements/ImageApprovalNode";
import { SourcePinboardNode } from "./components/elements/SourcePinboardNode";
import {
  FabricDrapeNode,
  SilhouetteStageNode,
  ViewPairNode,
} from "./components/elements/VisualGateNodes";
import {
  buildDetailBatchPlan,
  computeGarmentDetailSignature,
  countDistinctDetailPlates,
  hasFinalizedDetailSet,
} from "./lib/detailBatchPlan";
import {
  parseDxfText,
  renderDxfToPngDataUrl,
  sampleDominantGarmentColor,
} from "./lib/dxf";
import { useI18n, type MessageKey } from "./lib/i18n";
import { enMessages } from "./lib/i18n/locales/en";
import { zhCNMessages } from "./lib/i18n/locales/zh-CN";
import {
  FRONTEND_STATE_MACHINES,
  TOTAL_GATES,
  buildPresetBlindSpotSlots,
  computeVisualApprovalHint,
  countPassedGates,
  createInitialDetailBatchState,
  createInitialEvaluationState,
  createInitialHandoffPackState,
  createInitialVisualApprovalState,
  createInitialWorkspaceChromeState,
  detailBatchTransition,
  evaluationTransition,
  getDetailBatchProgress,
  handoffPackTransition,
  isApprovalBusy,
  isDetailBatchBusy,
  resolveEvaluationTarget,
  visualApprovalTransition,
  workspaceChromeTransition,
} from "./lib/machines";
import { SAMPLE_PRESETS, type SamplePreset } from "./lib/samples";
import { getTelemetryHeaders, trackWorkspace } from "./lib/telemetry";
import type {
  ApprovalArtifact,
  ApprovalGroup,
  ApprovalPresetId,
  CanvasNode,
  ElementKind,
  EvaluationResponse,
  FixedPresetKind,
  GarmentPackage,
  GateKey,
  HandoffPackReceipt,
  OptionHintMap,
  ProviderId,
  SpecBlindSpot,
} from "./lib/types";

interface PresetCatalogEntry {
  kind: FixedPresetKind;
  labelKey: MessageKey;
  gate: GateKey;
  jevSharePct: number;
  jevConf: number;
  x: number;
  y: number;
  width: number;
}

// 13 empirically converged Fixed Bucket Cards (10 multi-category + 3 appended from 36 CLO3D garments JEV+Luna 99.5% agreement)
const FIXED_PRESET_CATALOG: PresetCatalogEntry[] = [
  { kind: "color_sampling", labelKey: "card.color_sampling", gate: "color", jevSharePct: 21.8, jevConf: 0.96, x: -960, y: -180, width: 420 },
  { kind: "landmark_pins", labelKey: "card.landmark_pins", gate: "trim", jevSharePct: 20.2, jevConf: 0.92, x: 1060, y: -180, width: 440 },
  { kind: "fabric_drape", labelKey: "card.fabric_drape", gate: "fabric", jevSharePct: 16.3, jevConf: 0.85, x: -490, y: -180, width: 430 },
  { kind: "surface_splicing", labelKey: "card.surface_splicing", gate: "fabric", jevSharePct: 16.3, jevConf: 0.85, x: -1440, y: -180, width: 420 },
  { kind: "hem_occlusion", labelKey: "card.hem_occlusion", gate: "silhouette", jevSharePct: 13.9, jevConf: 0.94, x: 1060, y: 820, width: 430 },
  { kind: "dxf_frame", labelKey: "card.dxf_frame", gate: "pattern", jevSharePct: 12.3, jevConf: 0.90, x: 1060, y: 220, width: 450 },
  { kind: "sleeve_armhole", labelKey: "card.sleeve_armhole", gate: "sleeve", jevSharePct: 10.7, jevConf: 0.93, x: -490, y: 580, width: 430 },
  { kind: "strap_shoulder", labelKey: "card.strap_shoulder", gate: "trim", jevSharePct: 11.6, jevConf: 0.91, x: -1440, y: 300, width: 420 },
  { kind: "view_pair", labelKey: "card.view_pair", gate: "views", jevSharePct: 10.4, jevConf: 0.83, x: 520, y: -180, width: 490 },
  { kind: "silhouette_stage", labelKey: "card.silhouette_stage", gate: "silhouette", jevSharePct: 9.1, jevConf: 0.88, x: 520, y: 480, width: 450 },
  { kind: "ruching_pleats", labelKey: "card.ruching_pleats", gate: "trim", jevSharePct: 6.7, jevConf: 0.73, x: 1560, y: 660, width: 420 },
  { kind: "corset_shaping", labelKey: "card.corset_shaping", gate: "silhouette", jevSharePct: 4.9, jevConf: 1.0, x: -1440, y: 680, width: 420 },
  { kind: "closure_studio", labelKey: "card.closure_studio", gate: "closure", jevSharePct: 2.4, jevConf: 0.91, x: -960, y: 560, width: 420 },
];

const PRESET_ORDER: FixedPresetKind[] = [
  "view_pair",
  "color_sampling",
  "fabric_drape",
  "surface_splicing",
  "silhouette_stage",
  "hem_occlusion",
  "sleeve_armhole",
  "strap_shoulder",
  "landmark_pins",
  "corset_shaping",
  "ruching_pleats",
  "closure_studio",
  "dxf_frame",
];

const ELEMENT_LAYOUT: Record<
  Exclude<ElementKind, "source_board">,
  { x: number; y: number; width: number; gate?: GateKey; labelKey: MessageKey }
> = {
  ...Object.fromEntries(
    FIXED_PRESET_CATALOG.map((p) => [
      p.kind,
      { x: p.x, y: p.y, width: p.width, gate: p.gate, labelKey: p.labelKey },
    ]),
  ),
  image_approval: {
    x: 1560,
    y: 0,
    width: 600,
    labelKey: "card.image_approval",
  },
  ready_seal: {
    x: 2210,
    y: 0,
    width: 530,
    labelKey: "card.ready_seal",
  },
} as Record<
  Exclude<ElementKind, "source_board">,
  { x: number; y: number; width: number; gate?: GateKey; labelKey: MessageKey }
>;

type StatusNotice =
  | { key: MessageKey; params?: Record<string, string | number> }
  | { kind: "eval_next"; label: string; targetKind: Exclude<ElementKind, "source_board"> }
  | { raw: string }
  | null;

function isDefaultCustomTitle(title: string): boolean {
  return (
    title.startsWith("新建自定义项目") || title.startsWith("Custom Project")
  );
}

const GATE_TO_ELEMENT: Record<GateKey, FixedPresetKind> = {
  views: "view_pair",
  color: "color_sampling",
  fabric: "fabric_drape",
  trim: "landmark_pins",
  sleeve: "sleeve_armhole",
  silhouette: "silhouette_stage",
  closure: "closure_studio",
  pattern: "dxf_frame",
};

function initialNodes(): CanvasNode[] {
  return [
    {
      id: "source_board",
      kind: "source_board",
      x: 0,
      y: 0,
      width: 472,
      spawnedAt: Date.now(),
    },
  ];
}

function nodeHeightEstimate(kind: ElementKind): number {
  if (kind === "source_board") return 910;
  if (kind === "image_approval") return 690;
  if (kind === "ready_seal") return 640;
  if (kind === "view_pair") return 500;
  if (kind === "dxf_frame") return 480;
  if (kind === "fabric_drape") return 530;
  if (kind === "silhouette_stage") return 500;
  return 430;
}

async function blobUrlToDataUrl(url: string): Promise<string | null> {
  if (url.startsWith("data:image/")) return url;
  if (!url.startsWith("blob:")) return null;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    if (blob.size > 900_000 && typeof document !== "undefined") {
      try {
        const bitmap = await createImageBitmap(blob);
        const maxDim = 1536;
        const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          return canvas.toDataURL("image/jpeg", 0.88);
        }
        bitmap.close();
      } catch {
        // Fallback to raw FileReader below
      }
    }
    return await new Promise<string>((resolveUrl, rejectUrl) => {
      const reader = new FileReader();
      reader.onload = () => resolveUrl(String(reader.result || ""));
      reader.onerror = () => rejectUrl(new Error("Read blob failed"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function centerCameraForNodes(nodes: CanvasNode[]): CameraState {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
  const vh = typeof window !== "undefined" ? window.innerHeight : 900;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + nodeHeightEstimate(n.kind));
  }
  const topReserve = 78;
  const bottomReserve = vw < 768 ? 240 : 138;
  const sideReserve = 96;
  const availW = Math.max(320, vw - sideReserve * 2);
  const availH = Math.max(280, vh - topReserve - bottomReserve);
  const scale = Math.min(
    0.94,
    Math.max(0.42, Math.min(availW / (maxX - minX), availH / (maxY - minY))),
  );
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const targetCenterY = topReserve + availH / 2;
  return {
    scale,
    x: Math.round(vw / 2 - cx * scale),
    y: Math.round(targetCenterY - cy * scale),
  };
}

function resolveInitialSamplePreset(): SamplePreset {
  if (typeof window !== "undefined") {
    const requested = new URLSearchParams(window.location.search).get("preset");
    if (requested) {
      const matched = SAMPLE_PRESETS.find((preset) => preset.id === requested);
      if (matched) return matched;
    }
  }
  return SAMPLE_PRESETS[0];
}

export function App() {
  const {
    locale,
    toggleLocale,
    t,
    displayGarmentTitle,
    displayPresetShortLabel,
    displayColorName,
    displayPinLabel,
  } = useI18n();
  const initialSample = useMemo(resolveInitialSamplePreset, []);
  const [customProjects, setCustomProjects] = useState<SamplePreset[]>([]);
  const [presetId, setPresetId] = useState<string>(initialSample.id);
  const provider: ProviderId = "luna-decisions";
  const [garment, setGarment] = useState<GarmentPackage>(() => ({
    ...initialSample.garment,
  }));
  const [nodes, setNodes] = useState<CanvasNode[]>(initialNodes);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>("source_board");
  const [camera, setCamera] = useState<CameraState>(() =>
    centerCameraForNodes(initialNodes()),
  );
  const [statusNotice, setStatusNotice] = useState<StatusNotice>(null);
  const [activePreset, setActivePreset] = useState<FixedPresetKind>("view_pair");
  const [showHints, setShowHints] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem("atelier_luna_hints") !== "0";
    } catch {
      return true;
    }
  });
  const [optionHints, setOptionHints] = useState<OptionHintMap>({});
  const [isEvaluatingHints, setIsEvaluatingHints] = useState<boolean>(false);
  const optionHintsCacheRef = useRef<Map<string, OptionHintMap>>(new Map());

  const toggleShowHints = useCallback(() => {
    setShowHints((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("atelier_luna_hints", next ? "1" : "0");
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  }, []);

  const presetLabels = useMemo(
    () =>
      Object.fromEntries(
        FIXED_PRESET_CATALOG.map((p) => [p.kind, t(p.labelKey)]),
      ) as Record<FixedPresetKind, string>,
    [t],
  );

  const statusLine = useMemo(() => {
    if (!statusNotice) return null;
    if ("raw" in statusNotice) return statusNotice.raw;
    if ("kind" in statusNotice) {
      return t("status.nextStep", {
        next: t(ELEMENT_LAYOUT[statusNotice.targetKind].labelKey),
      });
    }
    return t(statusNotice.key, statusNotice.params);
  }, [statusNotice, t]);

  // Explicit Finite State Machines (1-to-1 with tla/*.tla specifications)
  const [evalMachine, dispatchEval] = useReducer(
    evaluationTransition,
    undefined,
    createInitialEvaluationState,
  );
  const [approvalMachine, dispatchApproval] = useReducer(
    visualApprovalTransition,
    Boolean(initialSample.garment.backImage),
    createInitialVisualApprovalState,
  );
  const [detailBatch, dispatchDetailBatch] = useReducer(
    detailBatchTransition,
    undefined,
    createInitialDetailBatchState,
  );
  const [handoffMachine, dispatchHandoff] = useReducer(
    handoffPackTransition,
    undefined,
    createInitialHandoffPackState,
  );
  const [chromeMachine, dispatchChrome] = useReducer(
    workspaceChromeTransition,
    undefined,
    createInitialWorkspaceChromeState,
  );

  // Synchronous sequence mirrors so in-flight async closures check fencing immediately
  const evalSeqRef = useRef(0);
  const approvalSeqRef = useRef(0);
  const detailBatchSeqRef = useRef(0);
  const handoffSeqRef = useRef(0);
  const approvalMachineRef = useRef(approvalMachine);
  approvalMachineRef.current = approvalMachine;
  const detailBatchRef = useRef(detailBatch);
  detailBatchRef.current = detailBatch;
  const handoffMachineRef = useRef(handoffMachine);
  handoffMachineRef.current = handoffMachine;
  const garmentRef = useRef(garment);
  garmentRef.current = garment;
  const initialPresetSignatureRef = useRef(
    computeGarmentDetailSignature(initialSample.garment),
  );
  const workspaceStarted = useRef(false);
  const previousChrome = useRef(chromeMachine);
  const gateMilestones = useRef(new Map<string, number>());

  const evaluation = evalMachine.evaluation;
  const gates = evalMachine.gates;
  const isEvaluating = evalMachine.phase === "evaluating";
  const passedCount = evalMachine.passedCount;
  const errorLine = evalMachine.error ?? handoffMachine.error;
  const catalogOpen = chromeMachine.activeOverlay === "catalog";
  const reviewPanelOpen = chromeMachine.activeOverlay === "review_panel";
  const isDraggingFile = chromeMachine.fileDropPhase === "dragging";
  const handoffPack = handoffMachine.receipt;
  const isPackingHandoff = handoffMachine.phase === "packing";

  const resetEvaluationMachine = useCallback(() => {
    evalSeqRef.current += 1;
    dispatchEval({ type: "RESET" });
  }, []);

  const invalidateHandoffMachine = useCallback(() => {
    handoffSeqRef.current += 1;
    dispatchHandoff({ type: "INVALIDATE" });
  }, []);

  const previousLocaleRef = useRef(locale);
  useEffect(() => {
    if (previousLocaleRef.current === locale) return;
    previousLocaleRef.current = locale;
    invalidateHandoffMachine();
  }, [invalidateHandoffMachine, locale]);

  const resetApprovalMachine = useCallback((hasBackImage: boolean) => {
    approvalSeqRef.current += 1;
    dispatchApproval({ type: "RESET", hasBackImage });
  }, []);

  const resetDetailBatchMachine = useCallback(() => {
    detailBatchSeqRef.current += 1;
    dispatchDetailBatch({ type: "RESET" });
  }, []);

  const markDetailBatchStale = useCallback(() => {
    if (detailBatchRef.current.phase === "idle") return;
    if (detailBatchRef.current.phase === "generating") {
      detailBatchSeqRef.current += 1;
    }
    dispatchDetailBatch({ type: "MARK_STALE" });
  }, []);

  useEffect(() => {
    const win = window as Window & { __agAppSessionStarted?: boolean };
    if (workspaceStarted.current || win.__agAppSessionStarted) {
      workspaceStarted.current = true;
      return;
    }
    workspaceStarted.current = true;
    win.__agAppSessionStarted = true;
    trackWorkspace("app_session_start", presetId);
  }, [presetId]);

  useEffect(() => {
    const before = previousChrome.current;
    previousChrome.current = chromeMachine;
    const panels = [
      ["catalog", before.activeOverlay === "catalog", chromeMachine.activeOverlay === "catalog"],
      ["review", before.activeOverlay === "review_panel", chromeMachine.activeOverlay === "review_panel"],
      ["tray", before.desktopTrayPhase !== "closed", chromeMachine.desktopTrayPhase !== "closed"],
      ["tray_collapse", before.desktopTrayPhase === "collapsed", chromeMachine.desktopTrayPhase === "collapsed"],
      ["ai_strip", before.aiStripPhase === "open", chromeMachine.aiStripPhase === "open"],
    ] as const;
    for (const [panel, wasOpen, open] of panels) {
      if (open !== wasOpen) trackWorkspace("ui_panel_toggle", presetId, { panel, open });
    }
  }, [chromeMachine, presetId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    (window as unknown as Record<string, unknown>).__ATELIER_MACHINES__ = {
      registry: FRONTEND_STATE_MACHINES,
      snapshot: () => ({
        evaluation: evalMachine,
        visualApproval: approvalMachine,
        detailBatch,
        handoffPack: handoffMachine,
        workspaceChrome: chromeMachine,
      }),
    };
  }, [evalMachine, approvalMachine, detailBatch, handoffMachine, chromeMachine]);

  const allPresets = useMemo(
    () => [...customProjects, ...SAMPLE_PRESETS],
    [customProjects],
  );
  const currentPreset = useMemo(
    () => allPresets.find((p) => p.id === presetId) ?? SAMPLE_PRESETS[0],
    [allPresets, presetId],
  );

  const spawnOrFocusElement = useCallback(
    (
      kind: Exclude<ElementKind, "source_board">,
      spawnedBy: ProviderId,
      autoFrame = true,
      projectId = presetId,
      trackOpen = true,
    ) => {
      const spec = ELEMENT_LAYOUT[kind];
      if (trackOpen) {
        trackWorkspace("card_opened", projectId, undefined, { cardKind: kind, gateKey: spec.gate });
      }
      setNodes((prev) => {
        const exists = prev.find((n) => n.kind === kind);
        const nextList = exists
          ? prev
          : [
              ...prev,
              {
                id: kind,
                kind,
                x: spec.x,
                y: spec.y,
                width: spec.width,
                gate: spec.gate,
                spawnedBy,
                spawnedAt: Date.now(),
              },
            ];
        if (autoFrame) {
          setCamera(centerCameraForNodes(nextList));
        }
        return nextList;
      });
      setFocusedNodeId(kind);
      if (kind !== "ready_seal" && kind !== "image_approval") {
        setActivePreset(kind);
      }
    },
    [presetId],
  );

  const requestApprovalPlate = useCallback(
    async ({
      targetGarment,
      presetId: targetPreset,
      revisionNote,
      candidateCount,
      frontImageDataUrl,
      backImageDataUrl,
      slotTitle,
      slotTitleEn,
    }: {
      targetGarment: GarmentPackage;
      presetId: ApprovalPresetId;
      revisionNote: string;
      candidateCount: 1 | 2;
      frontImageDataUrl: string | null;
      backImageDataUrl: string | null;
      slotTitle?: string;
      slotTitleEn?: string;
    }): Promise<ApprovalArtifact[]> => {
      const response = await fetch("/api/generate-approval-image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept-Language": locale,
          ...getTelemetryHeaders(),
        },
        body: JSON.stringify({
          locale,
          candidateCount,
          garment: {
            ...targetGarment,
            title: displayGarmentTitle(targetGarment),
            dxfPreview: undefined,
            approvalArtifact: undefined,
            approvalGallery: undefined,
            specBlindSpots: undefined,
          },
          presetId: targetPreset,
          revisionNote,
          frontImageDataUrl: frontImageDataUrl || undefined,
          backImageDataUrl: backImageDataUrl || undefined,
          slotTitle,
          slotTitleEn,
        }),
      });

      const rawText = await response.text();
      let data:
        | (ApprovalArtifact & {
            candidates?: ApprovalArtifact[];
            error?: string;
          })
        | null = null;
      try {
        data = rawText
          ? (JSON.parse(rawText) as ApprovalArtifact & {
              candidates?: ApprovalArtifact[];
              error?: string;
            })
          : null;
      } catch {
        data = null;
      }
      if (!response.ok || !data) {
        throw new Error(
          data?.error ||
            (rawText ? rawText.slice(0, 220) : `HTTP ${response.status}`),
        );
      }
      return Array.isArray(data.candidates) && data.candidates.length > 0
        ? data.candidates
        : [data];
    },
    [displayGarmentTitle, locale],
  );

  const runBatchDetailGeneration = useCallback(
    async (
      targetGarment: GarmentPackage,
      options: { autoTriggered: boolean; revisionNote?: string },
    ) => {
      const plan = buildDetailBatchPlan(targetGarment);
      if (plan.length === 0) return;

      const detailSignature = computeGarmentDetailSignature(targetGarment);
      const seq = ++detailBatchSeqRef.current;
      dispatchDetailBatch({
        type: "START_BATCH",
        detailSignature,
        plan,
        autoTriggered: options.autoTriggered,
      });
      spawnOrFocusElement("image_approval", provider, true, targetGarment.id, false);
      setStatusNotice({
        key: options.autoTriggered
          ? "status.batchAutoStarted"
          : "status.batchManualStarted",
        params: { total: plan.length },
      });

      const [frontImageDataUrl, backImageDataUrl] = await Promise.all([
        targetGarment.frontImage
          ? blobUrlToDataUrl(targetGarment.frontImage)
          : Promise.resolve(null),
        targetGarment.backImage
          ? blobUrlToDataUrl(targetGarment.backImage)
          : Promise.resolve(null),
      ]);
      if (seq !== detailBatchSeqRef.current) return;

      const userNote = (options.revisionNote || "").trim();
      let nextIndex = 0;
      let doneCount = 0;
      let readyCount = 0;
      const concurrency = Math.min(3, plan.length);

      const worker = async () => {
        while (nextIndex < plan.length) {
          if (seq !== detailBatchSeqRef.current) return;
          const slot = plan[nextIndex++];
          const combinedNote = userNote
            ? `${slot.detailHintEn} Additional designer note: ${userNote}`
            : slot.detailHintEn;
          trackWorkspace("approval_image_requested", targetGarment.id, {
            approvalPreset: slot.presetId,
          });
          try {
            const generatedCandidates = await requestApprovalPlate({
              targetGarment,
              presetId: slot.presetId,
              revisionNote: combinedNote,
              candidateCount: 1,
              frontImageDataUrl,
              backImageDataUrl,
              slotTitle: zhCNMessages[slot.titleKey],
              slotTitleEn: enMessages[slot.titleKey],
            });
            if (seq !== detailBatchSeqRef.current) return;
            readyCount += 1;
            doneCount += 1;
            dispatchDetailBatch({
              type: "PLATE_SUCCEED",
              seq,
              slotId: slot.id,
              artifact: generatedCandidates[0],
              candidates: generatedCandidates,
            });
            if (doneCount < plan.length) {
              setStatusNotice({
                key: "status.batchProgress",
                params: { done: doneCount, total: plan.length },
              });
            }
          } catch (err) {
            if (seq !== detailBatchSeqRef.current) return;
            doneCount += 1;
            dispatchDetailBatch({
              type: "PLATE_FAIL",
              seq,
              slotId: slot.id,
              error:
                err instanceof Error
                  ? err.message
                  : t("error.approvalGenFailed"),
            });
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      if (seq !== detailBatchSeqRef.current) return;

      if (readyCount > 0) {
        setStatusNotice({
          key: "status.batchReadyReview",
          params: { ready: readyCount, total: plan.length },
        });
      } else {
        setStatusNotice({ key: "status.batchFailed" });
      }
    },
    [provider, requestApprovalPlate, spawnOrFocusElement, t],
  );

  const runEvaluation = useCallback(
    async (
      targetGarment: GarmentPackage,
      targetProvider: ProviderId,
      message?: string,
      triggerLabel?: string,
      forceRefreshHints = false,
    ) => {
      const seq = ++evalSeqRef.current;
      dispatchEval({ type: "START" });
      trackWorkspace("eval_started", targetGarment.id);

      const visionKey = `${targetGarment.id}|${targetGarment.frontImage || ""}|${targetGarment.backImage || ""}`;
      const cachedHints = !forceRefreshHints
        ? optionHintsCacheRef.current.get(visionKey)
        : undefined;
      const shouldRequestHints =
        Boolean(targetGarment.frontImage || targetGarment.backImage) &&
        !cachedHints;
      if (shouldRequestHints) {
        setIsEvaluatingHints(true);
      } else if (cachedHints) {
        setOptionHints(cachedHints);
      }

      try {
        const [frontImageDataUrl, backImageDataUrl] = await Promise.all([
          targetGarment.frontImage
            ? blobUrlToDataUrl(targetGarment.frontImage)
            : Promise.resolve(null),
          targetGarment.backImage
            ? blobUrlToDataUrl(targetGarment.backImage)
            : Promise.resolve(null),
        ]);
        const dxfImageDataUrl = targetGarment.dxfPreview
          ? renderDxfToPngDataUrl(targetGarment.dxfPreview)
          : null;

        const payloadGarment = {
          ...targetGarment,
          dxfPreview: undefined,
          approvalArtifact: undefined,
          approvalGallery: undefined,
          specBlindSpots: undefined,
        };

        const response = await fetch("/api/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getTelemetryHeaders() },
          body: JSON.stringify({
            provider: targetProvider,
            garment: payloadGarment,
            frontImageDataUrl: frontImageDataUrl || undefined,
            backImageDataUrl: backImageDataUrl || undefined,
            dxfImageDataUrl: dxfImageDataUrl || undefined,
            message: message || "",
            includeOptionHints: shouldRequestHints,
          }),
        });

        const data = (await response.json()) as EvaluationResponse & {
          error?: string;
        };
        if (!response.ok) {
          throw new Error(data.error || `HTTP ${response.status}`);
        }
        if (seq !== evalSeqRef.current) return;

        if (shouldRequestHints) {
          const freshHints = data.optionHints ?? {};
          if (Object.keys(freshHints).length > 0) {
            optionHintsCacheRef.current.set(visionKey, freshHints);
          }
          setOptionHints(freshHints);
          setIsEvaluatingHints(false);
        } else if (cachedHints) {
          setOptionHints(cachedHints);
        }

        const effectiveGarment: GarmentPackage =
          data.intentPatch && Object.keys(data.intentPatch).length > 0
            ? { ...targetGarment, ...data.intentPatch }
            : targetGarment;

        if (data.intentPatch && Object.keys(data.intentPatch).length > 0) {
          setGarment((prev) => ({ ...prev, ...data.intentPatch }));
        }

        const hadMessage = Boolean(message);
        dispatchEval({ type: "SUCCEED", seq, response: data, hadMessage });
        const passed = countPassedGates(data.gates);
        const prior = gateMilestones.current.get(targetGarment.id) ?? 0;
        if (passed > prior) {
          if (passed === TOTAL_GATES || (passed >= 4 && prior < 4)) {
            trackWorkspace("gate_milestone_reached", targetGarment.id, { gatesPassed: passed });
          }
          gateMilestones.current.set(targetGarment.id, passed);
        }

        const { routingOutcome, targetElement: targetKind } =
          resolveEvaluationTarget(data, hadMessage);

        // Final step (8/8 passed): automatically run batch detail image generation
        // so all selected garment details are rendered and finalized into the image-set.
        if (routingOutcome === "ready_seal") {
          const currentBatch = detailBatchRef.current;
          const sig = computeGarmentDetailSignature(effectiveGarment);
          const alreadyFinalized =
            hasFinalizedDetailSet(effectiveGarment) && !currentBatch.staleAfterEdit;

          if (!alreadyFinalized && currentBatch.phase === "idle") {
            const blindSpots = effectiveGarment.specBlindSpots ?? [];
            if (
              blindSpots.length > 0 &&
              sig === initialPresetSignatureRef.current
            ) {
              const presetSlots = buildPresetBlindSpotSlots(
                blindSpots,
                effectiveGarment.approvalGallery ?? [],
              );
              if (presetSlots.length > 0) {
                detailBatchSeqRef.current += 1;
                dispatchDetailBatch({
                  type: "LOAD_PRESET_BATCH",
                  detailSignature: sig,
                  slots: presetSlots,
                });
                setStatusNotice({
                  key: "status.batchReadyReview",
                  params: {
                    ready: presetSlots.length,
                    total: presetSlots.length,
                  },
                });
                spawnOrFocusElement("image_approval", targetProvider, true, effectiveGarment.id);
                return;
              }
            }
            if (effectiveGarment.frontImage && effectiveGarment.backImage) {
              void runBatchDetailGeneration(effectiveGarment, {
                autoTriggered: true,
              });
              return;
            }
          } else if (
            currentBatch.phase === "generating" ||
            currentBatch.phase === "pending_review"
          ) {
            spawnOrFocusElement("image_approval", targetProvider, true, effectiveGarment.id);
            return;
          }
        }

        if (routingOutcome === "split_disambiguation") {
          setStatusNotice({
            key: "status.lowConfidence",
          });
        } else if (triggerLabel) {
          setStatusNotice({
            key: "status.withTrigger",
            params: { trigger: triggerLabel },
          });
        } else {
          setStatusNotice({
            kind: "eval_next",
            label: data.label,
            targetKind,
          });
        }
        spawnOrFocusElement(targetKind, targetProvider, true, targetGarment.id);
      } catch (err) {
        if (seq !== evalSeqRef.current) return;
        setIsEvaluatingHints(false);
        dispatchEval({
          type: "FAIL",
          seq,
          error: err instanceof Error ? err.message : t("error.evalFailed"),
        });
      }
    },
    [runBatchDetailGeneration, spawnOrFocusElement, t],
  );

  useEffect(() => {
    if (!garment.frontImage && !garment.dxfPreview) {
      return;
    }
    void runEvaluation(garment, provider);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetId, provider]);

  const handleSelectPreset = useCallback(
    (nextId: string, reset = false) => {
      const found = allPresets.find((p) => p.id === nextId);
      if (!found) return;
      trackWorkspace(reset ? "project_reset_canvas" : "project_preset_select", found.id);
      setPresetId(found.id);
      const fresh = { ...found.garment };
      const freshVisionKey = `${fresh.id}|${fresh.frontImage || ""}|${fresh.backImage || ""}`;
      if (reset) {
        optionHintsCacheRef.current.delete(freshVisionKey);
      }
      setOptionHints(optionHintsCacheRef.current.get(freshVisionKey) ?? {});
      setIsEvaluatingHints(false);
      setGarment(fresh);
      initialPresetSignatureRef.current = computeGarmentDetailSignature(fresh);
      const base = initialNodes();
      setNodes(base);
      setFocusedNodeId("source_board");
      setCamera(centerCameraForNodes(base));
      resetEvaluationMachine();
      resetApprovalMachine(Boolean(fresh.backImage));
      resetDetailBatchMachine();
      invalidateHandoffMachine();
      setStatusNotice(
        !fresh.frontImage && !fresh.dxfPreview
          ? { key: "status.blankProject" }
          : null,
      );
    },
    [
      allPresets,
      invalidateHandoffMachine,
      resetApprovalMachine,
      resetDetailBatchMachine,
      resetEvaluationMachine,
    ],
  );

  const handleCreateNewProject = useCallback(() => {
    const seq = customProjects.length + 1;
    const id = `custom-${Date.now()}`;
    trackWorkspace("project_create_new", id);
    const title = t("project.newTitle", { seq });
    const blankGarment: GarmentPackage = {
      id,
      title,
      subtitle: t("project.dropSubtitle"),
      frontImage: "",
      backImage: null,
      technicalSvg: null,
      viewsConfirmed: false,
      backNote: "",
      silhouette: null,
      garmentLength: "midi",
      easeLevel: 34,
      silhouetteConfirmed: false,
      fabric: null,
      lining: "unlined_sheer",
      drapeLevel: 58,
      stretchLevel: 35,
      fabricConfirmed: false,
      closure: null,
      closureConfirmed: false,
      neckline: null,
      edgeFinish: null,
      pins: [],
      trimConfirmed: false,
      sizeBase: null,
      dxfName: null,
      dxfEntityCount: 0,
      dxfPreview: null,
      patternConfirmed: false,
      sleeveStyle: "wrist_long",
      armholeEase: 42,
      sleeveConfirmed: false,
      strapStyle: "spaghetti",
      corsetBoning: "none",
      ruchingStyle: "smooth",
      ruchingDensity: 15,
      baseColorHex: "#1c1c1e",
      baseColorName: t("project.pendingSampleColor"),
      colorConfirmed: false,
      hemOcclusion: "visible_level",
      surfaceSplicing: "solid_uniform",
      scopeTarget: "top_only",
      excludeLowerGarment: true,
      excludeAccessories: true,
      surfaceFinish: "matte",
      secondaryColorHex: null,
      secondaryColorName: null,
      gsmWeight: 200,
      sheerOpacity: 0,
      sleeveCut: "set_in",
      cuffFinish: "straight_hem",
      hemFinish: "twin_needle",
      ruchingZone: "side_waist",
      closureLocation: "none",
      hardwareFinish: "none",
      avatarStandard: "mia_apose",
      garmentLengthCm: 58,
      chestEaseCm: 6,
      humanApproved: false,
      approvalArtifact: null,
      approvalGallery: [],
    };
    const newPreset: SamplePreset = {
      id,
      shortLabel: t("project.customShortLabel", { title }),
      backAsset: "",
      garment: blankGarment,
    };
    setCustomProjects((prev) => [newPreset, ...prev]);
    setPresetId(id);
    setOptionHints({});
    setIsEvaluatingHints(false);
    setGarment(blankGarment);
    initialPresetSignatureRef.current = computeGarmentDetailSignature(blankGarment);
    const base = initialNodes();
    setNodes(base);
    setFocusedNodeId("source_board");
    setCamera(centerCameraForNodes(base));
    resetEvaluationMachine();
    resetApprovalMachine(false);
    resetDetailBatchMachine();
    invalidateHandoffMachine();
    setStatusNotice({ key: "status.blankProject" });
  }, [
    customProjects.length,
    invalidateHandoffMachine,
    resetApprovalMachine,
    resetDetailBatchMachine,
    resetEvaluationMachine,
    t,
  ]);

  const syncCustomProject = useCallback(
    (updated: GarmentPackage) => {
      setCustomProjects((prev) =>
        prev.map((p) =>
          p.id === updated.id
            ? {
                ...p,
                shortLabel: t("project.customShortLabel", {
                  title: updated.title,
                }),
                garment: updated,
              }
            : p,
        ),
      );
    },
    [t],
  );

  const handleConfirmPatch = useCallback(
    (patch: Partial<GarmentPackage>, triggerLabel: string, card: FixedPresetKind) => {
      const updated: GarmentPackage = { ...garment, ...patch };
      trackWorkspace("card_confirmed", garment.id, undefined, {
        cardKind: card, gateKey: ELEMENT_LAYOUT[card].gate,
      });
      setGarment(updated);
      syncCustomProject(updated);
      markDetailBatchStale();
      invalidateHandoffMachine();
      void runEvaluation(updated, provider, undefined, triggerLabel);
    },
    [garment, invalidateHandoffMachine, markDetailBatchStale, provider, runEvaluation, syncCustomProject],
  );

  const handleUploadPhoto = useCallback(
    (side: "front" | "back", file: File) => {
      const url = URL.createObjectURL(file);
      const stem = file.name.replace(/\.[^.]+$/, "");
      const updated: GarmentPackage =
        side === "front"
          ? {
              ...garment,
              frontImage: url,
              title: stem,
              subtitle: garment.dxfName
                ? t("project.localPhotoPlusDxf", { dxf: garment.dxfName })
                : t("project.localPhotoReview"),
            }
          : {
              ...garment,
              backImage: url,
              viewsConfirmed: Boolean(garment.frontImage),
              backNote: file.name,
            };
      trackWorkspace("asset_upload_photo", garment.id, { side });
      setGarment(updated);
      syncCustomProject(updated);
      markDetailBatchStale();
      invalidateHandoffMachine();
      void runEvaluation(
        updated,
        provider,
        undefined,
        side === "front"
          ? t("status.loadedFront", { name: file.name })
          : t("status.loadedBack", { name: file.name }),
      );
      if (side === "front" && !garment.colorConfirmed) {
        void sampleDominantGarmentColor(url).then((sampled) => {
          if (!sampled) return;
          setGarment((prev) => {
            if (prev.frontImage !== url || prev.colorConfirmed) return prev;
            const next = {
              ...prev,
              baseColorHex: sampled.hex,
              baseColorName: t("project.autoSampledColor"),
            };
            syncCustomProject(next);
            return next;
          });
        });
      }
    },
    [garment, invalidateHandoffMachine, markDetailBatchStale, provider, runEvaluation, syncCustomProject, t],
  );

  const handleUploadDxf = useCallback(
    async (file: File) => {
      const text = await file.text();
      const parsed = parseDxfText(file.name, text);
      trackWorkspace("asset_upload_dxf", garment.id);
      const stem = file.name.replace(/\.[^.]+$/, "");
      const keepExistingTitle =
        Boolean(garment.frontImage) && !isDefaultCustomTitle(garment.title);
      const updated: GarmentPackage = {
        ...garment,
        title: keepExistingTitle ? garment.title : stem,
        subtitle: garment.frontImage
          ? t("project.localPhotoPlusDxf", { dxf: file.name })
          : t("project.localDxfReview", { count: parsed.entityCount }),
        dxfName: file.name,
        dxfEntityCount: parsed.entityCount,
        dxfPreview: parsed,
        sizeBase: garment.sizeBase ?? "M / US 10",
        patternConfirmed: true,
      };
      setGarment(updated);
      syncCustomProject(updated);
      invalidateHandoffMachine();
      spawnOrFocusElement("dxf_frame", provider, true);
      void runEvaluation(
        updated,
        provider,
        undefined,
        t("status.loadedFile", { name: file.name }),
      );
    },
    [
      garment,
      invalidateHandoffMachine,
      provider,
      runEvaluation,
      spawnOrFocusElement,
      syncCustomProject,
      t,
    ],
  );

  const handleAttachFile = useCallback(
    (file: File) => {
      if (file.name.toLowerCase().endsWith(".dxf")) {
        void handleUploadDxf(file);
      } else if (file.type.startsWith("image/")) {
        const targetSide: "front" | "back" = !garment.frontImage
          ? "front"
          : garment.backImage
            ? "front"
            : "back";
        handleUploadPhoto(targetSide, file);
      }
    },
    [garment.backImage, garment.frontImage, handleUploadDxf, handleUploadPhoto],
  );

  const handleCanvasDrop = useCallback(
    async (event: ReactDragEvent<HTMLDivElement>) => {
      event.preventDefault();
      dispatchChrome({ type: "FILE_DROP_FINISH" });
      const files = Array.from(event.dataTransfer.files || []);
      const dxfFile = files.find((f) => f.name.toLowerCase().endsWith(".dxf"));
      const imageFiles = files.filter((f) => f.type.startsWith("image/"));
      if (!dxfFile && imageFiles.length === 0) return;
      trackWorkspace("asset_canvas_drop", garment.id, {
        fileCount: files.length, hasPhoto: imageFiles.length > 0, hasDxf: Boolean(dxfFile),
      });
      if (files.length === 1) {
        handleAttachFile(files[0]);
        return;
      }

      let nextGarment: GarmentPackage = { ...garment };
      const notes: string[] = [];
      const photoSides: Array<"front" | "back"> = [];

      if (imageFiles.length > 0) {
        let idx = 0;
        if (!nextGarment.frontImage || imageFiles.length >= 2) {
          const frontFile = imageFiles[idx++];
          nextGarment = {
            ...nextGarment,
            frontImage: URL.createObjectURL(frontFile),
            title: frontFile.name.replace(/\.[^.]+$/, ""),
          };
          notes.push(t("status.frontItem", { name: frontFile.name }));
          photoSides.push("front");
        }
        if (idx < imageFiles.length) {
          const backFile = imageFiles[idx++];
          nextGarment = {
            ...nextGarment,
            backImage: URL.createObjectURL(backFile),
            viewsConfirmed: Boolean(nextGarment.frontImage),
            backNote: backFile.name,
          };
          notes.push(t("status.backItem", { name: backFile.name }));
          photoSides.push("back");
        }
      }

      if (dxfFile) {
        const text = await dxfFile.text();
        const parsed = parseDxfText(dxfFile.name, text);
        nextGarment = {
          ...nextGarment,
          title:
            isDefaultCustomTitle(nextGarment.title)
              ? dxfFile.name.replace(/\.[^.]+$/, "")
              : nextGarment.title,
          dxfName: dxfFile.name,
          dxfEntityCount: parsed.entityCount,
          dxfPreview: parsed,
          sizeBase: nextGarment.sizeBase ?? "M / US 10",
          patternConfirmed: true,
        };
        notes.push(dxfFile.name);
        spawnOrFocusElement("dxf_frame", provider, true);
      }

      if (notes.length > 0) {
        for (const side of photoSides) trackWorkspace("asset_upload_photo", garment.id, { side });
        if (dxfFile) trackWorkspace("asset_upload_dxf", garment.id);
        const joined = notes.join(" + ");
        nextGarment = {
          ...nextGarment,
          subtitle: t("project.localLoaded", { items: joined }),
        };
        setGarment(nextGarment);
        syncCustomProject(nextGarment);
        markDetailBatchStale();
        invalidateHandoffMachine();
        void runEvaluation(
          nextGarment,
          provider,
          undefined,
          t("status.droppedFiles", { items: joined }),
        );
      }
    },
    [
      garment,
      handleAttachFile,
      invalidateHandoffMachine,
      markDetailBatchStale,
      provider,
      runEvaluation,
      spawnOrFocusElement,
      syncCustomProject,
      t,
    ],
  );

  const loadBlindSpotCandidates = useCallback(
    (spot: SpecBlindSpot, galleryOverride?: ApprovalArtifact[]) => {
      const gallery = galleryOverride ?? garment.approvalGallery ?? [];
      const locked = gallery.find(
        (item) => item.presetId === spot.presetId && item.status === "approved",
      );
      dispatchApproval({
        type: "LOAD_CANDIDATES",
        group: spot.group,
        preset: spot.presetId,
        candidates: spot.candidates,
        lockedId: locked?.id ?? null,
      });
      spawnOrFocusElement("image_approval", provider, true);
    },
    [garment.approvalGallery, provider, spawnOrFocusElement],
  );

  const openImageApproval = useCallback(
    (group?: ApprovalGroup, preset?: ApprovalPresetId, draftNote?: string) => {
      trackWorkspace("approval_card_opened", presetId, { approvalPreset: preset });
      const matchingSpot = (garment.specBlindSpots ?? []).find(
        (s) => (preset && s.presetId === preset) || (!preset && true),
      );
      if (matchingSpot && matchingSpot.candidates.length > 0) {
        loadBlindSpotCandidates(matchingSpot);
        return;
      }
      dispatchApproval({
        type: "CONFIGURE",
        group,
        preset,
        draftNote,
      });
      spawnOrFocusElement("image_approval", provider, true);
    },
    [garment.specBlindSpots, loadBlindSpotCandidates, presetId, provider, spawnOrFocusElement],
  );

  const runApprovalGeneration = useCallback(
    async (
      targetPreset: ApprovalPresetId,
      revisionNote: string,
      isRejectRegen: boolean,
      candidateCount: 1 | 2 = 2,
    ) => {
      const current = approvalMachineRef.current;
      if (isApprovalBusy(current)) return;
      const seq = ++approvalSeqRef.current;
      if (isRejectRegen) {
        if (current.artifact) {
          trackWorkspace("approval_decision", garment.id, { approvalPreset: current.artifact.presetId, decision: "rejected" });
        }
        dispatchApproval({
          type: "REJECT_AND_REGENERATE",
          preset: targetPreset,
          note: revisionNote,
        });
        setGarment((prev) =>
          prev.approvalArtifact
            ? {
                ...prev,
                humanApproved: false,
                approvalArtifact: {
                  ...prev.approvalArtifact,
                  status: "rejected",
                },
              }
            : prev,
        );
      } else {
        dispatchApproval({
          type: "START_GENERATE",
          preset: targetPreset,
          note: revisionNote,
        });
      }
      trackWorkspace("approval_image_requested", garment.id, { approvalPreset: targetPreset });
      spawnOrFocusElement("image_approval", provider, true, garment.id, false);

      try {
        const [frontImageDataUrl, backImageDataUrl] = await Promise.all([
          garment.frontImage
            ? blobUrlToDataUrl(garment.frontImage)
            : Promise.resolve(null),
          garment.backImage
            ? blobUrlToDataUrl(garment.backImage)
            : Promise.resolve(null),
        ]);

        const returnedCandidates = await requestApprovalPlate({
          targetGarment: garment,
          presetId: targetPreset,
          revisionNote,
          candidateCount,
          frontImageDataUrl,
          backImageDataUrl,
        });
        if (seq !== approvalSeqRef.current) return;

        const primary = returnedCandidates[0];
        dispatchApproval({
          type: "GENERATE_SUCCEED",
          seq,
          artifact: primary,
          candidates: returnedCandidates,
        });
        setGarment((prev) => ({
          ...prev,
          approvalArtifact: { ...primary, status: "pending" },
        }));
        setStatusNotice({
          key: "status.generatedPending",
          params: {
            focus:
              t(`approval.preset.${primary.presetId}` as MessageKey) ||
              primary.focusLabel,
          },
        });
      } catch (err) {
        if (seq !== approvalSeqRef.current) return;
        dispatchApproval({
          type: "GENERATE_FAIL",
          seq,
          error:
            err instanceof Error
              ? err.message
              : t("error.approvalGenFailed"),
        });
      }
    },
    [garment, provider, requestApprovalPlate, spawnOrFocusElement, t],
  );

  const handleRegenBatchSlot = useCallback(
    async (slotId: string, candidateCount: 1 | 2, revisionNote = "") => {
      const currentBatch = detailBatchRef.current;
      if (isDetailBatchBusy(currentBatch)) return;
      const targetSlot = currentBatch.slots.find((s) => s.id === slotId);
      if (!targetSlot) return;

      const targetGarment = garmentRef.current;
      const seq = ++detailBatchSeqRef.current;
      dispatchDetailBatch({ type: "START_SLOT_REGEN", slotId });
      trackWorkspace("approval_image_requested", targetGarment.id, {
        approvalPreset: targetSlot.presetId,
      });

      try {
        const [frontImageDataUrl, backImageDataUrl] = await Promise.all([
          targetGarment.frontImage
            ? blobUrlToDataUrl(targetGarment.frontImage)
            : Promise.resolve(null),
          targetGarment.backImage
            ? blobUrlToDataUrl(targetGarment.backImage)
            : Promise.resolve(null),
        ]);
        if (seq !== detailBatchSeqRef.current) return;

        const userNote = revisionNote.trim();
        const combinedNote = userNote
          ? `${targetSlot.detailHintEn} Additional designer note: ${userNote}`
          : targetSlot.detailHintEn;

        const generatedCandidates = await requestApprovalPlate({
          targetGarment,
          presetId: targetSlot.presetId,
          revisionNote: combinedNote,
          candidateCount,
          frontImageDataUrl,
          backImageDataUrl,
          slotTitle: targetSlot.titleZhOverride || zhCNMessages[targetSlot.titleKey],
          slotTitleEn: targetSlot.titleEnOverride || enMessages[targetSlot.titleKey],
        });
        if (seq !== detailBatchSeqRef.current) return;

        dispatchDetailBatch({
          type: "PLATE_SUCCEED",
          seq,
          slotId,
          artifact: generatedCandidates[0],
          candidates: generatedCandidates,
        });
        const nextReady = detailBatchRef.current.slots.filter(
          (s) => s.id === slotId || s.status === "ready",
        ).length;
        setStatusNotice({
          key: "status.batchReadyReview",
          params: { ready: nextReady, total: detailBatchRef.current.slots.length },
        });
      } catch (err) {
        if (seq !== detailBatchSeqRef.current) return;
        dispatchDetailBatch({
          type: "PLATE_FAIL",
          seq,
          slotId,
          error:
            err instanceof Error
              ? err.message
              : t("error.approvalGenFailed"),
        });
      }
    },
    [requestApprovalPlate, t],
  );

  const handleFinalizeBatch = useCallback(() => {
    const currentBatch = detailBatchRef.current;
    if (currentBatch.phase !== "pending_review" || currentBatch.activeSeq !== null) {
      return;
    }
    const includedReady = currentBatch.slots.filter(
      (s) => s.status === "ready" && s.included && Boolean(s.artifact),
    );
    if (includedReady.length === 0) return;

    const finalizedAt = Date.now();
    dispatchDetailBatch({ type: "FINALIZE_BATCH", finalizedAt });

    const approvedPlates: ApprovalArtifact[] = includedReady.map((slot) => ({
      ...slot.artifact!,
      status: "approved",
      approvedAt: finalizedAt,
    }));

    const currentGarment = garmentRef.current;
    const updated: GarmentPackage = {
      ...currentGarment,
      humanApproved: true,
      approvalArtifact: approvedPlates[0],
      approvalGallery: approvedPlates,
    };
    setGarment(updated);
    syncCustomProject(updated);
    invalidateHandoffMachine();

    for (const plate of approvedPlates) {
      trackWorkspace("approval_decision", updated.id, {
        approvalPreset: plate.presetId,
        decision: "approved",
      });
    }
    trackWorkspace("card_confirmed", updated.id, undefined, {
      cardKind: "image_approval",
    });

    setStatusNotice({
      key: "status.batchFinalized",
      params: { count: approvedPlates.length },
    });
    spawnOrFocusElement("ready_seal", provider, true, updated.id);
  }, [invalidateHandoffMachine, provider, spawnOrFocusElement, syncCustomProject]);

  const handleGenerateApprovalImage = useCallback(
    async (
      targetPreset: ApprovalPresetId,
      revisionNote: string,
      candidateCount: 1 | 2 = 2,
    ) => {
      await runApprovalGeneration(targetPreset, revisionNote, false, candidateCount);
    },
    [runApprovalGeneration],
  );

  const handleApproveVisual = useCallback(() => {
    const current = approvalMachineRef.current;
    if (current.phase !== "pending_review" || !current.artifact) return;

    const approvedAt = Date.now();
    const art = current.artifact;
    dispatchApproval({ type: "APPROVE", approvedAt });
    trackWorkspace("approval_decision", garment.id, { approvalPreset: art.presetId, decision: "approved" });
    trackWorkspace("card_confirmed", garment.id, undefined, { cardKind: "image_approval" });
    const approvedArtifact: ApprovalArtifact = {
      ...art,
      status: "approved",
      approvedAt,
    };
    const nextGallery = [
      ...(garment.approvalGallery ?? []).filter(
        (a) =>
          a.presetId !== approvedArtifact.presetId &&
          a.id !== approvedArtifact.id,
      ),
      approvedArtifact,
    ];
    invalidateHandoffMachine();

    if (art.presetId === "missing_back") {
      const hadBackImage = Boolean(garment.backImage);
      const distinctDetailCount = countDistinctDetailPlates({
        frontImage: garment.frontImage,
        backImage: art.imageUrl,
        approvalGallery: nextGallery,
        approvalArtifact: null,
      });
      const updated: GarmentPackage = {
        ...garment,
        backImage: art.imageUrl,
        viewsConfirmed: true,
        backNote: hadBackImage
          ? t("project.backRegenNote")
          : t("project.backFilledNote"),
        humanApproved: distinctDetailCount > 0,
        approvalArtifact: approvedArtifact,
        approvalGallery: nextGallery,
      };
      setGarment(updated);
      syncCustomProject(updated);
      if (hadBackImage) {
        markDetailBatchStale();
      }
      setStatusNotice({
        key: hadBackImage ? "status.replacedBack" : "status.approvedBack",
      });
      void runEvaluation(
        updated,
        provider,
        undefined,
        hadBackImage
          ? t("status.triggerReplacedBack")
          : t("status.triggerApprovedBack"),
      );
      return;
    }

    const updated: GarmentPackage = {
      ...garment,
      humanApproved: true,
      approvalArtifact: approvedArtifact,
      approvalGallery: nextGallery,
    };
    setGarment(updated);
    syncCustomProject(updated);
    const roleLabel =
      (approvedArtifact.specRole ??
        (approvedArtifact.group === "part_macro" ? "zoom_in" : "different_angle")) ===
      "zoom_in"
        ? t("approval.role.zoom_in")
        : t("approval.role.different_angle");
    setStatusNotice({
      key: "status.lockedIntoSpecSet",
      params: { role: roleLabel, count: nextGallery.length },
    });
    const blindSpots = garment.specBlindSpots ?? [];
    const remainingBlindSpot = blindSpots.find(
      (s) => !nextGallery.some((g) => g.presetId === s.presetId && g.status === "approved"),
    );
    if (!remainingBlindSpot) {
      spawnOrFocusElement("ready_seal", provider, true);
    }
  }, [
    garment,
    invalidateHandoffMachine,
    markDetailBatchStale,
    provider,
    runEvaluation,
    spawnOrFocusElement,
    syncCustomProject,
    t,
  ]);

  const handleRejectAndRegenerate = useCallback(
    (revisionNote: string) => {
      const current = approvalMachineRef.current;
      const targetPreset = current.preset;
      const count: 1 | 2 = current.candidates.length >= 2 ? 2 : 1;
      void runApprovalGeneration(targetPreset, revisionNote, true, count);
    },
    [runApprovalGeneration],
  );

  const handleExportReviewSheet = useCallback(() => {
    const art = garment.approvalArtifact;
    if (!art) return;
    const localizedTitle = displayGarmentTitle(garment);
    const localizedFocus =
      t(`approval.preset.${art.presetId}` as MessageKey) || art.focusLabel;
    const resolveExportSrc = (src: string) =>
      /^(data:|blob:|https?:\/\/)/i.test(src)
        ? src
        : `${window.location.origin}${src}`;
    const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8" />
<title>${t("reviewSheet.docTitle", { title: localizedTitle })}</title>
<style>
  body { margin: 0; padding: 32px; background: #f6f5f0; color: #111214; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif; }
  .sheet { max-width: 920px; margin: 0 auto; background: #ffffff; border: 1px solid #e1dfd6; border-radius: 20px; padding: 28px; }
  h1 { margin: 0 0 8px; font-size: 22px; }
  .meta { color: #56585e; font-size: 14px; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  figure { margin: 0; border: 1px solid #e1dfd6; border-radius: 14px; overflow: hidden; background: #f6f5f0; }
  img { width: 100%; height: 420px; object-fit: contain; display: block; }
  figcaption { padding: 10px 14px; font-size: 14px; background: #ffffff; border-top: 1px solid #e1dfd6; }
  .receipt { margin-top: 20px; padding: 14px 16px; border-radius: 12px; background: #edf7f2; color: #0f7b4f; font-size: 14px; }
</style>
</head>
<body>
  <main class="sheet">
    <h1>${t("reviewSheet.heading", { title: localizedTitle })}</h1>
    <div class="meta">${t("reviewSheet.meta", { focus: localizedFocus, size: art.size })}</div>
    <div class="grid">
      <figure>
        <img src="${resolveExportSrc(garment.frontImage)}" alt="${t("reviewSheet.refAlt")}" />
        <figcaption>${t("reviewSheet.refCaption")}</figcaption>
      </figure>
      <figure>
        <img src="${resolveExportSrc(art.imageUrl)}" alt="${localizedFocus}" />
        <figcaption>${t("reviewSheet.renderCaption", { focus: localizedFocus })}</figcaption>
      </figure>
    </div>
    <div class="receipt">${t("reviewSheet.receipt", { status: garment.humanApproved ? t("reviewSheet.statusApproved") : t("reviewSheet.statusPending") })}</div>
  </main>
</body>
</html>`;
    const blob = new Blob([html], { type: "text/html; charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${garment.id}-approval-sheet.html`;
    link.click();
    URL.revokeObjectURL(link.href);
    trackWorkspace("approval_review_sheet_exported", garment.id, { approvalPreset: art.presetId });
  }, [displayGarmentTitle, garment, locale, t]);

  const handleTalkSend = useCallback(
    (message: string) => {
      trackWorkspace("talk_prompt_sent", garment.id);
      if (
        (message.includes("补齐同款背面图") ||
          /add matching back photo|fill.*back\s*(view|photo)/i.test(message)) &&
        !garment.backImage
      ) {
        handleConfirmPatch(
          {
            backImage: currentPreset.backAsset,
            viewsConfirmed: true,
            backNote: t("project.matchingBackNote"),
          },
          t("status.backFilled"),
          "view_pair",
        );
        return;
      }
      // Strictly manual trigger: open ImageApprovalNode pre-configured, never auto-run image generation
      if (
        /签核图|视觉签核|效果图|生成.*图|成衣图|补全背面|3d.*靶标|靶标图|审稿单|image.?gen|approval.?image|sign[- ]?off.*render|generate.*render|review sheet/i.test(
          message,
        )
      ) {
        const mapped: [ApprovalGroup, ApprovalPresetId] = /缺背|补全背|背面图|back view/i.test(
          message,
        )
          ? ["missing_view", "missing_back"]
          : /去遮挡|遮挡|盘发|unoccluded/i.test(message)
            ? ["missing_view", "unoccluded_front"]
            : /斜拍|转正|straighten/i.test(message)
              ? ["missing_view", "front_straighten"]
              : /线稿|sketch/i.test(message)
                ? ["missing_view", "sketch_to_real"]
                : /抽褶|打褶|ruching|pleat/i.test(message)
                  ? ["part_macro", "ruching_knot_macro"]
                  : /鱼骨|胸杯|boning|corset/i.test(message)
                    ? ["part_macro", "corset_boning_macro"]
                    : /蕾丝|网纱|透度|lace|sheer/i.test(message)
                      ? ["part_macro", "lace_sheer_macro"]
                      : /后背|拉链|绑带|closure|zipper/i.test(message)
                        ? ["part_macro", "back_closure_macro"]
                        : /3d|靶标|白底|style3d/i.test(message)
                          ? ["final_handoff", "style3d_target"]
                          : /基码|尺码|size/i.test(message)
                            ? ["final_handoff", "size_base_fit"]
                            : /审稿|买手|客户|review sheet/i.test(message)
                              ? ["final_handoff", "external_review_sheet"]
                              : ["final_handoff", "final_signoff"];
        openImageApproval(mapped[0], mapped[1], message);
        setStatusNotice({ key: "status.openedApprovalManual" });
        return;
      }
      void runEvaluation(garment, provider, message, message);
    },
    [
      currentPreset.backAsset,
      garment,
      handleConfirmPatch,
      openImageApproval,
      provider,
      runEvaluation,
      t,
    ],
  );

  const handleBuildHandoffPack = useCallback(
    async (action: "zip" | "gallery") => {
      const currentHandoff = handoffMachineRef.current;
      if (currentHandoff.phase === "packing") return;
      trackWorkspace("handoff_export_requested", garment.id, { format: action });

      let receipt = currentHandoff.phase === "ready" ? currentHandoff.receipt : null;
      if (!receipt) {
        const seq = ++handoffSeqRef.current;
        dispatchHandoff({ type: "START_PACK", action });
        try {
          const [frontImageDataUrl, backImageDataUrl] = await Promise.all([
            garment.frontImage
              ? blobUrlToDataUrl(garment.frontImage)
              : Promise.resolve(null),
            garment.backImage
              ? blobUrlToDataUrl(garment.backImage)
              : Promise.resolve(null),
          ]);
          const dxfImageDataUrl = garment.dxfPreview
            ? renderDxfToPngDataUrl(garment.dxfPreview)
            : null;

          const response = await fetch("/api/export-handoff-pack", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Accept-Language": locale,
              ...getTelemetryHeaders(),
            },
            body: JSON.stringify({
              locale,
              garment: {
                ...garment,
                title: displayGarmentTitle(garment),
                baseColorName: displayColorName(garment.baseColorName),
                secondaryColorName: garment.secondaryColorName
                  ? displayColorName(garment.secondaryColorName)
                  : garment.secondaryColorName,
                pins: Array.isArray(garment.pins)
                  ? garment.pins.map((p) => ({
                      ...p,
                      label: displayPinLabel(garment.id, p),
                    }))
                  : garment.pins,
                dxfPreview: undefined,
                specBlindSpots: undefined,
              },
              evaluation,
              frontImageDataUrl: frontImageDataUrl || undefined,
              backImageDataUrl: backImageDataUrl || undefined,
              dxfImageDataUrl: dxfImageDataUrl || undefined,
            }),
          });
          const data = (await response.json()) as HandoffPackReceipt & {
            error?: string;
          };
          if (!response.ok) {
            throw new Error(data.error || `HTTP ${response.status}`);
          }
          if (seq !== handoffSeqRef.current) return;
          receipt = data;
          dispatchHandoff({ type: "PACK_SUCCEED", seq, receipt: data });
        } catch (err) {
          if (seq !== handoffSeqRef.current) return;
          dispatchHandoff({
            type: "PACK_FAIL",
            seq,
            error:
              err instanceof Error ? err.message : t("error.handoffFailed"),
          });
          return;
        }
      }

      if (action === "zip") {
        let downloadHref = receipt.zipUrl;
        let revokeAfter: string | null = null;
        if (receipt.zipBase64) {
          const bin = atob(receipt.zipBase64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
          }
          revokeAfter = URL.createObjectURL(
            new Blob([bytes], { type: "application/zip" }),
          );
          downloadHref = revokeAfter;
        }
        const link = document.createElement("a");
        link.href = downloadHref;
        link.download = `${receipt.packId}-handoff-pack.zip`;
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
        if (revokeAfter) {
          setTimeout(() => URL.revokeObjectURL(revokeAfter), 60_000);
        }
        trackWorkspace("handoff_pack_downloaded", garment.id, { format: "zip" });
        trackWorkspace("card_confirmed", garment.id, undefined, { cardKind: "ready_seal" });
        setStatusNotice({
          key: "status.exportedZip",
          params: {
            count: receipt.imageCount,
            kb: (receipt.zipBytes / 1024).toFixed(0),
          },
        });
      } else {
        if (receipt.galleryHtml) {
          const blobUrl = URL.createObjectURL(
            new Blob([receipt.galleryHtml], { type: "text/html; charset=utf-8" }),
          );
          window.open(blobUrl, "_blank", "noopener,noreferrer");
        } else {
          window.open(receipt.galleryUrl, "_blank", "noopener,noreferrer");
        }
        setStatusNotice({
          key: "status.openedGallery",
          params: { count: receipt.imageCount },
        });
      }
    },
    [displayColorName, displayGarmentTitle, displayPinLabel, evaluation, garment, locale, t],
  );

  const activeGate = useMemo<GateKey | null>(() => {
    const node = nodes.find((n) => n.id === focusedNodeId);
    return node?.gate ?? null;
  }, [nodes, focusedNodeId]);

  const detailSetFinalized = useMemo(
    () =>
      (detailBatch.phase === "finalized" && !detailBatch.staleAfterEdit) ||
      hasFinalizedDetailSet(garment),
    [detailBatch.phase, detailBatch.staleAfterEdit, garment],
  );

  const plannedBatchCount = useMemo(
    () => buildDetailBatchPlan(garment).length,
    [garment],
  );

  const detailBatchProgress = useMemo(
    () => getDetailBatchProgress(detailBatch),
    [detailBatch],
  );

  // Strict 2-condition hint policy computed by explicit VisualApprovalMachine selector
  const imageHint = useMemo(
    () =>
      computeVisualApprovalHint(
        garment,
        passedCount,
        approvalMachine,
        locale,
        detailSetFinalized,
      ),
    [approvalMachine, detailSetFinalized, garment, locale, passedCount],
  );

  return (
    <div
      data-eval-phase={evalMachine.phase}
      data-approval-phase={approvalMachine.phase}
      data-batch-phase={detailBatch.phase}
      data-handoff-phase={handoffMachine.phase}
      data-overlay-phase={chromeMachine.activeOverlay}
      className="relative h-full w-full overflow-hidden"
      onDragEnter={(e) => {
        e.preventDefault();
        dispatchChrome({ type: "FILE_DRAG_ENTER" });
      }}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDragLeave={() => dispatchChrome({ type: "FILE_DRAG_LEAVE" })}
      onDrop={handleCanvasDrop}
    >
      {/* Streamlined Single-Line Floating Header: Left Unified Capsule | Right Unified Capsule */}
      <header
        data-canvas-ui="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-3.5"
      >
        {/* Left: Brand + Sample Select + Catalog + New Project */}
        <div
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/92 p-1 pl-3.5 backdrop-blur-md"
          style={{ boxShadow: "var(--shadow-float)" }}
        >
          <span
            className="size-2 shrink-0 rounded-full bg-[var(--accent)]"
            aria-hidden="true"
          />
          <h1 className="m-0 whitespace-nowrap pr-1 text-[1.125rem] font-bold tracking-[-0.03em] text-[var(--ink)]">
            Atelier Gate
          </h1>

          <span className="hidden h-4 w-px bg-[var(--border)] md:block" />

          <select
            aria-label={t("header.selectSampleAria")}
            title={displayPresetShortLabel(currentPreset)}
            value={presetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
            className="hidden max-w-[180px] cursor-pointer truncate rounded-full border-none bg-transparent px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink)] outline-none transition-colors duration-150 hover:bg-[var(--surface-subtle)] md:block"
          >
            {allPresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {displayPresetShortLabel(preset)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => dispatchChrome({ type: "TOGGLE_CATALOG" })}
            className="hidden cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] md:inline-flex"
          >
            <Menu className="size-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
            <span className="whitespace-nowrap">{t("header.cardsButton")}</span>
          </button>

          <button
            type="button"
            onClick={handleCreateNewProject}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--ink)] px-3 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
          >
            <Plus className="size-3.5" strokeWidth={2.4} aria-hidden="true" />
            <span className="whitespace-nowrap">{t("header.newProject")}</span>
          </button>
        </div>

        {/* Right: Luna Decisions Expand + Minimal Utilities + Locale Switcher + Primary Action Pill */}
        <div
          className="pointer-events-auto flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)]/92 p-1 pl-2.5 backdrop-blur-md"
          style={{ boxShadow: "var(--shadow-float)" }}
        >
          <button
            type="button"
            onClick={() => dispatchChrome({ type: "OPEN_REVIEW_PANEL" })}
            aria-label={t("header.expandReviewAria")}
            title={t("header.expandReviewTitle")}
            className="flex cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1.5 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
          >
            <span
              className="size-2 rounded-full bg-[var(--pass)]"
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">{t("header.reviewButton")}</span>
            <Maximize2
              className="size-3.5 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => {
              if (detailBatch.slots.length > 0) {
                spawnOrFocusElement("image_approval", provider, true);
                return;
              }
              const firstSpot = garment.specBlindSpots?.[0];
              if (firstSpot) {
                loadBlindSpotCandidates(firstSpot);
                return;
              }
              openImageApproval(
                imageHint?.group ??
                  (garment.backImage ? "part_macro" : "missing_view"),
                imageHint?.preset ??
                  (garment.backImage ? "collar_shoulder_zoom" : "missing_back"),
              );
            }}
            aria-label={t("header.aiImageAria")}
            title={t("header.aiImageTitle")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
          >
            <Sparkles
              className="size-3.5 text-[var(--accent)]"
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">{t("header.aiImageButton")}</span>
          </button>

          <button
            type="button"
            onClick={toggleShowHints}
            aria-pressed={showHints}
            aria-label={
              showHints ? t("header.hintsOnAria") : t("header.hintsOffAria")
            }
            title={t("header.hintsTitle")}
            className="hidden cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1.5 atelier-sm font-medium transition-colors duration-150 hover:bg-[var(--surface-subtle)] sm:inline-flex"
            style={{
              color: showHints ? "var(--hint)" : "var(--ink-muted)",
              backgroundColor: showHints ? "var(--hint-soft)" : undefined,
            }}
          >
            <span
              className="inline-block size-2 rotate-45 border"
              style={{
                borderColor: showHints ? "var(--hint)" : "var(--border-strong)",
                backgroundColor: showHints ? "var(--hint)" : "transparent",
              }}
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">{t("header.hintsToggle")}</span>
          </button>

          <button
            type="button"
            onClick={toggleLocale}
            data-locale-toggle="true"
            aria-label={
              locale === "en" ? t("locale.switchToZh") : t("locale.switchToEn")
            }
            title={
              locale === "en" ? t("locale.switchToZh") : t("locale.switchToEn")
            }
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-transparent px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Globe className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap tabular-nums">
              <span className={locale === "en" ? "font-semibold text-[var(--ink)]" : ""}>
                EN
              </span>
              <span className="mx-0.5 opacity-45">/</span>
              <span className={locale === "zh-CN" ? "font-semibold text-[var(--ink)]" : ""}>
                中文
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => dispatchChrome({ type: "TOGGLE_DESKTOP_TRAY" })}
            aria-pressed={chromeMachine.desktopTrayPhase !== "closed"}
            aria-label={t("header.toggleTrayAria")}
            title={t("header.toggleTrayTitle")}
            className="hidden size-8 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 hover:bg-[var(--surface-subtle)] md:flex"
            style={{
              color:
                chromeMachine.desktopTrayPhase !== "closed"
                  ? "var(--accent)"
                  : "var(--ink-muted)",
              backgroundColor:
                chromeMachine.desktopTrayPhase !== "closed"
                  ? "var(--accent-soft)"
                  : undefined,
            }}
          >
            <PanelBottom className="size-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => handleSelectPreset(presetId, true)}
            aria-label={t("header.resetCanvasAria")}
            title={t("header.resetCanvasTitle")}
            className="hidden size-8 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] md:flex"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (passedCount !== TOTAL_GATES) {
                void runEvaluation(garment, provider);
                return;
              }
              if (
                isDetailBatchBusy(detailBatch) ||
                detailBatch.phase === "pending_review"
              ) {
                spawnOrFocusElement("image_approval", provider, true);
                return;
              }
              if (
                !detailSetFinalized &&
                garment.frontImage &&
                garment.backImage
              ) {
                void runBatchDetailGeneration(garment, { autoTriggered: false });
                return;
              }
              void handleBuildHandoffPack("zip");
            }}
            className="hidden cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 sm:inline-flex"
            style={{
              backgroundColor:
                passedCount === TOTAL_GATES ? "var(--pass)" : "var(--ink)",
            }}
          >
            {passedCount === TOTAL_GATES ? (
              <Check className="size-3.5" strokeWidth={2.6} aria-hidden="true" />
            ) : null}
            <span>
              {passedCount === TOTAL_GATES
                ? t("header.exportPack")
                : t("header.done")}
            </span>
          </button>
        </div>
      </header>

      {/* Clean Floating Preset Catalog Drawer */}
      <AnimatePresence>
        {catalogOpen ? (
          <motion.aside
            data-canvas-ui="true"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="fixed top-18 left-5 z-40 flex max-h-[calc(100vh-110px)] w-[280px] flex-col overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--surface)]/96 p-3.5 backdrop-blur-md"
            style={{ boxShadow: "var(--shadow-float)" }}
          >
            <div className="mb-2 flex shrink-0 items-center justify-between border-b border-[var(--border)] pb-2.5">
              <h2 className="atelier-heading">{t("catalog.title")}</h2>
              <button
                type="button"
                onClick={() => dispatchChrome({ type: "CLOSE_OVERLAY" })}
                aria-label={t("catalog.closeAria")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                <X className="size-4" />
              </button>
            </div>
            <div
              className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto py-1 pr-1"
              data-scrollable="true"
            >
              {FIXED_PRESET_CATALOG.map((item) => {
                const mounted = nodes.some((n) => n.kind === item.kind);
                return (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => {
                      spawnOrFocusElement(item.kind, provider, true);
                      dispatchChrome({ type: "CLOSE_OVERLAY" });
                    }}
                    className="flex w-full shrink-0 cursor-pointer items-center justify-between rounded-xl border border-transparent px-3 py-1.5 text-left transition-colors duration-150 hover:border-[var(--border)] hover:bg-[var(--bg-canvas)]"
                    style={
                      mounted
                        ? { backgroundColor: "var(--surface-subtle)" }
                        : undefined
                    }
                  >
                    <span className="atelier-sm font-medium text-[var(--ink)]">
                      {t(item.labelKey)}
                    </span>
                    {mounted ? (
                      <span className="size-2 rounded-full bg-[var(--pass)]" />
                    ) : null}
                  </button>
                );
              })}

              <div className="my-1 shrink-0 border-t border-[var(--border)]" />
              <button
                type="button"
                onClick={() => {
                  openImageApproval(
                    imageHint?.group ?? approvalMachine.group,
                    imageHint?.preset ?? approvalMachine.preset,
                  );
                  dispatchChrome({ type: "CLOSE_OVERLAY" });
                }}
                className="flex w-full shrink-0 cursor-pointer items-center justify-between rounded-xl border border-transparent px-3 py-1.5 text-left transition-colors duration-150 hover:border-[var(--border)] hover:bg-[var(--bg-canvas)]"
                style={
                  nodes.some((n) => n.kind === "image_approval")
                    ? { backgroundColor: "var(--surface-subtle)" }
                    : undefined
                }
              >
                <span className="atelier-sm font-semibold text-[var(--ink)]">
                  {t("card.image_approval")}
                </span>
                <span
                  className="atelier-sm font-medium"
                  style={{
                    color: detailSetFinalized ? "var(--pass)" : "var(--accent)",
                  }}
                >
                  {detailSetFinalized
                    ? t("catalog.approvedBadge")
                    : t("catalog.manualBadge")}
                </span>
              </button>
            </div>
          </motion.aside>
        ) : null}
      </AnimatePresence>

      {/* Infinite Canvas */}
      <InfiniteCanvas
        nodes={nodes}
        focusedNodeId={focusedNodeId}
        gates={gates}
        humanApproved={detailSetFinalized}
        camera={camera}
        onCameraChange={setCamera}
        onNodeMove={(id, x, y) => {
          setNodes((prev) =>
            prev.map((n) => (n.id === id ? { ...n, x, y } : n)),
          );
        }}
        onFocusNode={(id) => {
          const node = nodes.find((item) => item.id === id);
          if (id !== focusedNodeId && node && node.kind !== "source_board") {
            trackWorkspace("card_opened", garment.id, undefined, { cardKind: node.kind, gateKey: node.gate });
          }
          setFocusedNodeId(id);
        }}
        onFitView={() => setCamera(centerCameraForNodes(nodes))}
        renderNode={(node, dragHandleProps) => {
          const confirm = (patch: Partial<GarmentPackage>, label: string) => {
            const kind = node.kind;
            if (kind !== "source_board" && kind !== "image_approval" && kind !== "ready_seal") {
              handleConfirmPatch(patch, label, kind);
            }
          };
          const hintProps = {
            optionHints,
            showHints,
            isEvaluatingHints,
          };
          switch (node.kind) {
            case "source_board":
              return (
                <SourcePinboardNode
                  garment={garment}
                  gates={gates}
                  evaluation={evaluation}
                  isEvaluating={isEvaluating}
                  activeGate={activeGate}
                  dragHandleProps={dragHandleProps}
                  onSelectGate={(gate) =>
                    spawnOrFocusElement(GATE_TO_ELEMENT[gate], provider, true)
                  }
                  onSelectPreset={(preset) => {
                    const spot = (garment.specBlindSpots ?? []).find((s) =>
                      garment.pins.some(
                        (p) => p.id === s.pinId && p.preset === preset,
                      ),
                    );
                    if (spot) {
                      loadBlindSpotCandidates(spot);
                      return;
                    }
                    spawnOrFocusElement(preset, provider, true);
                  }}
                  onAddPin={(pin) => {
                    trackWorkspace("photo_pin_added", garment.id, undefined, { gateKey: pin.gate, cardKind: pin.preset });
                    const updated: GarmentPackage = {
                      ...garment,
                      pins: [...garment.pins, pin],
                    };
                    setGarment(updated);
                    syncCustomProject(updated);
                    markDetailBatchStale();
                    invalidateHandoffMachine();
                    setStatusNotice({
                      key: "status.pinAdded",
                      params: { label: pin.label },
                    });
                    if (pin.preset) {
                      spawnOrFocusElement(pin.preset, provider, true);
                    }
                  }}
                  onUploadPhoto={handleUploadPhoto}
                  onUploadDxf={(file) => void handleUploadDxf(file)}
                  onExpandReview={() =>
                    dispatchChrome({ type: "OPEN_REVIEW_PANEL" })
                  }
                  onRunCheck={() =>
                    void runEvaluation(garment, provider, undefined, undefined, true)
                  }
                />
              );
            case "view_pair":
              return (
                <ViewPairNode
                  garment={garment}
                  probability={gates.views}
                  dragHandleProps={dragHandleProps}
                  sampleBackAsset={currentPreset.backAsset}
                  onUploadPhoto={handleUploadPhoto}
                  onConfirm={confirm}
                  onRequestMissingBackImage={() =>
                    openImageApproval(
                      garment.backImage ? "final_handoff" : "missing_view",
                      garment.backImage ? "final_signoff" : "missing_back",
                    )
                  }
                  {...hintProps}
                />
              );
            case "color_sampling":
              return (
                <ColorSamplingNode
                  garment={garment}
                  probability={gates.color}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "silhouette_stage":
              return (
                <SilhouetteStageNode
                  garment={garment}
                  probability={gates.silhouette}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "hem_occlusion":
              return (
                <HemOcclusionNode
                  garment={garment}
                  probability={gates.silhouette}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "sleeve_armhole":
              return (
                <SleeveArmholeNode
                  garment={garment}
                  probability={gates.sleeve}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "surface_splicing":
              return (
                <SurfaceSplicingNode
                  garment={garment}
                  probability={gates.fabric}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "strap_shoulder":
              return (
                <StrapShoulderNode
                  garment={garment}
                  probability={gates.trim}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "corset_shaping":
              return (
                <CorsetShapingNode
                  garment={garment}
                  probability={gates.silhouette}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "ruching_pleats":
              return (
                <RuchingPleatsNode
                  garment={garment}
                  probability={gates.trim}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "fabric_drape":
              return (
                <FabricDrapeNode
                  garment={garment}
                  probability={gates.fabric}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "closure_studio":
              return (
                <ClosureStudioNode
                  garment={garment}
                  probability={gates.closure}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "landmark_pins":
              return (
                <LandmarkPinsNode
                  garment={garment}
                  probability={gates.trim}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                  {...hintProps}
                />
              );
            case "dxf_frame":
              return (
                <DxfPatternNode
                  garment={garment}
                  probability={gates.pattern}
                  dragHandleProps={dragHandleProps}
                  onUploadDxf={(file) => void handleUploadDxf(file)}
                  onConfirm={confirm}
                />
              );
            case "image_approval":
              return (
                <ImageApprovalNode
                  key={garment.id}
                  garment={garment}
                  passedCount={passedCount}
                  approvalState={approvalMachine}
                  detailBatch={detailBatch}
                  plannedBatchCount={plannedBatchCount}
                  hintReason={imageHint?.kind ?? null}
                  dragHandleProps={dragHandleProps}
                  onSelectGroup={(group, firstPreset) =>
                    dispatchApproval({
                      type: "SELECT_GROUP",
                      group,
                      firstPreset,
                    })
                  }
                  onSelectPreset={(preset) => {
                    const spot = (garment.specBlindSpots ?? []).find(
                      (s) => s.presetId === preset,
                    );
                    if (spot) {
                      loadBlindSpotCandidates(spot);
                      return;
                    }
                    dispatchApproval({ type: "SELECT_PRESET", preset });
                  }}
                  onSelectBlindSpot={(spot) => loadBlindSpotCandidates(spot)}
                  onSelectCandidate={(candidateId) =>
                    dispatchApproval({ type: "SELECT_CANDIDATE", candidateId })
                  }
                  onSetViewMode={(viewMode) =>
                    dispatchApproval({ type: "SET_VIEW_MODE", viewMode })
                  }
                  onGenerate={(preset, note, candidateCount) =>
                    void handleGenerateApprovalImage(preset, note, candidateCount)
                  }
                  onApprove={handleApproveVisual}
                  onRejectAndRegenerate={handleRejectAndRegenerate}
                  onStartBatchGeneration={(note) =>
                    void runBatchDetailGeneration(garment, {
                      autoTriggered: false,
                      revisionNote: note,
                    })
                  }
                  onRegenBatchSlot={(slotId, candidateCount, note) =>
                    void handleRegenBatchSlot(slotId, candidateCount, note)
                  }
                  onSelectBatchSlot={(slotId) =>
                    dispatchDetailBatch({ type: "SELECT_SLOT", slotId })
                  }
                  onSelectBatchCandidate={(slotId, candidateId) =>
                    dispatchDetailBatch({
                      type: "SELECT_SLOT_CANDIDATE",
                      slotId,
                      candidateId,
                    })
                  }
                  onToggleBatchInclude={(slotId) =>
                    dispatchDetailBatch({ type: "TOGGLE_SLOT_INCLUDE", slotId })
                  }
                  onFinalizeBatch={handleFinalizeBatch}
                  onOpenReadySeal={() =>
                    spawnOrFocusElement("ready_seal", provider, true)
                  }
                  onExportReviewSheet={handleExportReviewSheet}
                />
              );
            case "ready_seal":
              return (
                <ReadySealNode
                  garment={garment}
                  evaluation={evaluation}
                  handoffPack={handoffPack}
                  isPackingHandoff={isPackingHandoff}
                  isBatchGenerating={isDetailBatchBusy(detailBatch)}
                  batchProgress={{
                    done: detailBatchProgress.done,
                    total: detailBatchProgress.total || plannedBatchCount,
                  }}
                  batchStaleAfterEdit={detailBatch.staleAfterEdit}
                  dragHandleProps={dragHandleProps}
                  onExportZipPack={() => void handleBuildHandoffPack("zip")}
                  onOpenGallery={() => void handleBuildHandoffPack("gallery")}
                  onOpenImageApproval={() =>
                    spawnOrFocusElement("image_approval", provider, true)
                  }
                  onTriggerBatchGenerate={() =>
                    void runBatchDetailGeneration(garment, {
                      autoTriggered: false,
                    })
                  }
                />
              );
          }
        }}
      />

      {/* Nike Builder Tray + Gumloop Ask AI + Guided Tour Popover */}
      <BuilderTrayDock
        activePreset={activePreset}
        presetOrder={PRESET_ORDER}
        presetLabels={presetLabels}
        garment={garment}
        passedCount={passedCount}
        isEvaluating={isEvaluating}
        evaluation={evaluation}
        statusLine={statusLine}
        errorLine={errorLine}
        nextElement={evaluation?.nextElement ?? "view_pair"}
        desktopTrayPhase={chromeMachine.desktopTrayPhase}
        aiStripPhase={chromeMachine.aiStripPhase}
        tourPhase={chromeMachine.tourPhase}
        imageHint={imageHint ? { kind: imageHint.kind, label: imageHint.label } : null}
        onOpenImageHint={() => {
          if (imageHint) {
            openImageApproval(imageHint.group, imageHint.preset);
          }
        }}
        onToggleTrayCollapse={() =>
          dispatchChrome({ type: "TOGGLE_TRAY_COLLAPSE" })
        }
        onToggleAiStrip={() => dispatchChrome({ type: "TOGGLE_AI_STRIP" })}
        onTourNext={() => dispatchChrome({ type: "TOUR_NEXT" })}
        onTourDismiss={() => dispatchChrome({ type: "TOUR_DISMISS" })}
        onStepPreset={(nextPreset) => {
          setActivePreset(nextPreset);
          spawnOrFocusElement(nextPreset, provider, true);
        }}
        onOpenCatalog={() => dispatchChrome({ type: "TOGGLE_CATALOG" })}
        onQuickPatch={(patch, label) => handleConfirmPatch(patch, label, activePreset)}
        onSend={handleTalkSend}
        onAttachFile={handleAttachFile}
        onPickPreset={(preset) => {
          trackWorkspace("disambiguation_picked", garment.id, undefined, { cardKind: preset, gateKey: ELEMENT_LAYOUT[preset].gate });
          spawnOrFocusElement(preset, provider, true);
        }}
      />

      {/* Click-to-Expand Multimodal Luna Decisions Review Panel */}
      <LunaReviewPanel
        open={reviewPanelOpen}
        garment={garment}
        gates={gates}
        evaluation={evaluation}
        isEvaluating={isEvaluating}
        onClose={() => dispatchChrome({ type: "CLOSE_OVERLAY" })}
        onRunReview={() =>
          void runEvaluation(garment, provider, undefined, undefined, true)
        }
        onSendRevision={(message) => handleTalkSend(message)}
        onJumpToGate={(gate) => {
          dispatchChrome({ type: "CLOSE_OVERLAY" });
          spawnOrFocusElement(GATE_TO_ELEMENT[gate], provider, true);
        }}
        onUploadPhoto={handleUploadPhoto}
        onUploadDxf={(file) => void handleUploadDxf(file)}
      />

      {/* Full-Canvas File Drop Curtain */}
      {isDraggingFile ? (
        <div className="pointer-events-none fixed inset-4 z-40 flex items-center justify-center rounded-3xl border-2 border-dashed border-[var(--accent)] bg-[var(--bg-canvas)]/88 backdrop-blur-sm">
          <p className="atelier-heading text-[var(--ink)]">
            {t("drop.curtain")}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default App;
