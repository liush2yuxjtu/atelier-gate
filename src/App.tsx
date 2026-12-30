import { Check, GitBranch, Globe, Loader2, Maximize2, Menu, PanelBottom, Plus, RotateCcw, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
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
  DraftHoldModal,
  Fit3DRepairStage,
  type WorkspaceAct,
} from "./components/workspace/UnifiedStagePanels";
import {
  buildDetailBatchPlan,
  computeGarmentDetailSignature,
  getClosureMacroPreset,
  hasFinalizedDetailSet,
} from "./lib/detailBatchPlan";
import {
  generateInstantMockApprovalPlates,
  isDevDxSurface,
  persistMockImagesEnabled,
  readInitialMockImagesEnabled,
} from "./lib/devMockups";
import {
  parseDxfText,
  renderDxfToPngDataUrl,
  sampleDominantGarmentColor,
} from "./lib/dxf";
import { findCompanyFabric, toFabricSelection } from "./lib/fabricCatalog";
import { getGarmentSpec } from "./lib/garmentSpec";
import { withPatternReferences, savePatternReferences } from "./lib/patternReferences";
import { useI18n, type MessageKey } from "./lib/i18n";
import { enMessages } from "./lib/i18n/locales/en";
import { zhCNMessages } from "./lib/i18n/locales/zh-CN";
import {
  FRONTEND_STATE_MACHINES,
  TOTAL_GATES,
  buildPresetBlindSpotSlots,
  computeVisualApprovalHint,
  countPassedGates,
  createInitialWorkspaceChromeState,
  getDetailBatchProgress,
  isApprovalBusy,
  isDetailBatchBusy,
  resolveEvaluationTarget,
  workspaceChromeTransition,
  type DetailBatchMachineEvent,
  type EvaluationMachineEvent,
  type HandoffPackMachineEvent,
  type VisualApprovalMachineEvent,
} from "./lib/machines";
import { SAMPLE_PRESETS, type SamplePreset } from "./lib/samples";
import { getTelemetryHeaders, trackWorkspace } from "./lib/telemetry";
import {
  createInitialWorkspaceThreadsStore,
  createWorkspaceThreadState,
  getQuietMultiThreadSurface,
  getThreadActivitySummary,
  workspaceThreadsReducer,
  type StatusNotice,
  type WorkspaceThreadsAction,
} from "./lib/workspaceThreads";
import type {
  ApprovalArtifact,
  ApprovalGroup,
  ApprovalPresetId,
  AvatarStandardChoice,
  CanvasNode,
  ElementKind,
  EvaluationResponse,
  FixedPresetKind,
  GarmentMeasurements,
  GarmentPackage,
  GarmentSpecV2,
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
  { kind: "hem_occlusion", labelKey: "card.hem_occlusion", gate: "silhouette", jevSharePct: 13.9, jevConf: 0.94, x: 1060, y: 910, width: 430 },
  { kind: "dxf_frame", labelKey: "card.dxf_frame", gate: "pattern", jevSharePct: 12.3, jevConf: 0.90, x: 1060, y: 220, width: 450 },
  { kind: "sleeve_armhole", labelKey: "card.sleeve_armhole", gate: "sleeve", jevSharePct: 10.7, jevConf: 0.93, x: -490, y: 680, width: 430 },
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

function patternUploadStatus(garment: GarmentPackage): Partial<GarmentPackage> {
  const spec = garment.garmentSpec;
  if (!spec) return { patternConfirmed: true };
  return {
    patternConfirmed: false,
    garmentSpec: {
      ...spec,
      measurements: { ...spec.measurements, source: "designer_estimate", locked: false },
    },
  };
}

function nodeHeightEstimate(kind: ElementKind): number {
  if (kind === "source_board") return 910;
  if (kind === "image_approval") return 690;
  if (kind === "ready_seal") return 1080;
  if (kind === "view_pair") return 500;
  if (kind === "dxf_frame") return 645;
  if (kind === "fabric_drape") return 700;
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

type ReadingMode = "normal" | "large";

function readInitialReadingMode(): ReadingMode {
  if (typeof window === "undefined") return "normal";
  try {
    return window.localStorage.getItem("ag_reading_mode") === "large"
      ? "large"
      : "normal";
  } catch {
    return "normal";
  }
}

function centerCameraForNodes(
  nodes: CanvasNode[],
  readingMode: ReadingMode = "normal",
): CameraState {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
  const vh = typeof window !== "undefined" ? window.innerHeight : 900;
  const hasReadySeal = nodes.some((n) => n.kind === "ready_seal");
  const topReserve = vw < 640 ? 132 : 148;
  const bottomReserve = vw < 768 ? 200 : hasReadySeal ? 142 : 128;
  const sideReserve = vw < 640 ? 16 : vw < 1024 ? 32 : 76;
  const availW = Math.max(240, vw - sideReserve * 2);
  const availH = Math.max(240, vh - topReserve - bottomReserve);

  if (nodes.length === 1) {
    const solo = nodes[0];
    const soloH = nodeHeightEstimate(solo.kind);
    const minReadable =
      readingMode === "large"
        ? vw < 640
          ? 0.78
          : 1.0
        : vw < 640
          ? 0.72
          : vw < 1024
            ? 0.8
            : 0.86;
    const maxReadable = readingMode === "large" ? 1.08 : 1.0;
    const fitted = Math.min(availW / solo.width, availH / Math.min(soloH, 680));
    const effectiveMin = vw < 640 ? Math.min(minReadable, availW / (solo.width + 16)) : minReadable;
    const scale = Math.min(maxReadable, Math.max(0.45, Math.max(effectiveMin, fitted)));
    const cx = solo.x + solo.width / 2;
    const scaledH = soloH * scale;
    const y =
      scaledH > availH
        ? Math.round(topReserve + 18 - solo.y * scale)
        : Math.round(topReserve + availH / 2 - (solo.y + soloH / 2) * scale);
    return {
      scale,
      x: Math.round(vw / 2 - cx * scale),
      y,
    };
  }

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
  const minScale =
    readingMode === "large"
      ? vw < 640
        ? 0.62
        : 0.8
      : vw < 640
        ? 0.52
        : vw < 1024
          ? 0.62
          : 0.72;
  const maxScale = readingMode === "large" ? 1.08 : 1.0;
  const scale = Math.min(
    maxScale,
    Math.max(minScale, Math.min(availW / (maxX - minX), availH / (maxY - minY))),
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

function focusCameraOnNode(
  nodes: CanvasNode[],
  targetId: string,
  readingMode: ReadingMode = "normal",
): CameraState {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
  const vh = typeof window !== "undefined" ? window.innerHeight : 900;
  const target =
    nodes.find((n) => n.id === targetId || n.kind === targetId) ??
    nodes[nodes.length - 1];
  if (!target) return centerCameraForNodes(nodes, readingMode);

  const topReserve = vw < 640 ? 132 : 148;
  const bottomReserve = vw < 768 ? 196 : 132;
  const sideReserve = vw < 640 ? 18 : vw < 1024 ? 36 : 76;
  const availW = Math.max(240, vw - sideReserve * 2);
  const availH = Math.max(240, vh - topReserve - bottomReserve);

  const pairFloor = readingMode === "large" ? 0.94 : 0.82;
  if (nodes.length === 2) {
    const minX = Math.min(nodes[0].x, nodes[1].x);
    const maxX = Math.max(nodes[0].x + nodes[0].width, nodes[1].x + nodes[1].width);
    const minY = Math.min(nodes[0].y, nodes[1].y);
    const maxY = Math.max(
      nodes[0].y + Math.min(nodeHeightEstimate(nodes[0].kind), 680),
      nodes[1].y + Math.min(nodeHeightEstimate(nodes[1].kind), 680),
    );
    const pairFit = Math.min(availW / (maxX - minX), availH / (maxY - minY));
    if (pairFit >= pairFloor) {
      const scale = Math.min(readingMode === "large" ? 1.06 : 0.98, pairFit);
      const cx = (minX + maxX) / 2;
      const y = Math.round(topReserve + 22 - minY * scale);
      return {
        scale,
        x: Math.round(vw / 2 - cx * scale),
        y,
      };
    }
  }

  const targetH = nodeHeightEstimate(target.kind);
  const desiredMin =
    readingMode === "large"
      ? vw < 640
        ? 0.8
        : 1.0
      : vw < 640
        ? 0.74
        : vw < 1024
          ? 0.84
          : 0.92;
  const desiredMax = readingMode === "large" ? 1.08 : 1.0;
  const widthScale = availW / (target.width + 24);
  const scale =
    vw < 640
      ? Math.min(desiredMax, Math.max(0.45, Math.min(widthScale, desiredMax)))
      : Math.min(
          desiredMax,
          Math.max(Math.min(desiredMin, widthScale), Math.min(widthScale, desiredMax)),
        );
  const cx = target.x + target.width / 2;
  const scaledH = targetH * scale;
  const y =
    scaledH > availH
      ? Math.round(topReserve + 20 - target.y * scale)
      : Math.round(topReserve + availH / 2 - (target.y + targetH / 2) * scale);
  return {
    scale,
    x: Math.round(vw / 2 - cx * scale),
    y,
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
  const workspaceHeaderRef = useRef<HTMLElement>(null);
  const initialSample = useMemo(resolveInitialSamplePreset, []);
  const [customProjects, setCustomProjects] = useState<SamplePreset[]>([]);
  const [resetNonce, setResetNonce] = useState<number>(0);
  const [threadPopoverOpen, setThreadPopoverOpen] = useState<boolean>(false);
  const [readingMode, setReadingMode] = useState<ReadingMode>(readInitialReadingMode);
  const [readerOpen, setReaderOpen] = useState<boolean>(false);
  const [workspaceAct, setWorkspaceAct] = useState<WorkspaceAct>("clarify");
  const [holdModalOpen, setHoldModalOpen] = useState<boolean>(false);
  const devDxAvailable = useMemo(isDevDxSurface, []);
  const [mockImagesEnabled, setMockImagesEnabled] = useState<boolean>(readInitialMockImagesEnabled);
  const [devDxMenuOpen, setDevDxMenuOpen] = useState<boolean>(false);
  const mockImagesRef = useRef<boolean>(mockImagesEnabled);
  mockImagesRef.current = mockImagesEnabled;
  const readingModeRef = useRef<ReadingMode>(readingMode);
  readingModeRef.current = readingMode;
  const uploadedBlobUrlsRef = useRef<Set<string>>(new Set());
  const imageGenAvailableRef = useRef<boolean>(true);
  const provider: ProviderId = "luna-decisions";

  useLayoutEffect(() => {
    const header = workspaceHeaderRef.current;
    const workspace = header?.parentElement;
    if (!header || !workspace) return;

    const updateHeaderHeight = () => {
      workspace.style.setProperty(
        "--workspace-header-height",
        `${header.getBoundingClientRect().height}px`,
      );
    };
    updateHeaderHeight();
    const observer = new ResizeObserver(updateHeaderHeight);
    observer.observe(header, { box: "border-box" });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/health", { headers: getTelemetryHeaders() })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && data.codexImageGenConfigured === false) {
          imageGenAvailableRef.current = false;
        }
      })
      .catch(() => {
        // Keep optimistic default when /api/health is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const urls = uploadedBlobUrlsRef.current;
    return () => {
      for (const u of urls) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // Ignore revoke errors during teardown
        }
      }
      urls.clear();
    };
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.readingMode = readingMode;
    }
    try {
      window.localStorage.setItem("ag_reading_mode", readingMode);
    } catch {
      // Ignore storage errors inside sandboxed iframes
    }
  }, [readingMode]);

  useEffect(() => {
    if (!readerOpen) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReaderOpen(false);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [readerOpen]);

  // Per-thread isolated state store: default flow stays calm and single-thread,
  // while switching projects or forking a direction keeps background image-gen alive.
  const [threadStore, setThreadStore] = useState(() => {
    const base = initialNodes();
    return createInitialWorkspaceThreadsStore(
      createWorkspaceThreadState({
        threadId: initialSample.id,
        basePresetId: initialSample.id,
        garment: withPatternReferences(initialSample.garment, initialSample.id),
        nodes: base,
        camera: centerCameraForNodes(base, readInitialReadingMode()),
      }),
    );
  });
  const threadStoreRef = useRef(threadStore);
  const dispatchThread = useCallback((action: WorkspaceThreadsAction) => {
    const previous = threadStoreRef.current;
    const next = workspaceThreadsReducer(previous, action);
    if (next !== previous) {
      threadStoreRef.current = next;
      setThreadStore(next);
    }
    return next;
  }, []);

  const activeThread =
    threadStore.threads[threadStore.activeThreadId] ??
    Object.values(threadStore.threads)[0];
  const presetId = activeThread.threadId;
  const garment = activeThread.garment;
  // Persist the readings before the updated result becomes visible.
  useLayoutEffect(() => {
    if (activeThread.threadId === activeThread.basePresetId) savePatternReferences(garment, presetId);
  }, [activeThread.basePresetId, activeThread.threadId, garment, presetId]);
  const nodes = activeThread.nodes;
  const focusedNodeId = activeThread.focusedNodeId;
  const camera = activeThread.camera;
  const statusNotice = activeThread.statusNotice;
  const activePreset = activeThread.activePreset;
  const optionHints = activeThread.optionHints;
  const isEvaluatingHints = activeThread.isEvaluatingHints;
  const evalMachine = activeThread.evalMachine;
  const approvalMachine = activeThread.approvalMachine;
  const detailBatch = activeThread.detailBatch;
  const handoffMachine = activeThread.handoffMachine;

  const [showHints, setShowHints] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem("atelier_luna_hints") !== "0";
    } catch {
      return true;
    }
  });
  const optionHintsCacheRef = useRef<Map<string, OptionHintMap>>(new Map());
  const specRechecks = useMemo(() => new Map<string, { timer: number; controller: AbortController }>(), []);
  useEffect(() => () => {
    for (const check of specRechecks.values()) {
      window.clearTimeout(check.timer);
      check.controller.abort();
    }
    specRechecks.clear();
  }, [specRechecks]);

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

  const [chromeMachine, dispatchChrome] = useReducer(
    workspaceChromeTransition,
    undefined,
    createInitialWorkspaceChromeState,
  );

  const setGarment = useCallback(
    (
      updater: GarmentPackage | ((prev: GarmentPackage) => GarmentPackage),
      threadId?: string,
      expectedRevision?: number,
    ) => {
      const target = threadId ?? threadStoreRef.current.activeThreadId;
      return dispatchThread({ type: "UPDATE_GARMENT", threadId: target, updater, expectedRevision }).threads[target]?.garment;
    },
    [dispatchThread],
  );
  const setNodes = useCallback(
    (updater: CanvasNode[] | ((prev: CanvasNode[]) => CanvasNode[])) => {
      dispatchThread({ type: "UPDATE_NODES", updater });
    },
    [dispatchThread],
  );
  const setCamera = useCallback(
    (updater: CameraState | ((prev: CameraState) => CameraState)) => {
      dispatchThread({ type: "SET_CAMERA", updater });
    },
    [dispatchThread],
  );
  const setFocusedNodeId = useCallback(
    (nodeId: string | null, threadId?: string) => {
      dispatchThread({ type: "SET_FOCUSED_NODE", threadId, nodeId });
    },
    [dispatchThread],
  );
  const setActivePreset = useCallback(
    (preset: FixedPresetKind, threadId?: string) => {
      dispatchThread({ type: "SET_ACTIVE_PRESET", threadId, preset });
    },
    [dispatchThread],
  );
  const setStatusNotice = useCallback(
    (notice: StatusNotice, threadId?: string) => {
      dispatchThread({ type: "SET_STATUS_NOTICE", threadId, notice });
    },
    [dispatchThread],
  );
  useEffect(() => {
    if (!devDxAvailable) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== "M" && event.key !== "m") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      setMockImagesEnabled((prev) => {
        const next = !prev;
        persistMockImagesEnabled(next);
        setStatusNotice({
          key: next ? "dx.mockActivated" : "dx.mockDisabled",
        });
        return next;
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [devDxAvailable, setStatusNotice]);
  const setOptionHints = useCallback(
    (hints: OptionHintMap, threadId?: string) => {
      dispatchThread({ type: "SET_OPTION_HINTS", threadId, hints });
    },
    [dispatchThread],
  );
  const setIsEvaluatingHints = useCallback(
    (value: boolean, threadId?: string) => {
      dispatchThread({ type: "SET_EVALUATING_HINTS", threadId, value });
    },
    [dispatchThread],
  );
  const dispatchEval = useCallback(
    (action: EvaluationMachineEvent, threadId?: string) => {
      const target = threadId ?? threadStoreRef.current.activeThreadId;
      return dispatchThread({ type: "DISPATCH_EVAL", threadId: target, action }).threads[target]?.evalMachine;
    },
    [dispatchThread],
  );
  const dispatchApproval = useCallback(
    (action: VisualApprovalMachineEvent, threadId?: string) => {
      const target = threadId ?? threadStoreRef.current.activeThreadId;
      return dispatchThread({ type: "DISPATCH_APPROVAL", threadId: target, action }).threads[target]?.approvalMachine;
    },
    [dispatchThread],
  );
  const dispatchDetailBatch = useCallback(
    (action: DetailBatchMachineEvent, threadId?: string) => {
      const target = threadId ?? threadStoreRef.current.activeThreadId;
      return dispatchThread({ type: "DISPATCH_DETAIL_BATCH", threadId: target, action }).threads[target]?.detailBatch;
    },
    [dispatchThread],
  );
  const dispatchHandoff = useCallback(
    (action: HandoffPackMachineEvent, threadId?: string) => {
      const target = threadId ?? threadStoreRef.current.activeThreadId;
      return dispatchThread({ type: "DISPATCH_HANDOFF", threadId: target, action }).threads[target]?.handoffMachine;
    },
    [dispatchThread],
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

  const invalidateHandoffMachine = useCallback(
    (threadId: string) => { dispatchHandoff({ type: "INVALIDATE" }, threadId); },
    [dispatchHandoff],
  );

  const previousLocaleRef = useRef(locale);
  useEffect(() => {
    if (previousLocaleRef.current === locale) return;
    previousLocaleRef.current = locale;
    for (const tid of threadStoreRef.current.order) {
      invalidateHandoffMachine(tid);
    }
  }, [invalidateHandoffMachine, locale]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let timer: number | null = null;
    const onResize = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const current =
          threadStoreRef.current.threads[threadStoreRef.current.activeThreadId];
        if (!current) return;
        dispatchThread({
          type: "SET_CAMERA",
          threadId: current.threadId,
          updater: centerCameraForNodes(current.nodes, readingModeRef.current),
        });
      }, 160);
    };
    window.addEventListener("resize", onResize);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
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

  const multiThreadSurface = useMemo(
    () => getQuietMultiThreadSurface(threadStore),
    [threadStore],
  );

  useEffect(() => {
    if (!multiThreadSurface.hasAnySurface) {
      setThreadPopoverOpen(false);
    }
  }, [multiThreadSurface.hasAnySurface]);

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
        threads: {
          activeThreadId: threadStoreRef.current.activeThreadId,
          order: threadStoreRef.current.order,
          backgroundRunningCount: multiThreadSurface.backgroundRunning.length,
          backgroundUnreadCount: multiThreadSurface.backgroundUnread.length,
          siblingDirectionCount: multiThreadSurface.siblingDirections.length,
          byId: Object.fromEntries(
            Object.entries(threadStoreRef.current.threads).map(([tid, th]) => [
              tid,
              {
                basePresetId: th.basePresetId,
                forkLetter: th.forkLetter,
                evalPhase: th.evalMachine.phase,
                approvalPhase: th.approvalMachine.phase,
                batchPhase: th.detailBatch.phase,
                batchReady: th.detailBatch.slots.filter((s) => s.status === "ready").length,
                batchTotal: th.detailBatch.slots.length,
                hasUnreadCompletion: th.hasUnreadCompletion,
              },
            ]),
          ),
        },
      }),
    };
  }, [
    evalMachine,
    approvalMachine,
    detailBatch,
    handoffMachine,
    chromeMachine,
    multiThreadSurface,
  ]);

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
      projectId?: string,
      trackOpen = true,
    ) => {
      const targetThreadId = projectId ?? threadStoreRef.current.activeThreadId;
      if (kind === "ready_seal" &&
          threadStoreRef.current.threads[targetThreadId]?.evalMachine.passedCount !== TOTAL_GATES) return;
      const spec = ELEMENT_LAYOUT[kind];
      if (trackOpen) {
        trackWorkspace("card_opened", targetThreadId, undefined, {
          cardKind: kind,
          gateKey: spec.gate,
        });
      }
      dispatchThread({
        type: "UPDATE_NODES",
        threadId: targetThreadId,
        updater: (prev) => {
          const exists = prev.find((n) => n.kind === kind);
          return exists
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
        },
        computeCamera: autoFrame
          ? (nextNodes) =>
              focusCameraOnNode(nextNodes, kind, readingModeRef.current)
          : undefined,
      });
      setFocusedNodeId(kind, targetThreadId);
      if (kind !== "ready_seal" && kind !== "image_approval") {
        setActivePreset(kind, targetThreadId);
      }
    },
    [dispatchThread, setActivePreset, setFocusedNodeId],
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
      if (mockImagesRef.current) {
        const matchedPreset =
          SAMPLE_PRESETS.find((p) => p.id === targetGarment.id) ?? null;
        return generateInstantMockApprovalPlates({
          targetGarment,
          presetId: targetPreset,
          sampleBackAsset: matchedPreset?.backAsset ?? null,
          revisionNote,
          candidateCount,
          locale,
          slotTitle,
          slotTitleEn,
        });
      }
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
      requestedGarment: GarmentPackage,
      options: { autoTriggered: boolean; revisionNote?: string },
    ) => {
      const targetThreadId = requestedGarment.id;
      const targetGarment = threadStoreRef.current.threads[targetThreadId]?.garment;
      if (!targetGarment) return;
      const plan = buildDetailBatchPlan(targetGarment);
      if (plan.length === 0) return;
      const detailSignature = computeGarmentDetailSignature(targetGarment);
      const batch = dispatchDetailBatch(
        {
          type: "START_BATCH",
          detailSignature,
          plan,
          autoTriggered: options.autoTriggered,
        },
        targetThreadId,
      );
      const seq = batch?.activeSeq;
      if (seq == null) return;
      spawnOrFocusElement("image_approval", provider, true, targetThreadId, false);
      setStatusNotice(
        {
          key: options.autoTriggered
            ? "status.batchAutoStarted"
            : "status.batchManualStarted",
          params: { total: plan.length },
        },
        targetThreadId,
      );

      const [frontImageDataUrl, backImageDataUrl] = await Promise.all([
        targetGarment.frontImage
          ? blobUrlToDataUrl(targetGarment.frontImage)
          : Promise.resolve(null),
        targetGarment.backImage
          ? blobUrlToDataUrl(targetGarment.backImage)
          : Promise.resolve(null),
      ]);
      if (seq !== threadStoreRef.current.threads[targetThreadId]?.detailBatch.activeSeq) return;

      const userNote = (options.revisionNote || "").trim();
      let nextIndex = 0;
      let doneCount = 0;
      let readyCount = 0;
      const concurrency = Math.min(3, plan.length);

      const worker = async () => {
        while (nextIndex < plan.length) {
          if (seq !== threadStoreRef.current.threads[targetThreadId]?.detailBatch.activeSeq) return;
          const slot = plan[nextIndex++];
          const combinedNote = userNote
            ? `${slot.detailHintEn} Additional designer note: ${userNote}`
            : slot.detailHintEn;
          trackWorkspace("approval_image_requested", targetThreadId, {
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
            if (seq !== threadStoreRef.current.threads[targetThreadId]?.detailBatch.activeSeq) return;
            readyCount += 1;
            doneCount += 1;
            dispatchDetailBatch(
              {
                type: "PLATE_SUCCEED",
                seq,
                slotId: slot.id,
                artifact: generatedCandidates[0],
                candidates: generatedCandidates,
              },
              targetThreadId,
            );
            if (doneCount < plan.length) {
              setStatusNotice(
                {
                  key: "status.batchProgress",
                  params: { done: doneCount, total: plan.length },
                },
                targetThreadId,
              );
            }
          } catch (err) {
            if (seq !== threadStoreRef.current.threads[targetThreadId]?.detailBatch.activeSeq) return;
            doneCount += 1;
            dispatchDetailBatch(
              {
                type: "PLATE_FAIL",
                seq,
                slotId: slot.id,
                error:
                  err instanceof Error
                    ? err.message
                    : t("error.approvalGenFailed"),
              },
              targetThreadId,
            );
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      if (seq !== threadStoreRef.current.threads[targetThreadId]?.detailBatch.batchSeq) return;

      if (readyCount > 0) {
        setStatusNotice(
          {
            key: "status.batchReadyReview",
            params: { ready: readyCount, total: plan.length },
          },
          targetThreadId,
        );
      } else {
        setStatusNotice({ key: "status.batchFailed" }, targetThreadId);
      }
    },
    [
      dispatchDetailBatch,
      provider,
      requestApprovalPlate,
      setStatusNotice,
      spawnOrFocusElement,
      t,
    ],
  );

  const syncCustomProject = useCallback(
    (snapshot: GarmentPackage) => {
      const thread = threadStoreRef.current.threads[snapshot.id];
      const updated = thread?.garment ?? snapshot;
      setCustomProjects((prev) =>
        prev.map((p) => {
          if (p.id !== updated.id) return p;
          const isFork = Boolean(thread?.forkLetter);
          return {
            ...p,
            shortLabel: isFork
              ? p.shortLabel
              : t("project.customShortLabel", {
                  title: updated.title,
                }),
            garment: updated,
          };
        }),
      );
    },
    [t],
  );

  const runEvaluation = useCallback(
    async (
      requestedGarment: GarmentPackage,
      targetProvider: ProviderId,
      message?: string,
      triggerLabel?: string,
      forceRefreshHints = false,
      specSignal?: AbortSignal,
      keepFocus = false,
    ) => {
      const targetThreadId = requestedGarment.id;
      const pendingCheck = specRechecks.get(targetThreadId);
      if (pendingCheck && pendingCheck.controller.signal !== specSignal) {
        window.clearTimeout(pendingCheck.timer);
        pendingCheck.controller.abort();
        specRechecks.delete(targetThreadId);
      }
      if (specSignal?.aborted) return;
      const targetGarment = threadStoreRef.current.threads[targetThreadId]?.garment;
      if (!targetGarment) return;
      const seq = dispatchEval({ type: "START" }, targetThreadId)?.activeSeq;
      if (seq == null) return;
      trackWorkspace("eval_started", targetThreadId);

      const photosKey = `${targetGarment.frontImage || ""}|${targetGarment.backImage || ""}`;
      const topology = targetGarment.garmentSpec?.topology;
      const visionKey = topology ? `${photosKey}|${JSON.stringify(topology)}` : photosKey;
      const cachedHints = !forceRefreshHints
        ? optionHintsCacheRef.current.get(visionKey)
        : undefined;
      const shouldRequestHints =
        Boolean(targetGarment.frontImage || targetGarment.backImage) &&
        !cachedHints;
      if (shouldRequestHints && !specSignal) {
        setIsEvaluatingHints(true, targetThreadId);
      } else if (cachedHints) {
        setOptionHints(cachedHints, targetThreadId);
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
          signal: specSignal,
          headers: { "Content-Type": "application/json", ...getTelemetryHeaders() },
          body: JSON.stringify({
            provider: targetProvider,
            garment: payloadGarment,
            frontImageDataUrl: frontImageDataUrl || undefined,
            backImageDataUrl: backImageDataUrl || undefined,
            dxfImageDataUrl: dxfImageDataUrl || undefined,
            message: message || "",
            includeOptionHints: shouldRequestHints,
            locale,
          }),
        });

        const data = (await response.json()) as EvaluationResponse & {
          error?: string;
        };
        if (!response.ok) {
          throw new Error(data.error || `HTTP ${response.status}`);
        }
        if (specSignal?.aborted || seq !== threadStoreRef.current.threads[targetThreadId]?.evalMachine.activeSeq) return;

        if (shouldRequestHints) {
          const freshHints = data.optionHints ?? {};
          if (Object.keys(freshHints).length > 0) {
            optionHintsCacheRef.current.set(visionKey, freshHints);
          }
          setOptionHints(freshHints, targetThreadId);
          setIsEvaluatingHints(false, targetThreadId);
        } else if (cachedHints) {
          setOptionHints(cachedHints, targetThreadId);
        }

        const hadMessage = Boolean(message);
        dispatchEval({ type: "SUCCEED", seq, response: data, hadMessage }, targetThreadId);
        const threadAfterEvaluation = threadStoreRef.current.threads[targetThreadId];
        if (!threadAfterEvaluation || threadAfterEvaluation.evalMachine.evaluation !== data) return;
        const effectiveGarment = threadAfterEvaluation.garment;
        if (data.intentPatch && Object.keys(data.intentPatch).length > 0) syncCustomProject(effectiveGarment);
        const passed = countPassedGates(data.gates);
        const prior = gateMilestones.current.get(targetThreadId) ?? 0;
        if (passed > prior) {
          if (passed === TOTAL_GATES || (passed >= 4 && prior < 4)) {
            trackWorkspace("gate_milestone_reached", targetThreadId, { gatesPassed: passed });
          }
          gateMilestones.current.set(targetThreadId, passed);
        }

        if (specSignal) return;
        if (keepFocus) {
          if (triggerLabel) {
            setStatusNotice(
              {
                key: "status.withTrigger",
                params: { trigger: triggerLabel },
              },
              targetThreadId,
            );
          }
          return;
        }

        const { routingOutcome, targetElement: targetKind } =
          resolveEvaluationTarget(data, hadMessage);

        // Final step (8/8 passed): automatically run batch detail image generation
        // so all selected garment details are rendered and finalized into the image-set.
        if (routingOutcome === "ready_seal") {
          const currentBatch = threadAfterEvaluation.detailBatch;
          const sig = computeGarmentDetailSignature(effectiveGarment);
          const alreadyFinalized =
            hasFinalizedDetailSet(effectiveGarment) && !currentBatch.staleAfterEdit;

          if (!alreadyFinalized && currentBatch.phase === "idle") {
            const blindSpots = effectiveGarment.specBlindSpots ?? [];
            if (
              blindSpots.length > 0 &&
              sig === threadAfterEvaluation.initialPresetSignature
            ) {
              const presetSlots = buildPresetBlindSpotSlots(
                blindSpots,
                effectiveGarment.approvalGallery ?? [],
              );
              if (presetSlots.length > 0) {
                dispatchDetailBatch(
                  {
                    type: "LOAD_PRESET_BATCH",
                    detailSignature: sig,
                    slots: presetSlots,
                  },
                  targetThreadId,
                );
                setStatusNotice(
                  {
                    key: "status.batchReadyReview",
                    params: {
                      ready: presetSlots.length,
                      total: presetSlots.length,
                    },
                  },
                  targetThreadId,
                );
                spawnOrFocusElement("image_approval", targetProvider, true, targetThreadId);
                return;
              }
            }
            if (
              imageGenAvailableRef.current &&
              effectiveGarment.frontImage &&
              effectiveGarment.backImage
            ) {
              void runBatchDetailGeneration(effectiveGarment, {
                autoTriggered: true,
              });
              return;
            }
          } else if (
            currentBatch.phase === "generating" ||
            currentBatch.phase === "pending_review"
          ) {
            spawnOrFocusElement("image_approval", targetProvider, true, targetThreadId);
            return;
          }
        }

        if (routingOutcome === "split_disambiguation") {
          setStatusNotice(
            {
              key: "status.lowConfidence",
            },
            targetThreadId,
          );
        } else if (triggerLabel) {
          setStatusNotice(
            {
              key: "status.withTrigger",
              params: { trigger: triggerLabel },
            },
            targetThreadId,
          );
        } else {
          setStatusNotice(
            {
              kind: "eval_next",
              label: data.label,
              targetKind,
            },
            targetThreadId,
          );
        }
        spawnOrFocusElement(targetKind, targetProvider, true, targetThreadId);
      } catch {
        if (specSignal?.aborted || seq !== threadStoreRef.current.threads[targetThreadId]?.evalMachine.activeSeq) return;
        setIsEvaluatingHints(false, targetThreadId);
        dispatchEval(
          {
            type: "FAIL",
            seq,
            error: t("error.evalFailed"),
          },
          targetThreadId,
        );
      }
    },
    [
      dispatchDetailBatch,
      dispatchEval,
      locale,
      runBatchDetailGeneration,
      setIsEvaluatingHints,
      setOptionHints,
      setStatusNotice,
      spawnOrFocusElement,
      specRechecks,
      syncCustomProject,
      t,
    ],
  );

  useEffect(() => {
    const current = threadStoreRef.current.threads[presetId];
    if (!current || current.hasEvaluatedOnce || current.evalMachine.phase === "evaluating") return;
    if (!current.garment.frontImage && !current.garment.dxfPreview) {
      return;
    }
    void runEvaluation(current.garment, provider);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetId, provider, resetNonce]);

  const handleSelectPreset = useCallback(
    (nextId: string, reset = false) => {
      const found = allPresets.find((p) => p.id === nextId);
      const existingThread = threadStoreRef.current.threads[nextId];
      if (!found && !existingThread) return;

      trackWorkspace(reset ? "project_reset_canvas" : "project_preset_select", nextId);
      setThreadPopoverOpen(false);

      if (!reset) {
        // Non-blocking thread switch: preserves all in-flight image generations
        // and canvas state across every project and forked direction.
        dispatchThread({
          type: "SWITCH_OR_INIT",
          threadId: nextId,
          createIfMissing: () => {
            const sourceGarment = withPatternReferences(found!.garment, found!.id);
            const visionKey = `${sourceGarment.frontImage || ""}|${sourceGarment.backImage || ""}`;
            const base = initialNodes();
            return createWorkspaceThreadState({
              threadId: found!.id,
              basePresetId: found!.id,
              garment: sourceGarment,
              nodes: base,
              camera: centerCameraForNodes(base, readingModeRef.current),
              optionHints: optionHintsCacheRef.current.get(visionKey) ?? {},
              statusNotice:
                !sourceGarment.frontImage && !sourceGarment.dxfPreview
                  ? { key: "status.blankProject" }
                  : null,
            });
          },
        });
        return;
      }

      const basePresetId = existingThread?.basePresetId ?? found?.id ?? nextId;
      const baseTemplate =
        allPresets.find((p) => p.id === basePresetId) ?? found;
      const resetGarment = baseTemplate?.garment ?? existingThread!.garment;
      const visionKey = `${resetGarment.frontImage || ""}|${resetGarment.backImage || ""}`;
      optionHintsCacheRef.current.delete(visionKey);

      const base = initialNodes();
      dispatchThread({
        type: "RESET_THREAD",
        threadId: nextId,
        activate: true,
        freshThread: createWorkspaceThreadState({
          threadId: nextId,
          basePresetId,
          forkLetter: existingThread?.forkLetter ?? null,
          garment: resetGarment,
          nodes: base,
          camera: centerCameraForNodes(base, readingModeRef.current),
          statusNotice:
            !resetGarment.frontImage && !resetGarment.dxfPreview
              ? { key: "status.blankProject" }
              : null,
        }),
      });
      setResetNonce((n) => n + 1);
    },
    [allPresets, dispatchThread],
  );

  const handleForkDirection = useCallback(() => {
    const source = threadStoreRef.current.threads[threadStoreRef.current.activeThreadId];
    if (!source) return;
    const usedLetters = new Set(
      Object.values(threadStoreRef.current.threads)
        .filter((th) => th.basePresetId === source.basePresetId && th.forkLetter)
        .map((th) => th.forkLetter!),
    );
    const alphabet = "BCDEFGHIJKLMNOPQRSTUVWXYZ";
    let forkLetter = "B";
    for (const ch of alphabet) {
      if (!usedLetters.has(ch)) {
        forkLetter = ch;
        break;
      }
    }
    const forkThreadId = `${source.basePresetId}__dir-${forkLetter.toLowerCase()}-${Date.now()}`;
    const basePreset =
      allPresets.find((p) => p.id === source.basePresetId) ?? currentPreset;
    const baseShort = displayPresetShortLabel(basePreset);
    const forkPreset: SamplePreset = {
      id: forkThreadId,
      shortLabel: t("thread.directionSuffix", {
        title: baseShort,
        letter: forkLetter,
      }),
      backAsset: basePreset.backAsset,
      garment: { ...source.garment, id: forkThreadId },
    };
    setCustomProjects((prev) => [forkPreset, ...prev]);
    dispatchThread({
      type: "FORK_THREAD",
      sourceThreadId: source.threadId,
      forkThreadId,
      forkLetter,
      forkNotice: {
        key: "status.forkedDirection",
        params: { letter: forkLetter },
      },
    });
    setThreadPopoverOpen(false);
    trackWorkspace("project_create_new", forkThreadId);
  }, [allPresets, currentPreset, dispatchThread, displayPresetShortLabel, t]);

  const handleRemoveForkThread = useCallback(
    (forkThreadId: string) => {
      const target = threadStoreRef.current.threads[forkThreadId];
      if (!target || !target.forkLetter) return;
      setCustomProjects((prev) => prev.filter((p) => p.id !== forkThreadId));
      dispatchThread({
        type: "REMOVE_THREAD",
        threadId: forkThreadId,
        fallbackThreadId: target.basePresetId,
      });
    },
    [dispatchThread],
  );

  const handleCreateNewProject = useCallback(() => {
    const seq = customProjects.length + 1;
    const id = `custom-${Date.now()}`;
    trackWorkspace("project_create_new", id);
    setThreadPopoverOpen(false);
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
      garmentSpec: getGarmentSpec({ sizeBase: null }),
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
    const base = initialNodes();
    dispatchThread({
      type: "SWITCH_OR_INIT",
      threadId: id,
      createIfMissing: () =>
        createWorkspaceThreadState({
          threadId: id,
          basePresetId: id,
          garment: blankGarment,
          nodes: base,
          camera: centerCameraForNodes(base, readingModeRef.current),
          statusNotice: { key: "status.blankProject" },
        }),
    });
  }, [customProjects.length, t]);

  const handleConfirmPatch = useCallback(
    (
      patch: Partial<GarmentPackage>,
      triggerLabel: string,
      card: FixedPresetKind,
      keepFocus = false,
    ) => {
      const current = threadStoreRef.current.threads[garment.id]?.garment;
      if (!current) return;
      const updated = setGarment({ ...current, ...patch }, garment.id);
      if (!updated || updated === current) return;
      trackWorkspace("card_confirmed", garment.id, undefined, {
        cardKind: card, gateKey: ELEMENT_LAYOUT[card].gate,
      });
      syncCustomProject(updated);

      if (card === "fabric_drape" || (card === "dxf_frame" && patch.patternConfirmed === false)) {
        const pending = specRechecks.get(garment.id);
        if (pending) {
          window.clearTimeout(pending.timer);
          pending.controller.abort();
        }
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
          if (threadStoreRef.current.threads[garment.id]?.garment !== updated) {
            specRechecks.delete(garment.id);
            return;
          }
          void runEvaluation(updated, provider, undefined, triggerLabel, false, controller.signal, keepFocus).finally(() => {
            if (specRechecks.get(garment.id)?.controller === controller) specRechecks.delete(garment.id);
          });
        }, 280);
        specRechecks.set(garment.id, { timer, controller });
        return;
      }
      void runEvaluation(updated, provider, undefined, triggerLabel, false, undefined, keepFocus);
    },
    [garment.id, provider, runEvaluation, setGarment, specRechecks, syncCustomProject],
  );

  const updateMeasurementDraft = useCallback((measurements: GarmentMeasurements, avatarStandard: AvatarStandardChoice) => {
    const updated = setGarment((current) => {
      const spec = getGarmentSpec(current);
      if (spec.measurements.locked) return current;
      return {
        ...current,
        avatarStandard,
        garmentSpec: { ...spec, measurements },
        patternConfirmed: false,
      };
    }, garment.id);
    if (updated) syncCustomProject(updated);
  }, [garment.id, setGarment, syncCustomProject]);

  const handleUploadPhoto = useCallback(
    (side: "front" | "back", file: File) => {
      const url = URL.createObjectURL(file);
      uploadedBlobUrlsRef.current.add(url);
      const stem = file.name.replace(/\.[^.]+$/, "");
      const updated: GarmentPackage =
        side === "front"
          ? {
              ...garment,
              frontImage: url,
              viewsConfirmed: false,
              title: stem,
              subtitle: garment.dxfName
                ? t("project.localPhotoPlusDxf", { dxf: garment.dxfName })
                : t("project.localPhotoReview"),
            }
          : {
              ...garment,
              backImage: url,
              backImageSource: "real_photo",
              viewsConfirmed: Boolean(garment.frontImage),
              backNote: file.name,
            };
      trackWorkspace("asset_upload_photo", garment.id, { side });
      setGarment(updated);
      syncCustomProject(updated);
      void runEvaluation(
        updated,
        provider,
        undefined,
        side === "front"
          ? t("status.loadedFront", { name: file.name })
          : t("status.loadedBack", { name: file.name }),
      );
      if (side === "front" && !garment.colorConfirmed) {
        const targetThreadId = garment.id;
        void sampleDominantGarmentColor(url).then((sampled) => {
          if (!sampled) return;
          const before = threadStoreRef.current.threads[targetThreadId]?.garment;
          if (!before || before.frontImage !== url || before.colorConfirmed) return;
          const next = setGarment({
            ...before,
            baseColorHex: sampled.hex,
            baseColorName: t("project.autoSampledColor"),
          }, targetThreadId);
          if (!next || next === before) return;
          syncCustomProject(next);
          void runEvaluation(next, provider);
        });
      }
    },
    [
      garment,
      provider,
      runEvaluation,
      setGarment,
      syncCustomProject,
      t,
    ],
  );

  const handleUploadDxf = useCallback(
    async (file: File) => {
      const targetId = threadStoreRef.current.activeThreadId;
      const target = threadStoreRef.current.threads[targetId];
      const parsed = await file.text().then((text) => parseDxfText(file.name, text)).catch((error) => {
        if (threadStoreRef.current.threads[targetId]?.designRevision === target.designRevision) {
          setStatusNotice({ raw: String(error?.message ?? error) }, targetId);
        }
        return null;
      });
      const current = threadStoreRef.current.threads[targetId];
      if (!parsed || current?.designRevision !== target.designRevision) return;
      const old = current.garment;
      const updated = setGarment({
        ...old,
        title: old.frontImage && !isDefaultCustomTitle(old.title) ? old.title : file.name.replace(/\.[^.]+$/, ""),
        subtitle: old.frontImage
          ? t("project.localPhotoPlusDxf", { dxf: file.name })
          : t("project.localDxfReview", { count: parsed.entityCount }),
        dxfName: file.name,
        dxfEntityCount: parsed.entityCount,
        dxfPreview: parsed,
        sizeBase: old.sizeBase ?? "M / US 10",
        ...patternUploadStatus(old),
      }, targetId, target.designRevision);
      if (!updated || updated === old) return;
      trackWorkspace("asset_upload_dxf", targetId);
      syncCustomProject(updated);
      spawnOrFocusElement("dxf_frame", provider, true, targetId);
      void runEvaluation(updated, provider, undefined, t("status.loadedFile", { name: file.name }));
    },
    [provider, runEvaluation, setGarment, setStatusNotice, spawnOrFocusElement, syncCustomProject, t],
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

      const targetId = threadStoreRef.current.activeThreadId;
      const initial = threadStoreRef.current.threads[targetId];
      let parsed = null;
      if (dxfFile) {
        try {
          parsed = parseDxfText(dxfFile.name, await dxfFile.text());
        } catch (error) {
          if (threadStoreRef.current.threads[targetId]?.designRevision === initial.designRevision) {
            setStatusNotice({ raw: error instanceof Error ? error.message : String(error) }, targetId);
          }
          return;
        }
      }
      const target = threadStoreRef.current.threads[targetId];
      if (target?.designRevision !== initial.designRevision) return;
      let nextGarment: GarmentPackage = { ...target.garment };
      const notes: string[] = [];
      const photoSides: Array<"front" | "back"> = [];

      if (imageFiles.length > 0) {
        let idx = 0;
        if (!nextGarment.frontImage || imageFiles.length >= 2) {
          const frontFile = imageFiles[idx++];
          const frontUrl = URL.createObjectURL(frontFile);
          uploadedBlobUrlsRef.current.add(frontUrl);
          nextGarment = {
            ...nextGarment,
            frontImage: frontUrl,
            viewsConfirmed: false,
            title: frontFile.name.replace(/\.[^.]+$/, ""),
          };
          notes.push(t("status.frontItem", { name: frontFile.name }));
          photoSides.push("front");
        }
        if (idx < imageFiles.length) {
          const backFile = imageFiles[idx++];
          const backUrl = URL.createObjectURL(backFile);
          uploadedBlobUrlsRef.current.add(backUrl);
          nextGarment = {
            ...nextGarment,
            backImage: backUrl,
            backImageSource: "real_photo",
            viewsConfirmed: Boolean(nextGarment.frontImage),
            backNote: backFile.name,
          };
          notes.push(t("status.backItem", { name: backFile.name }));
          photoSides.push("back");
        }
      }

      if (dxfFile && parsed) {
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
          ...patternUploadStatus(nextGarment),
        };
        notes.push(dxfFile.name);
      }

      if (notes.length > 0) {
        for (const side of photoSides) trackWorkspace("asset_upload_photo", targetId, { side });
        if (dxfFile) trackWorkspace("asset_upload_dxf", targetId);
        const joined = notes.join(" + ");
        nextGarment = {
          ...nextGarment,
          subtitle: t("project.localLoaded", { items: joined }),
        };
        const updated = setGarment(nextGarment, targetId, initial.designRevision);
        if (!updated || updated === target.garment) return;
        syncCustomProject(updated);
        if (dxfFile) spawnOrFocusElement("dxf_frame", provider, true, targetId);
        void runEvaluation(
          updated,
          provider,
          undefined,
          t("status.droppedFiles", { items: joined }),
        );
      }
    },
    [
      garment,
      handleAttachFile,
      provider,
      runEvaluation,
      setGarment,
      setStatusNotice,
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
      const targetThreadId = threadStoreRef.current.activeThreadId;
      const thread = threadStoreRef.current.threads[targetThreadId];
      if (!thread) return;
      const targetGarment = thread.garment;
      const current = thread.approvalMachine;
      if (isApprovalBusy(current)) return;
      const request = { preset: targetPreset, note: revisionNote };
      const transition = dispatchApproval(isRejectRegen
        ? { type: "REJECT_AND_REGENERATE", ...request }
        : { type: "START_GENERATE", ...request }, targetThreadId);
      const seq = transition?.activeSeq;
      if (seq == null) return;
      if (isRejectRegen) {
        if (current.artifact) {
          trackWorkspace("approval_decision", targetThreadId, {
            approvalPreset: current.artifact.presetId,
            decision: "rejected",
          });
        }
        setGarment(
          (prev) =>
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
          targetThreadId,
        );
      }
      trackWorkspace("approval_image_requested", targetThreadId, {
        approvalPreset: targetPreset,
      });
      spawnOrFocusElement("image_approval", provider, true, targetThreadId, false);

      try {
        const [frontImageDataUrl, backImageDataUrl] = await Promise.all([
          targetGarment.frontImage
            ? blobUrlToDataUrl(targetGarment.frontImage)
            : Promise.resolve(null),
          targetGarment.backImage
            ? blobUrlToDataUrl(targetGarment.backImage)
            : Promise.resolve(null),
        ]);

        const returnedCandidates = await requestApprovalPlate({
          targetGarment,
          presetId: targetPreset,
          revisionNote,
          candidateCount,
          frontImageDataUrl,
          backImageDataUrl,
        });
        if (seq !== threadStoreRef.current.threads[targetThreadId]?.approvalMachine.activeSeq) return;

        const generated = dispatchApproval(
          {
            type: "GENERATE_SUCCEED",
            seq,
            artifact: returnedCandidates[0],
            candidates: returnedCandidates,
          },
          targetThreadId,
        );
        const primary = generated?.artifact;
        if (!primary) return;
        setGarment(
          (prev) => ({
            ...prev,
            approvalArtifact: { ...primary, status: "pending" },
          }),
          targetThreadId,
        );
        setStatusNotice(
          {
            key: "status.generatedPending",
            params: {
              focus:
                t(`approval.preset.${primary.presetId}` as MessageKey) ||
                primary.focusLabel,
            },
          },
          targetThreadId,
        );
      } catch (err) {
        if (seq !== threadStoreRef.current.threads[targetThreadId]?.approvalMachine.activeSeq) return;
        dispatchApproval(
          {
            type: "GENERATE_FAIL",
            seq,
            error:
              err instanceof Error
                ? err.message
                : t("error.approvalGenFailed"),
          },
          targetThreadId,
        );
      }
    },
    [
      dispatchApproval,
      provider,
      requestApprovalPlate,
      setGarment,
      setStatusNotice,
      spawnOrFocusElement,
      t,
    ],
  );

  const handleRegenBatchSlot = useCallback(
    async (slotId: string, candidateCount: 1 | 2, revisionNote = "") => {
      const targetThreadId = threadStoreRef.current.activeThreadId;
      const thread = threadStoreRef.current.threads[targetThreadId];
      if (!thread) return;
      const targetGarment = thread.garment;
      const currentBatch = thread.detailBatch;
      if (isDetailBatchBusy(currentBatch)) return;
      const targetSlot = currentBatch.slots.find((s) => s.id === slotId);
      if (!targetSlot) return;

      const seq = dispatchDetailBatch({ type: "START_SLOT_REGEN", slotId }, targetThreadId)?.activeSeq;
      if (seq == null) return;
      trackWorkspace("approval_image_requested", targetThreadId, {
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
        if (seq !== threadStoreRef.current.threads[targetThreadId]?.detailBatch.activeSeq) return;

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
        if (seq !== threadStoreRef.current.threads[targetThreadId]?.detailBatch.activeSeq) return;

        dispatchDetailBatch(
          {
            type: "PLATE_SUCCEED",
            seq,
            slotId,
            artifact: generatedCandidates[0],
            candidates: generatedCandidates,
          },
          targetThreadId,
        );
        const latestBatch =
          threadStoreRef.current.threads[targetThreadId]?.detailBatch ?? currentBatch;
        const nextReady = latestBatch.slots.filter(
          (s) => s.id === slotId || s.status === "ready",
        ).length;
        setStatusNotice(
          {
            key: "status.batchReadyReview",
            params: { ready: nextReady, total: latestBatch.slots.length },
          },
          targetThreadId,
        );
      } catch (err) {
        if (seq !== threadStoreRef.current.threads[targetThreadId]?.detailBatch.activeSeq) return;
        dispatchDetailBatch(
          {
            type: "PLATE_FAIL",
            seq,
            slotId,
            error:
              err instanceof Error
                ? err.message
                : t("error.approvalGenFailed"),
          },
          targetThreadId,
        );
      }
    },
    [dispatchDetailBatch, requestApprovalPlate, setStatusNotice, t],
  );

  const handleFinalizeBatch = useCallback(() => {
    const threadId = threadStoreRef.current.activeThreadId;
    const thread = threadStoreRef.current.threads[threadId];
    const currentBatch = thread.detailBatch;
    if (currentBatch.phase !== "pending_review" || currentBatch.activeSeq !== null) return;
    const includedReady = currentBatch.slots.filter(
      (s) => s.status === "ready" && s.included && Boolean(s.artifact),
    );
    if (includedReady.length === 0) return;

    const finalizedAt = Date.now();
    if (dispatchDetailBatch({ type: "FINALIZE_BATCH", finalizedAt }, threadId)?.phase !== "finalized") return;

    const approvedPlates: ApprovalArtifact[] = includedReady.map((slot) => ({
      ...slot.artifact!,
      status: "approved",
      approvedAt: finalizedAt,
    }));

    const updated: GarmentPackage = {
      ...thread.garment,
      humanApproved: true,
      approvalArtifact: approvedPlates[0],
      approvalGallery: approvedPlates,
    };
    setGarment(updated, threadId);
    syncCustomProject(updated);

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
  }, [dispatchDetailBatch, provider, setGarment, setStatusNotice, spawnOrFocusElement, syncCustomProject]);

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
    const threadId = threadStoreRef.current.activeThreadId;
    const thread = threadStoreRef.current.threads[threadId];
    const current = thread.approvalMachine;
    const garment = thread.garment;
    if (current.phase !== "pending_review" || !current.artifact) return;

    const approvedAt = Date.now();
    const art = current.artifact;
    if (dispatchApproval({ type: "APPROVE", approvedAt }, threadId)?.phase !== "approved") return;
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

    if (art.presetId === "missing_back") {
      const hadBackImage = Boolean(garment.backImage);
      const updated: GarmentPackage = {
        ...garment,
        backImage: art.imageUrl,
        backImageSource: "ai_generated",
        viewsConfirmed: true,
        backNote: hadBackImage
          ? t("project.backRegenNote")
          : t("project.backFilledNote"),
        humanApproved: false,
        approvalArtifact: null,
        approvalGallery: [],
      };
      setGarment(updated);
      syncCustomProject(updated);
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
      humanApproved: thread.evalMachine.passedCount === TOTAL_GATES,
      approvalArtifact: approvedArtifact,
      approvalGallery: nextGallery,
    };
    setGarment(updated, threadId);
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
    if (updated.humanApproved && !remainingBlindSpot) {
      spawnOrFocusElement("ready_seal", provider, true);
    }
  }, [
    dispatchApproval,
    provider,
    runEvaluation,
    setGarment,
    setStatusNotice,
    spawnOrFocusElement,
    syncCustomProject,
    t,
  ]);

  const handleRejectAndRegenerate = useCallback(
    (revisionNote: string) => {
      const current = threadStoreRef.current.threads[threadStoreRef.current.activeThreadId]?.approvalMachine;
      if (!current) return;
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
                      : /后背|拉链|绑带|门襟|纽扣|closure|zipper|placket/i.test(message)
                        ? [
                            "part_macro",
                            /后背|后中|绑带|back closure/i.test(message)
                              ? "back_closure_macro"
                              : getClosureMacroPreset(garment),
                          ]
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
      const targetThreadId = threadStoreRef.current.activeThreadId;
      const thread = threadStoreRef.current.threads[targetThreadId];
      if (!thread) return;
      const targetGarment = thread.garment;
      const currentHandoff = thread.handoffMachine;
      if (currentHandoff.phase === "packing") return;
      trackWorkspace("handoff_export_requested", targetThreadId, { format: action });

      let receipt = currentHandoff.phase === "ready" ? currentHandoff.receipt : null;
      if (!receipt) {
        const seq = dispatchHandoff({ type: "START_PACK", action }, targetThreadId)?.activeSeq;
        if (seq == null) return;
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
                ...targetGarment,
                title: displayGarmentTitle(targetGarment),
                baseColorName: displayColorName(targetGarment.baseColorName),
                secondaryColorName: targetGarment.secondaryColorName
                  ? displayColorName(targetGarment.secondaryColorName)
                  : targetGarment.secondaryColorName,
                pins: Array.isArray(targetGarment.pins)
                  ? targetGarment.pins.map((p) => ({
                      ...p,
                      label: displayPinLabel(targetGarment.id, p),
                    }))
                  : targetGarment.pins,
                dxfPreview: undefined,
                specBlindSpots: undefined,
              },
              evaluation: thread.evalMachine.evaluation,
              mode: targetGarment.humanApproved && thread.evalMachine.passedCount === TOTAL_GATES ? "final" : "draft",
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
          if (seq !== threadStoreRef.current.threads[targetThreadId]?.handoffMachine.activeSeq) return;
          receipt = data;
          dispatchHandoff({ type: "PACK_SUCCEED", seq, receipt: data }, targetThreadId);
        } catch (err) {
          if (seq !== threadStoreRef.current.threads[targetThreadId]?.handoffMachine.activeSeq) return;
          dispatchHandoff(
            {
              type: "PACK_FAIL",
              seq,
              error:
                err instanceof Error ? err.message : t("error.handoffFailed"),
            },
            targetThreadId,
          );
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
        trackWorkspace("handoff_pack_downloaded", targetThreadId, { format: "zip" });
        trackWorkspace("card_confirmed", targetThreadId, undefined, { cardKind: "ready_seal" });
        setStatusNotice(
          {
            key: "status.exportedZip",
            params: {
              count: receipt.imageCount,
              kb: (receipt.zipBytes / 1024).toFixed(0),
            },
          },
          targetThreadId,
        );
      } else {
        if (receipt.galleryHtml) {
          const blobUrl = URL.createObjectURL(
            new Blob([receipt.galleryHtml], { type: "text/html; charset=utf-8" }),
          );
          window.open(blobUrl, "_blank", "noopener,noreferrer");
          setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
        } else {
          window.open(receipt.galleryUrl, "_blank", "noopener,noreferrer");
        }
        setStatusNotice(
          {
            key: "status.openedGallery",
            params: { count: receipt.imageCount },
          },
          targetThreadId,
        );
      }
    },
    [
      dispatchHandoff,
      displayColorName,
      displayGarmentTitle,
      displayPinLabel,
      locale,
      setStatusNotice,
      t,
    ],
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

  const resolveThreadDisplayLabel = useCallback(
    (targetThreadId: string): string => {
      const th = threadStore.threads[targetThreadId];
      if (th?.forkLetter) {
        const basePreset =
          allPresets.find((p) => p.id === th.basePresetId) ?? currentPreset;
        return t("thread.directionSuffix", {
          title: displayPresetShortLabel(basePreset),
          letter: th.forkLetter,
        });
      }
      const matched = allPresets.find((p) => p.id === targetThreadId);
      if (matched) return displayPresetShortLabel(matched);
      return th ? displayGarmentTitle(th.garment) : targetThreadId;
    },
    [allPresets, currentPreset, displayGarmentTitle, displayPresetShortLabel, t, threadStore.threads],
  );

  const formatPresetOptionLabel = useCallback(
    (preset: SamplePreset): string => {
      const baseLabel = resolveThreadDisplayLabel(preset.id);
      const th = threadStore.threads[preset.id];
      if (!th || preset.id === presetId) return baseLabel;
      const summary = getThreadActivitySummary(
        th,
        presetId,
        activeThread.basePresetId,
      );
      if (summary.isGenerating) {
        return (
          baseLabel +
          (summary.mode === "batch" && summary.totalCount > 0
            ? t("thread.optionRunning", {
                done: summary.readyCount,
                total: summary.totalCount,
              })
            : t("thread.optionSingleRunning"))
        );
      }
      if (summary.hasUnreadCompletion) {
        return baseLabel + t("thread.optionReady");
      }
      return baseLabel;
    },
    [activeThread.basePresetId, presetId, resolveThreadDisplayLabel, t, threadStore.threads],
  );

  const quietBgPillLabel = useMemo(() => {
    const running = multiThreadSurface.backgroundRunning;
    if (running.length === 1) {
      const only = running[0];
      if (only.mode === "batch" && only.totalCount > 0) {
        return t("thread.bgGeneratingProgress", {
          done: only.readyCount,
          total: only.totalCount,
        });
      }
      return t("thread.bgGeneratingPill", { count: 1 });
    }
    if (running.length > 1) {
      return t("thread.bgGeneratingPill", { count: running.length });
    }
    if (multiThreadSurface.backgroundUnread.length > 0) {
      return t("thread.bgReadyPill", {
        count: multiThreadSurface.backgroundUnread.length,
      });
    }
    if (multiThreadSurface.siblingDirections.length > 1) {
      return t("thread.directionsPill", {
        count: multiThreadSurface.siblingDirections.length,
      });
    }
    return "";
  }, [multiThreadSurface, t]);

  const backgroundItems = useMemo(
    () => [
      ...multiThreadSurface.backgroundRunning,
      ...multiThreadSurface.backgroundUnread,
    ],
    [multiThreadSurface.backgroundRunning, multiThreadSurface.backgroundUnread],
  );

  const getNodeLabel = useCallback(
    (node: CanvasNode): string => {
      if (node.kind === "source_board") return displayGarmentTitle(garment);
      const spec = ELEMENT_LAYOUT[node.kind];
      return spec ? t(spec.labelKey) : node.kind;
    },
    [displayGarmentTitle, garment, t],
  );

  const handleToggleReadingMode = useCallback(() => {
    const next: ReadingMode = readingModeRef.current === "large" ? "normal" : "large";
    setReadingMode(next);
    if (next === "large") {
      const targetId = focusedNodeId ?? nodes[nodes.length - 1]?.id ?? "source_board";
      setCamera((prev) =>
        prev.scale < 0.96 ? focusCameraOnNode(nodes, targetId, "large") : prev,
      );
    }
  }, [focusedNodeId, nodes, setCamera]);

  const handleToggleReader = useCallback(
    (nodeId?: string) => {
      if (nodeId) {
        setFocusedNodeId(nodeId);
        setReaderOpen(true);
        return;
      }
      setReaderOpen((open) => !open);
    },
    [setFocusedNodeId],
  );

  const handleZoomToNode = useCallback(
    (nodeId: string) => {
      setFocusedNodeId(nodeId);
      setCamera(focusCameraOnNode(nodes, nodeId, readingModeRef.current));
    },
    [nodes, setCamera, setFocusedNodeId],
  );

  return (
    <div
      data-eval-phase={evalMachine.phase}
      data-approval-phase={approvalMachine.phase}
      data-batch-phase={detailBatch.phase}
      data-handoff-phase={handoffMachine.phase}
      data-overlay-phase={chromeMachine.activeOverlay}
      data-active-thread={presetId}
      data-reading-mode={readingMode}
      data-reader-open={readerOpen ? "true" : "false"}
      data-bg-running-count={multiThreadSurface.backgroundRunning.length}
      data-bg-unread-count={multiThreadSurface.backgroundUnread.length}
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
        ref={workspaceHeaderRef}
        data-canvas-ui="true"
        className="fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-2.5 sm:gap-3 sm:px-5 sm:py-3.5"
      >
        {/* Left: Brand + Sample Select + Optional Quiet Fork + Catalog + New Project + Silent-Until-Needed Activity Pill */}
        <div className="pointer-events-auto relative flex min-w-0 items-center gap-2">
          <div
            className="flex min-w-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)]/92 p-1 pl-2.5 backdrop-blur-md sm:gap-1.5 sm:pl-3.5"
            style={{ boxShadow: "var(--shadow-float)" }}
          >
            <span
              className="size-2 shrink-0 rounded-full bg-[var(--accent)]"
              aria-hidden="true"
            />
            <h1 className="m-0 hidden whitespace-nowrap pr-1 text-[1.0625rem] font-bold tracking-[-0.03em] text-[var(--ink)] sm:block xl:text-[1.125rem]">
              Atelier Gate
            </h1>

            <span className="hidden h-4 w-px shrink-0 bg-[var(--border)] sm:block" />

            <select
              aria-label={t("header.selectSampleAria")}
              title={resolveThreadDisplayLabel(presetId)}
              value={presetId}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="block min-w-[92px] max-w-[116px] cursor-pointer truncate rounded-full border-none bg-transparent px-1.5 py-1 atelier-sm font-medium text-[var(--ink)] outline-none transition-colors duration-150 hover:bg-[var(--surface-subtle)] sm:min-w-[116px] sm:max-w-[144px] sm:px-2 sm:py-1.5 lg:max-w-[164px] xl:max-w-[184px]"
            >
              {allPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {formatPresetOptionLabel(preset)}
                </option>
              ))}
            </select>

            <button
              type="button"
              data-fork-direction="true"
              onClick={handleForkDirection}
              aria-label={t("header.forkDirectionAria")}
              title={t("header.forkDirectionTitle")}
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] sm:size-8"
            >
              <GitBranch className="size-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => dispatchChrome({ type: "TOGGLE_CATALOG" })}
              aria-label={t("header.cardsButton")}
              title={t("header.cardsButton")}
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-transparent atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] sm:size-8 min-[1440px]:w-auto min-[1440px]:px-2.5 min-[1440px]:py-1.5"
            >
              <Menu className="size-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              <span className="hidden whitespace-nowrap min-[1440px]:inline">
                {t("header.cardsButton")}
              </span>
            </button>

            <button
              type="button"
              onClick={handleCreateNewProject}
              aria-label={t("header.newProject")}
              title={t("header.newProject")}
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-full bg-[var(--ink)] atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 sm:size-8 lg:w-auto lg:px-3 lg:py-1.5"
            >
              <Plus className="size-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
              <span className="hidden whitespace-nowrap lg:inline">
                {t("header.newProject")}
              </span>
            </button>
          </div>

          {multiThreadSurface.hasAnySurface ? (
            <div className="max-[1439px]:absolute max-[1439px]:top-[calc(100%+8px)] max-[1439px]:left-0 min-[1440px]:relative">
              <button
                type="button"
                data-bg-threads-pill="true"
                onClick={() => setThreadPopoverOpen((open) => !open)}
                aria-expanded={threadPopoverOpen}
                aria-label={t("thread.popoverAria")}
                className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-1.5 atelier-sm font-semibold text-[var(--ink)] backdrop-blur-md transition-colors duration-150 hover:bg-[var(--surface)] sm:py-2"
                style={{ boxShadow: "var(--shadow-float)" }}
              >
                {multiThreadSurface.backgroundRunning.length > 0 ? (
                  <Loader2
                    className="size-3.5 animate-spin text-[var(--hint)]"
                    aria-hidden="true"
                  />
                ) : multiThreadSurface.backgroundUnread.length > 0 ? (
                  <span
                    className="size-2 rounded-full bg-[var(--pass)]"
                    aria-hidden="true"
                  />
                ) : (
                  <GitBranch
                    className="size-3.5 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                )}
                <span className="whitespace-nowrap tabular-nums">
                  {quietBgPillLabel}
                </span>
              </button>

              {threadPopoverOpen ? (
                <div
                  data-bg-threads-popover="true"
                  className="absolute top-[calc(100%+8px)] left-0 z-40 w-[min(300px,calc(100vw-1.5rem))] rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-2.5 backdrop-blur-md"
                  style={{ boxShadow: "var(--shadow-node-active)" }}
                >
                  {backgroundItems.length > 0 ? (
                    <div className="mb-2">
                      <div className="px-2 pb-1.5 text-[13px] font-semibold tracking-wide text-[var(--ink-muted)]">
                        {t("thread.popoverRunningSection")}
                      </div>
                      <div className="flex flex-col gap-1">
                        {backgroundItems.map((item) => (
                          <button
                            key={item.threadId}
                            type="button"
                            onClick={() => {
                              handleSelectPreset(item.threadId);
                              if (item.isGenerating || item.hasUnreadCompletion) {
                                spawnOrFocusElement(
                                  "image_approval",
                                  provider,
                                  true,
                                  item.threadId,
                                  false,
                                );
                              }
                            }}
                            className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
                          >
                            {item.thumbnail ? (
                              <img
                                src={item.thumbnail}
                                alt=""
                                className="size-9 shrink-0 rounded-lg border border-[var(--border)] object-cover"
                              />
                            ) : (
                              <span className="size-9 shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate atelier-sm font-semibold text-[var(--ink)]">
                                {resolveThreadDisplayLabel(item.threadId)}
                              </div>
                              <div
                                className="flex items-center gap-1.5 text-[13px] font-medium tabular-nums"
                                style={{
                                  color: item.isGenerating
                                    ? "var(--hint)"
                                    : "var(--pass)",
                                }}
                              >
                                {item.isGenerating ? (
                                  <>
                                    <Loader2
                                      className="size-3 animate-spin"
                                      aria-hidden="true"
                                    />
                                    <span>
                                      {item.mode === "batch" && item.totalCount > 0
                                        ? t("thread.statusGenerating", {
                                            done: item.readyCount,
                                            total: item.totalCount,
                                          })
                                        : t("thread.statusSingleGenerating")}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="size-3" aria-hidden="true" />
                                    <span>{t("thread.statusReady")}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {multiThreadSurface.siblingDirections.length > 1 ? (
                    <div>
                      <div className="px-2 pb-1.5 text-[13px] font-semibold tracking-wide text-[var(--ink-muted)]">
                        {t("thread.popoverDirectionsSection")}
                      </div>
                      <div className="flex flex-col gap-1">
                        {multiThreadSurface.siblingDirections.map((dir) => (
                          <div
                            key={dir.threadId}
                            className="flex items-center gap-1 rounded-xl px-2 py-1.5 transition-colors duration-150"
                            style={{
                              backgroundColor: dir.isActive
                                ? "var(--surface-subtle)"
                                : "transparent",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectPreset(dir.threadId)}
                              className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left"
                            >
                              <span className="truncate atelier-sm font-semibold text-[var(--ink)]">
                                {dir.forkLetter
                                  ? t("thread.directionBadge", {
                                      letter: dir.forkLetter,
                                    })
                                  : t("thread.mainDirection")}
                              </span>
                              <span
                                className="shrink-0 text-[13px] font-semibold tabular-nums"
                                style={{
                                  color: dir.isGenerating
                                    ? "var(--hint)"
                                    : dir.hasUnreadCompletion
                                      ? "var(--pass)"
                                      : "var(--ink-muted)",
                                }}
                              >
                                {dir.isActive
                                  ? t("thread.statusActive")
                                  : dir.isGenerating
                                    ? dir.mode === "batch" && dir.totalCount > 0
                                      ? `${dir.readyCount}/${dir.totalCount}`
                                      : "..."
                                    : dir.hasUnreadCompletion
                                      ? "✓"
                                      : ""}
                              </span>
                            </button>
                            {dir.forkLetter ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveForkThread(dir.threadId)}
                                aria-label={t("thread.removeForkAria")}
                                className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--border)]/50 hover:text-[var(--ink)]"
                              >
                                <X className="size-3" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Right: Luna Decisions Expand + Minimal Utilities + Locale Switcher + Primary Action Pill */}
        <div
          className="pointer-events-auto flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/92 p-1 pl-1.5 backdrop-blur-md sm:gap-1 sm:pl-2"
          style={{ boxShadow: "var(--shadow-float)" }}
        >
          <button
            type="button"
            onClick={() => dispatchChrome({ type: "OPEN_REVIEW_PANEL" })}
            aria-label={t("header.expandReviewAria")}
            title={t("header.expandReviewTitle")}
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-transparent atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] sm:size-8 lg:w-auto lg:px-2.5 lg:py-1.5"
          >
            <span
              className="size-2 shrink-0 rounded-full bg-[var(--pass)]"
              aria-hidden="true"
            />
            <span className="hidden whitespace-nowrap lg:inline">
              {t("header.reviewButton")}
            </span>
            <Maximize2
              className="hidden size-3.5 shrink-0 text-[var(--ink-muted)] xl:block"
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
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-transparent atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] sm:size-8 lg:w-auto lg:px-2.5 lg:py-1.5"
          >
            <Sparkles
              className="size-3.5 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
            <span className="hidden whitespace-nowrap lg:inline">
              {t("header.aiImageButton")}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleShowHints}
            aria-pressed={showHints}
            aria-label={
              showHints ? t("header.hintsOnAria") : t("header.hintsOffAria")
            }
            title={t("header.hintsTitle")}
            className="hidden size-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-transparent atelier-sm font-medium transition-colors duration-150 hover:bg-[var(--surface-subtle)] sm:inline-flex min-[1440px]:w-auto min-[1440px]:px-2.5 min-[1440px]:py-1.5"
            style={{
              color: showHints ? "var(--hint)" : "var(--ink-muted)",
              backgroundColor: showHints ? "var(--hint-soft)" : undefined,
            }}
          >
            <span
              className="inline-block size-2 shrink-0 rotate-45 border"
              style={{
                borderColor: showHints ? "var(--hint)" : "var(--border-strong)",
                backgroundColor: showHints ? "var(--hint)" : "transparent",
              }}
              aria-hidden="true"
            />
            <span className="hidden whitespace-nowrap min-[1440px]:inline">
              {t("header.hintsToggle")}
            </span>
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
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-transparent px-2 py-1 atelier-sm font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] sm:px-2.5 sm:py-1.5"
          >
            <Globe className="hidden size-3.5 shrink-0 sm:block" aria-hidden="true" />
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
            className="hidden size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 hover:bg-[var(--surface-subtle)] lg:flex"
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
            className="hidden size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] md:flex"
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
                imageGenAvailableRef.current &&
                !detailSetFinalized &&
                garment.frontImage &&
                garment.backImage
              ) {
                void runBatchDetailGeneration(garment, { autoTriggered: false });
                return;
              }
              void handleBuildHandoffPack("zip");
            }}
            className="hidden shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 atelier-sm font-semibold text-[var(--selected-ink)] transition-opacity duration-150 hover:opacity-90 sm:inline-flex"
            style={{
              backgroundColor:
                passedCount === TOTAL_GATES ? "var(--pass)" : "var(--ink)",
            }}
          >
            {passedCount === TOTAL_GATES ? (
              <Check className="size-3.5 shrink-0" strokeWidth={2.6} aria-hidden="true" />
            ) : null}
            <span className="whitespace-nowrap">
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
            className="fixed top-18 right-3 left-3 z-40 flex max-h-[calc(100dvh-104px)] flex-col overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--surface)]/96 p-3.5 backdrop-blur-md sm:right-auto sm:left-5 sm:w-[280px]"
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
        readingMode={readingMode}
        readerOpen={readerOpen}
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
        onFitView={() => setCamera(centerCameraForNodes(nodes, readingModeRef.current))}
        onZoomToNode={handleZoomToNode}
        onToggleReadingMode={handleToggleReadingMode}
        onToggleReader={handleToggleReader}
        getNodeLabel={getNodeLabel}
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
                    setStatusNotice({
                      key: "status.pinAdded",
                      params: { label: pin.label },
                    });
                    if (pin.preset) {
                      spawnOrFocusElement(pin.preset, provider, true);
                    }
                  }}
                  onRemovePin={(pinId) => {
                    const updated: GarmentPackage = {
                      ...garment,
                      pins: garment.pins.filter((p) => p.id !== pinId),
                    };
                    setGarment(updated);
                    syncCustomProject(updated);
                  }}
                  onApplyDoubtOption={(doubt, option) => {
                    const nextProvisional = { ...(garment.provisionalDecisions ?? {}) };
                    delete nextProvisional[doubt.id];
                    handleConfirmPatch(
                      {
                        ...option.patch,
                        doubtResolutions: {
                          ...(garment.doubtResolutions ?? {}),
                          [doubt.id]: {
                            optionId: option.id,
                            optionTitle: option.title,
                            decidedAt: Date.now(),
                          },
                        },
                        provisionalDecisions: nextProvisional,
                      },
                      t("status.doubtApplied", { option: option.title }),
                      doubt.card,
                      true,
                    );
                  }}
                  onMarkDoubtProvisional={(doubt, option) => {
                    const updated: GarmentPackage = {
                      ...garment,
                      provisionalDecisions: {
                        ...(garment.provisionalDecisions ?? {}),
                        [doubt.id]: {
                          optionId: option.id,
                          optionTitle: option.title,
                          zone: doubt.title,
                          verifyInSample: option.provisionalVerify,
                          card: doubt.card,
                          markedAt: Date.now(),
                        },
                      },
                    };
                    setGarment(updated);
                    syncCustomProject(updated);
                    setStatusNotice({
                      key: "status.doubtProvisional",
                      params: { option: option.title },
                    });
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
                  key={garment.id}
                  garment={garment}
                  probability={gates.pattern}
                  dragHandleProps={dragHandleProps}
                  onUploadDxf={(file) => void handleUploadDxf(file)}
                  onConfirm={confirm}
                  onEdit={updateMeasurementDraft}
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

      {/* Nike Builder Tray + Gumloop Ask AI + Guided Tour Popover (Clarify act only) */}
      {workspaceAct === "clarify" ? (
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
        onUploadBackPhoto={(file) => handleUploadPhoto("back", file)}
        onPickPreset={(preset) => {
          trackWorkspace("disambiguation_picked", garment.id, undefined, { cardKind: preset, gateKey: ELEMENT_LAYOUT[preset].gate });
          spawnOrFocusElement(preset, provider, true);
        }}
      />
      ) : null}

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

      {/* Workspace act switcher and hold trigger */}
      {!readerOpen ? (
        <nav
          data-workspace-act-nav="true"
          aria-label={t("act.navAria")}
          className="fixed top-[60px] left-3 z-[36] inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 p-1 backdrop-blur-md sm:top-[76px] sm:left-1/2 sm:-translate-x-1/2"
          style={{ boxShadow: "var(--shadow-float)" }}
        >
          {(
            [
              ["clarify", t("act.clarify")],
              ["fit3d", t("act.fit3d")],
            ] as const
          ).map(([actId, label]) => (
            <button
              key={actId}
              type="button"
              data-workspace-act={actId}
              aria-pressed={workspaceAct === actId}
              onClick={() => setWorkspaceAct(actId)}
              className="cursor-pointer whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-semibold transition-colors"
              style={{
                backgroundColor:
                  workspaceAct === actId ? "var(--ink)" : "transparent",
                color:
                  workspaceAct === actId
                    ? "var(--selected-ink)"
                    : "var(--ink-muted)",
              }}
            >
              {label}
            </button>
          ))}
          <span className="mx-0.5 h-3.5 w-px bg-[var(--border)]" />
          <button
            type="button"
            data-hold-trigger="true"
            onClick={() => setHoldModalOpen(true)}
            className="cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors"
            style={{
              backgroundColor: garment.draftHoldReason
                ? "var(--warn-soft)"
                : "transparent",
              color: garment.draftHoldReason
                ? "var(--warn)"
                : "var(--ink-muted)",
            }}
          >
            {garment.draftHoldReason ? t("act.heldBadge") : t("act.hold")}
          </button>
          {devDxAvailable ? (
            <div className="relative">
              <button
                type="button"
                data-dev-dx-trigger="true"
                onClick={() => setDevDxMenuOpen((open) => !open)}
                className="cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors"
                style={{
                  backgroundColor: mockImagesEnabled
                    ? "var(--hint-soft)"
                    : "transparent",
                  color: mockImagesEnabled ? "var(--hint)" : "var(--ink-muted)",
                }}
              >
                ⚡ {t("dx.pill")}
              </button>
              {devDxMenuOpen ? (
                <div
                  data-dev-dx-menu="true"
                  className="absolute top-[calc(100%+8px)] right-0 z-50 flex w-[276px] flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/98 p-3 backdrop-blur-md"
                  style={{ boxShadow: "var(--shadow-node-active)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-bold text-[var(--ink)]">
                      {t("dx.title")}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDevDxMenuOpen(false)}
                      className="flex size-6 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                  <p className="m-0 text-[11.5px] text-[var(--ink-muted)]">
                    {t("dx.subtitle")}
                  </p>
                  <button
                    type="button"
                    data-dev-mock-toggle="true"
                    aria-pressed={mockImagesEnabled}
                    onClick={() => {
                      const next = !mockImagesEnabled;
                      setMockImagesEnabled(next);
                      persistMockImagesEnabled(next);
                      setStatusNotice({
                        key: next ? "dx.mockActivated" : "dx.mockDisabled",
                      });
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-[12px] font-semibold transition-colors"
                    style={{
                      borderColor: mockImagesEnabled
                        ? "var(--hint)"
                        : "var(--border)",
                      backgroundColor: mockImagesEnabled
                        ? "var(--hint-soft)"
                        : "var(--bg-canvas)",
                      color: "var(--ink)",
                    }}
                  >
                    <span>{t("dx.mockImagesLabel")}</span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: mockImagesEnabled
                          ? "var(--hint)"
                          : "var(--surface-subtle)",
                        color: mockImagesEnabled
                          ? "#ffffff"
                          : "var(--ink-muted)",
                      }}
                    >
                      {mockImagesEnabled ? t("dx.mockOn") : t("dx.mockOff")}
                    </span>
                  </button>
                  <div className="flex flex-col gap-1.5 border-t border-[var(--border)] pt-2">
                    <button
                      type="button"
                      data-dev-quick-try="detail"
                      onClick={() => {
                        setMockImagesEnabled(true);
                        mockImagesRef.current = true;
                        persistMockImagesEnabled(true);
                        setDevDxMenuOpen(false);
                        setWorkspaceAct("clarify");
                        const withBack: GarmentPackage = garment.backImage
                          ? garment
                          : {
                              ...garment,
                              backImage: currentPreset.backAsset,
                              backImageSource: "ai_generated",
                              viewsConfirmed: true,
                              backNote: t("project.backFilledNote"),
                            };
                        if (!garment.backImage) {
                          setGarment(withBack);
                          syncCustomProject(withBack);
                        }
                        void runBatchDetailGeneration(withBack, {
                          autoTriggered: false,
                        });
                      }}
                      className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-[12px] font-medium text-[var(--ink)] hover:border-[var(--ink)]"
                    >
                      {t("dx.tryDetailFlow")}
                    </button>
                    <button
                      type="button"
                      data-dev-quick-try="ready_seal"
                      onClick={async () => {
                        setMockImagesEnabled(true);
                        mockImagesRef.current = true;
                        persistMockImagesEnabled(true);
                        setDevDxMenuOpen(false);
                        setWorkspaceAct("clarify");
                        const targetThreadId = threadStoreRef.current.activeThreadId;
                        const withBack: GarmentPackage = garment.backImage
                          ? garment
                          : {
                              ...garment,
                              backImage: currentPreset.backAsset,
                              backImageSource: "ai_generated",
                              viewsConfirmed: true,
                              backNote: t("project.backFilledNote"),
                            };
                        const baseSpec = getGarmentSpec(withBack);
                        const modalSwatch = findCompanyFabric("modal-210");
                        const verifiedFabric = modalSwatch
                          ? {
                              ...toFabricSelection(modalSwatch),
                              physics: {
                                ...modalSwatch.physics,
                                warpStretchPct: 18,
                                weftStretchPct: 24,
                              },
                              company: {
                                ...modalSwatch.company,
                                risk: [],
                              },
                            }
                          : baseSpec.fabric;
                        const completeTopology: GarmentSpecV2["topology"] = {
                          collar: baseSpec.topology.collar ?? "bound_collar",
                          sleeve:
                            baseSpec.topology.sleeve ??
                            (withBack.sleeveStyle === "sleeveless"
                              ? "sleeveless_cutout"
                              : "set_in"),
                          dart: baseSpec.topology.dart ?? "no_dart",
                          splicing:
                            baseSpec.topology.splicing ??
                            (withBack.surfaceSplicing === "solid_uniform"
                              ? "single_fabric"
                              : "spliced_panels"),
                          edgeFinish:
                            baseSpec.topology.edgeFinish ?? "single_fold",
                        };
                        const isSleeveless =
                          withBack.sleeveStyle === "sleeveless" ||
                          completeTopology.sleeve === "sleeveless_cutout";
                        const basePom = baseSpec.measurements.pom;
                        const sealedSpec: GarmentSpecV2 = {
                          ...baseSpec,
                          schemaVersion: 2,
                          fabric: verifiedFabric,
                          topology: completeTopology,
                          measurements: {
                            ...baseSpec.measurements,
                            category: baseSpec.measurements.category ?? "tshirt",
                            baseSize:
                              baseSpec.measurements.baseSize ??
                              withBack.sizeBase ??
                              "M",
                            source:
                              baseSpec.measurements.source ??
                              "designer_estimate",
                            locked: true,
                            pom: {
                              ...basePom,
                              chest:
                                basePom.chest && basePom.chest >= 92
                                  ? basePom.chest
                                  : 94,
                              waist:
                                basePom.waist && basePom.waist > 0
                                  ? basePom.waist
                                  : 76,
                              hip:
                                basePom.hip && basePom.hip > 0
                                  ? basePom.hip
                                  : 98,
                              shoulder:
                                basePom.shoulder && basePom.shoulder > 0
                                  ? basePom.shoulder
                                  : 38,
                              armhole:
                                basePom.armhole && basePom.armhole > 0
                                  ? basePom.armhole
                                  : 21,
                              neckCirc:
                                basePom.neckCirc && basePom.neckCirc > 0
                                  ? basePom.neckCirc
                                  : 46,
                              cuff: isSleeveless
                                ? 0
                                : basePom.cuff && basePom.cuff > 0
                                  ? basePom.cuff
                                  : 22,
                              length:
                                basePom.length && basePom.length > 0
                                  ? basePom.length
                                  : withBack.garmentLengthCm ?? 126,
                            },
                          },
                        };
                        const specReadyGarment: GarmentPackage = {
                          ...withBack,
                          fabric: withBack.fabric ?? "jersey",
                          closure: withBack.closure ?? "pull_on",
                          garmentSpec: sealedSpec,
                        };
                        setGarment(specReadyGarment, targetThreadId);
                        const [collarPlates, hemPlates] = await Promise.all([
                          generateInstantMockApprovalPlates({
                            targetGarment: specReadyGarment,
                            presetId: "collar_shoulder_zoom",
                            sampleBackAsset: currentPreset.backAsset,
                            revisionNote: "",
                            candidateCount: 1,
                            locale,
                          }),
                          generateInstantMockApprovalPlates({
                            targetGarment: specReadyGarment,
                            presetId: "untucked_hem_angle",
                            sampleBackAsset: currentPreset.backAsset,
                            revisionNote: "",
                            candidateCount: 1,
                            locale,
                          }),
                        ]);
                        const approvedAt = Date.now();
                        const approvedGallery: ApprovalArtifact[] = [
                          ...collarPlates,
                          ...hemPlates,
                        ].map((plate) => ({
                          ...plate,
                          status: "approved",
                          approvedAt,
                        }));
                        const sealedGarment: GarmentPackage = {
                          ...specReadyGarment,
                          draftHoldReason: null,
                          viewsConfirmed: true,
                          colorConfirmed: true,
                          fabricConfirmed: true,
                          trimConfirmed: true,
                          sleeveConfirmed: true,
                          silhouetteConfirmed: true,
                          closureConfirmed: true,
                          patternConfirmed: true,
                          humanApproved: true,
                          approvalArtifact: approvedGallery[0] ?? null,
                          approvalGallery: approvedGallery,
                        };
                        setGarment(sealedGarment, targetThreadId);
                        dispatchDetailBatch({ type: "RESET" }, targetThreadId);
                        syncCustomProject(sealedGarment);
                        const started = dispatchEval({ type: "START" }, targetThreadId);
                        if (started) {
                          dispatchEval(
                            {
                              type: "SUCCEED",
                              seq: started.requestSeq,
                              hadMessage: false,
                              response: {
                                provider,
                                model: "instant-local-mockup",
                                label: "Developer Quick-Try Seal",
                                latencyMs: 18,
                                usage: null,
                                overallReady: 0.96,
                                clarityScore: 0.96,
                                nextElement: "ready_seal",
                                nextElementConfidence: 0.96,
                                nextElementProbs: { ready_seal: 0.96 },
                                routedPreset: null,
                                routedConfidence: 0.96,
                                uncertainSplit: false,
                                topCandidates: [],
                                intentPatch: {},
                                intentMeta: null,
                                gates: {
                                  views: 0.96,
                                  color: 0.95,
                                  fabric: 0.96,
                                  trim: 0.94,
                                  sleeve: 0.95,
                                  silhouette: 0.96,
                                  closure: 0.95,
                                  pattern: 0.96,
                                },
                                optionHints: {},
                                timestamp: approvedAt,
                              },
                            },
                            targetThreadId,
                          );
                        }
                        spawnOrFocusElement("ready_seal", provider, true, targetThreadId);
                        setStatusNotice({
                          key: "status.batchFinalized",
                          params: { count: approvedGallery.length },
                        });
                      }}
                      className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-[12px] font-medium text-[var(--ink)] hover:border-[var(--ink)]"
                    >
                      {t("dx.tryReadySeal")}
                    </button>
                    <button
                      type="button"
                      data-dev-quick-try="fit3d"
                      onClick={() => {
                        setDevDxMenuOpen(false);
                        const spec = getGarmentSpec(garment);
                        const tightSpec = {
                          ...spec,
                          measurements: {
                            ...spec.measurements,
                            locked: false,
                            pom: {
                              ...spec.measurements.pom,
                              chest: 86,
                              waist: 68,
                            },
                          },
                        };
                        const tightGarment: GarmentPackage = {
                          ...garment,
                          garmentSpec: tightSpec,
                        };
                        setGarment(tightGarment, garment.id);
                        syncCustomProject(tightGarment);
                        setWorkspaceAct("fit3d");
                      }}
                      className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-[12px] font-medium text-[var(--ink)] hover:border-[var(--ink)]"
                    >
                      {t("dx.try3dCurtain")}
                    </button>
                    <button
                      type="button"
                      data-dev-quick-try="stretch"
                      onClick={() => {
                        setDevDxMenuOpen(false);
                        setWorkspaceAct("clarify");
                        spawnOrFocusElement("fabric_drape", provider, true);
                      }}
                      className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-[12px] font-medium text-[var(--ink)] hover:border-[var(--ink)]"
                    >
                      {t("dx.tryStretchGate")}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </nav>
      ) : null}

      {workspaceAct !== "clarify" ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[34] bg-[var(--bg-canvas)]/96 backdrop-blur-sm"
        />
      ) : null}

      {workspaceAct === "fit3d" ? (
        <Fit3DRepairStage
          garment={garment}
          onAdjustPom={(pomPatch, label) => {
            const spec = getGarmentSpec(garment);
            const nextMeasurements = {
              ...spec.measurements,
              locked: false,
              pom: {
                ...spec.measurements.pom,
                ...pomPatch,
              },
            };
            handleConfirmPatch(
              {
                garmentSpec: {
                  ...spec,
                  measurements: nextMeasurements,
                },
                patternConfirmed: false,
              },
              label,
              "dxf_frame",
              true,
            );
          }}
          onJumpToClarifyCard={(preset) => {
            setWorkspaceAct("clarify");
            spawnOrFocusElement(preset, provider, true);
          }}
        />
      ) : null}

      <DraftHoldModal
        open={holdModalOpen}
        currentReason={garment.draftHoldReason ?? null}
        onClose={() => setHoldModalOpen(false)}
        onConfirmHold={(reason) => {
          const updated: GarmentPackage = { ...garment, draftHoldReason: reason };
          setGarment(updated);
          syncCustomProject(updated);
          setStatusNotice({ key: "status.draftHeld", params: { reason } });
        }}
        onReleaseHold={() => {
          const updated: GarmentPackage = { ...garment, draftHoldReason: null };
          setGarment(updated);
          syncCustomProject(updated);
          setStatusNotice({ key: "status.draftResumed" });
        }}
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
