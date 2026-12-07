import { Check, Maximize2, Menu, PanelBottom, Plus, RotateCcw, Sparkles, X } from "lucide-react";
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
  parseDxfText,
  renderDxfToPngDataUrl,
  sampleDominantGarmentColor,
} from "./lib/dxf";
import {
  FRONTEND_STATE_MACHINES,
  TOTAL_GATES,
  computeVisualApprovalHint,
  countPassedGates,
  createInitialEvaluationState,
  createInitialHandoffPackState,
  createInitialVisualApprovalState,
  createInitialWorkspaceChromeState,
  evaluationTransition,
  handoffPackTransition,
  isApprovalBusy,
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
  ProviderId,
} from "./lib/types";

interface PresetCatalogEntry {
  kind: FixedPresetKind;
  label: string;
  gate: GateKey;
  jevSharePct: number;
  jevConf: number;
  x: number;
  y: number;
  width: number;
}

// 13 empirically converged Fixed Bucket Cards (10 multi-category + 3 appended from 36 CLO3D garments JEV+Luna 99.5% agreement)
const FIXED_PRESET_CATALOG: PresetCatalogEntry[] = [
  { kind: "color_sampling", label: "基准取色", gate: "color", jevSharePct: 21.8, jevConf: 0.96, x: -900, y: -180, width: 390 },
  { kind: "landmark_pins", label: "领口与边饰", gate: "trim", jevSharePct: 20.2, jevConf: 0.92, x: 990, y: -180, width: 420 },
  { kind: "fabric_drape", label: "面料与里衬", gate: "fabric", jevSharePct: 16.3, jevConf: 0.85, x: -460, y: -180, width: 390 },
  { kind: "surface_splicing", label: "拼料与印花", gate: "fabric", jevSharePct: 16.3, jevConf: 0.85, x: -1340, y: -180, width: 380 },
  { kind: "hem_occlusion", label: "下摆与遮挡", gate: "silhouette", jevSharePct: 13.9, jevConf: 0.94, x: 990, y: 820, width: 410 },
  { kind: "dxf_frame", label: "基码与纸样", gate: "pattern", jevSharePct: 12.3, jevConf: 0.90, x: 990, y: 220, width: 440 },
  { kind: "sleeve_armhole", label: "袖型与袖口", gate: "sleeve", jevSharePct: 10.7, jevConf: 0.93, x: -460, y: 560, width: 390 },
  { kind: "strap_shoulder", label: "肩带锚点", gate: "trim", jevSharePct: 11.6, jevConf: 0.91, x: -1340, y: 300, width: 380 },
  { kind: "view_pair", label: "正背视图", gate: "views", jevSharePct: 10.4, jevConf: 0.83, x: 500, y: -180, width: 450 },
  { kind: "silhouette_stage", label: "廓形与衣长", gate: "silhouette", jevSharePct: 9.1, jevConf: 0.88, x: 500, y: 440, width: 410 },
  { kind: "ruching_pleats", label: "抽褶与打褶", gate: "trim", jevSharePct: 6.7, jevConf: 0.73, x: 1480, y: 660, width: 390 },
  { kind: "corset_shaping", label: "鱼骨与省道", gate: "silhouette", jevSharePct: 4.9, jevConf: 1.0, x: -1340, y: 680, width: 380 },
  { kind: "closure_studio", label: "穿脱开合", gate: "closure", jevSharePct: 2.4, jevConf: 0.91, x: -900, y: 540, width: 390 },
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

const PRESET_LABELS = Object.fromEntries(
  FIXED_PRESET_CATALOG.map((p) => [p.kind, p.label]),
) as Record<FixedPresetKind, string>;

const ELEMENT_LAYOUT: Record<
  Exclude<ElementKind, "source_board">,
  { x: number; y: number; width: number; gate?: GateKey; label: string }
> = {
  ...Object.fromEntries(
    FIXED_PRESET_CATALOG.map((p) => [
      p.kind,
      { x: p.x, y: p.y, width: p.width, gate: p.gate, label: p.label },
    ]),
  ),
  image_approval: {
    x: 1020,
    y: 0,
    width: 480,
    label: "视觉签核",
  },
  ready_seal: {
    x: 1540,
    y: 0,
    width: 440,
    label: "交付图包",
  },
} as Record<
  Exclude<ElementKind, "source_board">,
  { x: number; y: number; width: number; gate?: GateKey; label: string }
>;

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
      width: 448,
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
  if (!url.startsWith("blob:")) return null;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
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

export function App() {
  const [customProjects, setCustomProjects] = useState<SamplePreset[]>([]);
  const [presetId, setPresetId] = useState<string>(SAMPLE_PRESETS[0].id);
  const provider: ProviderId = "luna-decisions";
  const [garment, setGarment] = useState<GarmentPackage>(() => ({
    ...SAMPLE_PRESETS[0].garment,
  }));
  const [nodes, setNodes] = useState<CanvasNode[]>(initialNodes);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>("source_board");
  const [camera, setCamera] = useState<CameraState>(() =>
    centerCameraForNodes(initialNodes()),
  );
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<FixedPresetKind>("view_pair");

  // Explicit Finite State Machines (1-to-1 with tla/*.tla specifications)
  const [evalMachine, dispatchEval] = useReducer(
    evaluationTransition,
    undefined,
    createInitialEvaluationState,
  );
  const [approvalMachine, dispatchApproval] = useReducer(
    visualApprovalTransition,
    Boolean(SAMPLE_PRESETS[0].garment.backImage),
    createInitialVisualApprovalState,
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
  const handoffSeqRef = useRef(0);
  const approvalMachineRef = useRef(approvalMachine);
  approvalMachineRef.current = approvalMachine;
  const handoffMachineRef = useRef(handoffMachine);
  handoffMachineRef.current = handoffMachine;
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

  const resetApprovalMachine = useCallback((hasBackImage: boolean) => {
    approvalSeqRef.current += 1;
    dispatchApproval({ type: "RESET", hasBackImage });
  }, []);

  useEffect(() => {
    if (workspaceStarted.current) return;
    workspaceStarted.current = true;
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
        handoffPack: handoffMachine,
        workspaceChrome: chromeMachine,
      }),
    };
  }, [evalMachine, approvalMachine, handoffMachine, chromeMachine]);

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

  const runEvaluation = useCallback(
    async (
      targetGarment: GarmentPackage,
      targetProvider: ProviderId,
      message?: string,
      triggerLabel?: string,
    ) => {
      const seq = ++evalSeqRef.current;
      dispatchEval({ type: "START" });
      trackWorkspace("eval_started", targetGarment.id);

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
          }),
        });

        const data = (await response.json()) as EvaluationResponse & {
          error?: string;
        };
        if (!response.ok) {
          throw new Error(data.error || `HTTP ${response.status}`);
        }
        if (seq !== evalSeqRef.current) return;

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
        const spec = ELEMENT_LAYOUT[targetKind];
        if (routingOutcome === "split_disambiguation") {
          setStatusLine(
            `${data.label} · 置信度 ${Math.round(data.routedConfidence * 100)}%（<75% 请点选目标卡）`,
          );
        } else {
          setStatusLine(
            triggerLabel
              ? `${data.label} · ${triggerLabel}`
              : `${data.label} · 下一步 ${spec.label}`,
          );
        }
        spawnOrFocusElement(targetKind, targetProvider, true, targetGarment.id);
      } catch (err) {
        if (seq !== evalSeqRef.current) return;
        dispatchEval({
          type: "FAIL",
          seq,
          error: err instanceof Error ? err.message : "核验请求失败，请重试",
        });
      }
    },
    [spawnOrFocusElement],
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
      setGarment(fresh);
      const base = initialNodes();
      setNodes(base);
      setFocusedNodeId("source_board");
      setCamera(centerCameraForNodes(base));
      resetEvaluationMachine();
      resetApprovalMachine(Boolean(fresh.backImage));
      invalidateHandoffMachine();
      setStatusLine(
        !fresh.frontImage && !fresh.dxfPreview
          ? "空白项目 · 拖入图片或 .dxf"
          : null,
      );
    },
    [
      allPresets,
      invalidateHandoffMachine,
      resetApprovalMachine,
      resetEvaluationMachine,
    ],
  );

  const handleCreateNewProject = useCallback(() => {
    const seq = customProjects.length + 1;
    const id = `custom-${Date.now()}`;
    trackWorkspace("project_create_new", id);
    const title = `新建自定义项目 ${seq}`;
    const blankGarment: GarmentPackage = {
      id,
      title,
      subtitle: "拖入图片或 .dxf",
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
      baseColorName: "待采样主色",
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
      shortLabel: `自定义 · ${title}`,
      backAsset: "",
      garment: blankGarment,
    };
    setCustomProjects((prev) => [newPreset, ...prev]);
    setPresetId(id);
    setGarment(blankGarment);
    const base = initialNodes();
    setNodes(base);
    setFocusedNodeId("source_board");
    setCamera(centerCameraForNodes(base));
    resetEvaluationMachine();
    resetApprovalMachine(false);
    invalidateHandoffMachine();
    setStatusLine("空白项目 · 拖入图片或 .dxf");
  }, [
    customProjects.length,
    invalidateHandoffMachine,
    resetApprovalMachine,
    resetEvaluationMachine,
  ]);

  const syncCustomProject = useCallback((updated: GarmentPackage) => {
    setCustomProjects((prev) =>
      prev.map((p) =>
        p.id === updated.id
          ? {
              ...p,
              shortLabel: `自定义 · ${updated.title}`,
              garment: updated,
            }
          : p,
      ),
    );
  }, []);

  const handleConfirmPatch = useCallback(
    (patch: Partial<GarmentPackage>, triggerLabel: string, card: FixedPresetKind) => {
      const updated: GarmentPackage = { ...garment, ...patch };
      trackWorkspace("card_confirmed", garment.id, undefined, {
        cardKind: card, gateKey: ELEMENT_LAYOUT[card].gate,
      });
      setGarment(updated);
      syncCustomProject(updated);
      invalidateHandoffMachine();
      void runEvaluation(updated, provider, undefined, triggerLabel);
    },
    [garment, invalidateHandoffMachine, provider, runEvaluation, syncCustomProject],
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
                ? `本地实图 + ${garment.dxfName}`
                : "本地上传参考图 · Luna 多模态评审",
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
      invalidateHandoffMachine();
      void runEvaluation(
        updated,
        provider,
        undefined,
        side === "front" ? `已载入正面图 ${file.name}` : `已载入背面图 ${file.name}`,
      );
      if (side === "front" && !garment.colorConfirmed) {
        void sampleDominantGarmentColor(url).then((sampled) => {
          if (!sampled) return;
          setGarment((prev) => {
            if (prev.frontImage !== url || prev.colorConfirmed) return prev;
            const next = {
              ...prev,
              baseColorHex: sampled.hex,
              baseColorName: sampled.name,
            };
            syncCustomProject(next);
            return next;
          });
        });
      }
    },
    [garment, invalidateHandoffMachine, provider, runEvaluation, syncCustomProject],
  );

  const handleUploadDxf = useCallback(
    async (file: File) => {
      const text = await file.text();
      const parsed = parseDxfText(file.name, text);
      trackWorkspace("asset_upload_dxf", garment.id);
      const stem = file.name.replace(/\.[^.]+$/, "");
      const keepExistingTitle =
        Boolean(garment.frontImage) && !garment.title.startsWith("新建自定义项目");
      const updated: GarmentPackage = {
        ...garment,
        title: keepExistingTitle ? garment.title : stem,
        subtitle: garment.frontImage
          ? `本地实图 + ${file.name}`
          : `本地 DXF 纸样（${parsed.entityCount} 条矢量）· Luna 多模态评审`,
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
      void runEvaluation(updated, provider, undefined, `已载入 ${file.name}`);
    },
    [
      garment,
      invalidateHandoffMachine,
      provider,
      runEvaluation,
      spawnOrFocusElement,
      syncCustomProject,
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
          notes.push(`正面图 ${frontFile.name}`);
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
          notes.push(`背面图 ${backFile.name}`);
          photoSides.push("back");
        }
      }

      if (dxfFile) {
        const text = await dxfFile.text();
        const parsed = parseDxfText(dxfFile.name, text);
        nextGarment = {
          ...nextGarment,
          title:
            nextGarment.title.startsWith("新建自定义项目")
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
        nextGarment = {
          ...nextGarment,
          subtitle: `本地载入：${notes.join(" + ")}`,
        };
        setGarment(nextGarment);
        syncCustomProject(nextGarment);
        invalidateHandoffMachine();
        void runEvaluation(
          nextGarment,
          provider,
          undefined,
          `已拖入 ${notes.join(" + ")}`,
        );
      }
    },
    [
      garment,
      handleAttachFile,
      invalidateHandoffMachine,
      provider,
      runEvaluation,
      spawnOrFocusElement,
      syncCustomProject,
    ],
  );

  const openImageApproval = useCallback(
    (group?: ApprovalGroup, preset?: ApprovalPresetId, draftNote?: string) => {
      trackWorkspace("approval_card_opened", presetId, { approvalPreset: preset });
      dispatchApproval({
        type: "CONFIGURE",
        group,
        preset,
        draftNote,
      });
      spawnOrFocusElement("image_approval", provider, true);
    },
    [presetId, provider, spawnOrFocusElement],
  );

  const runApprovalGeneration = useCallback(
    async (
      targetPreset: ApprovalPresetId,
      revisionNote: string,
      isRejectRegen: boolean,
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
        const refUrl =
          targetPreset === "back_closure_macro" && garment.backImage
            ? garment.backImage
            : garment.frontImage;
        const referenceImageDataUrl = await blobUrlToDataUrl(refUrl);

        const response = await fetch("/api/generate-approval-image", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getTelemetryHeaders() },
          body: JSON.stringify({
            garment: {
              ...garment,
              dxfPreview: undefined,
              approvalArtifact: undefined,
              approvalGallery: undefined,
            },
            presetId: targetPreset,
            revisionNote,
            referenceImageDataUrl: referenceImageDataUrl || undefined,
          }),
        });

        const rawText = await response.text();
        let data: (ApprovalArtifact & { error?: string }) | null = null;
        try {
          data = rawText
            ? (JSON.parse(rawText) as ApprovalArtifact & { error?: string })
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
        if (seq !== approvalSeqRef.current) return;

        dispatchApproval({ type: "GENERATE_SUCCEED", seq, artifact: data });
        setGarment((prev) => ({
          ...prev,
          humanApproved: false,
          approvalArtifact: { ...data, status: "pending" },
        }));
        setStatusLine(
          `Pi Codex OAuth · 已生成 ${data.storyCode} ${data.focusLabel}（待人工签核）`,
        );
      } catch (err) {
        if (seq !== approvalSeqRef.current) return;
        dispatchApproval({
          type: "GENERATE_FAIL",
          seq,
          error:
            err instanceof Error
              ? err.message
              : "视觉签核图生成失败，请检查 Pi Codex OAuth 登录状态",
        });
      }
    },
    [garment, provider, spawnOrFocusElement],
  );

  const handleGenerateApprovalImage = useCallback(
    async (targetPreset: ApprovalPresetId, revisionNote: string) => {
      await runApprovalGeneration(targetPreset, revisionNote, false);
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
      const updated: GarmentPackage = {
        ...garment,
        backImage: art.imageUrl,
        viewsConfirmed: true,
        backNote: hadBackImage
          ? "Pi Codex 重绘同款背面（已人工批准替换）"
          : "Pi Codex 补全同款背面（已人工批准）",
        humanApproved: true,
        approvalArtifact: approvedArtifact,
        approvalGallery: nextGallery,
      };
      setGarment(updated);
      syncCustomProject(updated);
      setStatusLine(
        hadBackImage
          ? "已用最新签核图替换同款背面图"
          : "已人工批准同款背面图并解除缺图阻塞",
      );
      void runEvaluation(
        updated,
        provider,
        undefined,
        hadBackImage ? "背面图重绘并人工批准替换" : "背面图补全并人工批准",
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
    setStatusLine("关键部件视觉图已人工批准 · 已加入零上下文交付图包");
    spawnOrFocusElement("ready_seal", provider, true);
  }, [
    garment,
    invalidateHandoffMachine,
    provider,
    runEvaluation,
    spawnOrFocusElement,
    syncCustomProject,
  ]);

  const handleRejectAndRegenerate = useCallback(
    (revisionNote: string) => {
      const targetPreset = approvalMachineRef.current.preset;
      void runApprovalGeneration(targetPreset, revisionNote, true);
    },
    [runApprovalGeneration],
  );

  const handleExportReviewSheet = useCallback(() => {
    const art = garment.approvalArtifact;
    if (!art) return;
    const resolveExportSrc = (src: string) =>
      /^(data:|blob:|https?:\/\/)/i.test(src)
        ? src
        : `${window.location.origin}${src}`;
    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>Atelier Gate 外部视觉签核单 - ${garment.title}</title>
<style>
  body { margin: 0; padding: 32px; background: #f6f5f0; color: #111214; font-family: -apple-system, BlinkMacSystemFont, "Noto Sans SC", sans-serif; }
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
    <h1>${garment.title} · 关键部件视觉签核单</h1>
    <div class="meta">场景：${art.storyCode} ${art.focusLabel} · 模型：${art.model} · 授权：${art.authSource} · 分辨率：${art.size}</div>
    <div class="grid">
      <figure>
        <img src="${resolveExportSrc(garment.frontImage)}" alt="参考原图" />
        <figcaption>原始参考图</figcaption>
      </figure>
      <figure>
        <img src="${resolveExportSrc(art.imageUrl)}" alt="${art.focusLabel}" />
        <figcaption>签核定版图（${art.storyCode}）</figcaption>
      </figure>
    </div>
    <div class="receipt">人工签核状态：${garment.humanApproved ? "已批准进入起版" : "待审稿确认"} · SHA-256：${art.sha256}</div>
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
  }, [garment]);

  const handleTalkSend = useCallback(
    (message: string) => {
      trackWorkspace("talk_prompt_sent", garment.id);
      if (message.includes("补齐同款背面图") && !garment.backImage) {
        handleConfirmPatch(
          {
            backImage: currentPreset.backAsset,
            viewsConfirmed: true,
            backNote: "同款背面参考图",
          },
          "已补齐背面图",
          "view_pair",
        );
        return;
      }
      // Strictly manual trigger: open ImageApprovalNode pre-configured, never auto-run image generation
      if (
        /签核图|视觉签核|效果图|生成.*图|成衣图|补全背面|3d.*靶标|靶标图|审稿单|image.?gen|approval.?image/i.test(
          message,
        )
      ) {
        const mapped: [ApprovalGroup, ApprovalPresetId] = /缺背|补全背|背面图/.test(
          message,
        )
          ? ["missing_view", "missing_back"]
          : /去遮挡|遮挡|盘发/.test(message)
            ? ["missing_view", "unoccluded_front"]
            : /斜拍|转正/.test(message)
              ? ["missing_view", "front_straighten"]
              : /线稿/.test(message)
                ? ["missing_view", "sketch_to_real"]
                : /抽褶|打褶/.test(message)
                  ? ["part_macro", "ruching_knot_macro"]
                  : /鱼骨|胸杯/.test(message)
                    ? ["part_macro", "corset_boning_macro"]
                    : /蕾丝|网纱|透度/.test(message)
                      ? ["part_macro", "lace_sheer_macro"]
                      : /后背|拉链|绑带/.test(message)
                        ? ["part_macro", "back_closure_macro"]
                        : /3d|靶标|白底/i.test(message)
                          ? ["final_handoff", "style3d_target"]
                          : /基码|尺码/.test(message)
                            ? ["final_handoff", "size_base_fit"]
                            : /审稿|买手|客户/.test(message)
                              ? ["final_handoff", "external_review_sheet"]
                              : ["final_handoff", "final_signoff"];
        openImageApproval(mapped[0], mapped[1], message);
        setStatusLine("已打开视觉签核卡 · 请核对后手动点击生成");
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
            headers: { "Content-Type": "application/json", ...getTelemetryHeaders() },
            body: JSON.stringify({
              garment: {
                ...garment,
                dxfPreview: undefined,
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
              err instanceof Error ? err.message : "打包零上下文交付图包失败",
          });
          return;
        }
      }

      if (action === "zip") {
        const link = document.createElement("a");
        link.href = receipt.zipUrl;
        link.download = `${receipt.packId}-handoff-pack.zip`;
        link.click();
        trackWorkspace("handoff_pack_downloaded", garment.id, { format: "zip" });
        trackWorkspace("card_confirmed", garment.id, undefined, { cardKind: "ready_seal" });
        setStatusLine(
          `已导出零上下文交付图包（${receipt.imageCount} 张图 · ${(receipt.zipBytes / 1024).toFixed(0)} KB）`,
        );
      } else {
        window.open(receipt.galleryUrl, "_blank", "noopener,noreferrer");
        setStatusLine(
          `已打开零上下文交付图库画廊（${receipt.imageCount} 张内嵌原图）`,
        );
      }
    },
    [evaluation, garment],
  );

  const activeGate = useMemo<GateKey | null>(() => {
    const node = nodes.find((n) => n.id === focusedNodeId);
    return node?.gate ?? null;
  }, [nodes, focusedNodeId]);

  // Strict 2-condition hint policy computed by explicit VisualApprovalMachine selector
  const imageHint = useMemo(
    () => computeVisualApprovalHint(garment, passedCount, approvalMachine),
    [approvalMachine, garment, passedCount],
  );

  return (
    <div
      data-eval-phase={evalMachine.phase}
      data-approval-phase={approvalMachine.phase}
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
            aria-label="切换成衣样例"
            title={currentPreset.shortLabel}
            value={presetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
            className="hidden max-w-[180px] cursor-pointer truncate rounded-full border-none bg-transparent px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink)] outline-none transition-colors duration-150 hover:bg-[var(--surface-subtle)] md:block"
          >
            {allPresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.shortLabel}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => dispatchChrome({ type: "TOGGLE_CATALOG" })}
            className="hidden cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] md:inline-flex"
          >
            <Menu className="size-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
            <span className="whitespace-nowrap">16 预存卡</span>
          </button>

          <button
            type="button"
            onClick={handleCreateNewProject}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--ink)] px-3 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90"
          >
            <Plus className="size-3.5" strokeWidth={2.4} aria-hidden="true" />
            <span className="whitespace-nowrap">新建项目</span>
          </button>
        </div>

        {/* Right: Luna Decisions Expand + Minimal Utilities + Primary Action Pill */}
        <div
          className="pointer-events-auto flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)]/92 p-1 pl-2.5 backdrop-blur-md"
          style={{ boxShadow: "var(--shadow-float)" }}
        >
          <button
            type="button"
            onClick={() => dispatchChrome({ type: "OPEN_REVIEW_PANEL" })}
            aria-label="展开 Luna Decisions 多模态评审面板"
            title="展开 Luna 评审"
            className="flex cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1.5 atelier-sm font-semibold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
          >
            <span
              className="size-2 rounded-full bg-[var(--pass)]"
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">Luna Decisions</span>
            <Maximize2
              className="size-3.5 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() =>
              openImageApproval(
                imageHint?.group ??
                  (garment.backImage ? "final_handoff" : "missing_view"),
                imageHint?.preset ??
                  (garment.backImage ? "final_signoff" : "missing_back"),
              )
            }
            aria-label="打开 AI 视觉签核生图卡"
            title="AI 生图签核"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1.5 atelier-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-subtle)]"
          >
            <Sparkles
              className="size-3.5 text-[var(--accent)]"
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">AI 生图</span>
          </button>

          <button
            type="button"
            onClick={() => dispatchChrome({ type: "TOGGLE_DESKTOP_TRAY" })}
            aria-pressed={chromeMachine.desktopTrayPhase !== "closed"}
            aria-label="切换底部步进托盘"
            title="底部托盘"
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
            aria-label="重置当前画布"
            title="重置画布"
            className="hidden size-8 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] md:flex"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() =>
              passedCount === TOTAL_GATES
                ? void handleBuildHandoffPack("zip")
                : void runEvaluation(garment, provider)
            }
            className="hidden cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 atelier-sm font-semibold text-white transition-opacity duration-150 hover:opacity-90 sm:inline-flex"
            style={{
              backgroundColor:
                passedCount === TOTAL_GATES ? "var(--pass)" : "var(--ink)",
            }}
          >
            {passedCount === TOTAL_GATES ? (
              <Check className="size-3.5" strokeWidth={2.6} aria-hidden="true" />
            ) : null}
            <span>{passedCount === TOTAL_GATES ? "导出图包" : "完成"}</span>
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
              <h2 className="atelier-heading">预存卡库</h2>
              <button
                type="button"
                onClick={() => dispatchChrome({ type: "CLOSE_OVERLAY" })}
                aria-label="关闭预存卡库"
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
                      {item.label}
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
                  视觉签核
                </span>
                <span
                  className="atelier-sm font-medium"
                  style={{
                    color: garment.humanApproved ? "var(--pass)" : "var(--accent)",
                  }}
                >
                  {garment.humanApproved ? "已批" : "手动"}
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
        humanApproved={Boolean(garment.humanApproved)}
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
                  onSelectPreset={(preset) =>
                    spawnOrFocusElement(preset, provider, true)
                  }
                  onAddPin={(pin) => {
                    trackWorkspace("photo_pin_added", garment.id, undefined, { gateKey: pin.gate, cardKind: pin.preset });
                    const updated: GarmentPackage = {
                      ...garment,
                      pins: [...garment.pins, pin],
                    };
                    setGarment(updated);
                    syncCustomProject(updated);
                    invalidateHandoffMachine();
                    setStatusLine(`已在图上标注：${pin.label}`);
                    if (pin.preset) {
                      spawnOrFocusElement(pin.preset, provider, true);
                    }
                  }}
                  onUploadPhoto={handleUploadPhoto}
                  onUploadDxf={(file) => void handleUploadDxf(file)}
                  onExpandReview={() =>
                    dispatchChrome({ type: "OPEN_REVIEW_PANEL" })
                  }
                  onRunCheck={() => void runEvaluation(garment, provider)}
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
                />
              );
            case "color_sampling":
              return (
                <ColorSamplingNode
                  garment={garment}
                  probability={gates.color}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "silhouette_stage":
              return (
                <SilhouetteStageNode
                  garment={garment}
                  probability={gates.silhouette}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "hem_occlusion":
              return (
                <HemOcclusionNode
                  garment={garment}
                  probability={gates.silhouette}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "sleeve_armhole":
              return (
                <SleeveArmholeNode
                  garment={garment}
                  probability={gates.sleeve}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "surface_splicing":
              return (
                <SurfaceSplicingNode
                  garment={garment}
                  probability={gates.fabric}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "strap_shoulder":
              return (
                <StrapShoulderNode
                  garment={garment}
                  probability={gates.trim}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "corset_shaping":
              return (
                <CorsetShapingNode
                  garment={garment}
                  probability={gates.silhouette}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "ruching_pleats":
              return (
                <RuchingPleatsNode
                  garment={garment}
                  probability={gates.trim}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "fabric_drape":
              return (
                <FabricDrapeNode
                  garment={garment}
                  probability={gates.fabric}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "closure_studio":
              return (
                <ClosureStudioNode
                  garment={garment}
                  probability={gates.closure}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
                />
              );
            case "landmark_pins":
              return (
                <LandmarkPinsNode
                  garment={garment}
                  probability={gates.trim}
                  dragHandleProps={dragHandleProps}
                  onConfirm={confirm}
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
                  key={`${garment.id}-${approvalMachine.draftNote}`}
                  garment={garment}
                  approvalState={approvalMachine}
                  hintReason={imageHint?.kind ?? null}
                  dragHandleProps={dragHandleProps}
                  onSelectGroup={(group, firstPreset) =>
                    dispatchApproval({
                      type: "SELECT_GROUP",
                      group,
                      firstPreset,
                    })
                  }
                  onSelectPreset={(preset) =>
                    dispatchApproval({ type: "SELECT_PRESET", preset })
                  }
                  onSetViewMode={(viewMode) =>
                    dispatchApproval({ type: "SET_VIEW_MODE", viewMode })
                  }
                  onGenerate={(preset, note) =>
                    void handleGenerateApprovalImage(preset, note)
                  }
                  onApprove={handleApproveVisual}
                  onRejectAndRegenerate={handleRejectAndRegenerate}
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
                  dragHandleProps={dragHandleProps}
                  onExportZipPack={() => void handleBuildHandoffPack("zip")}
                  onOpenGallery={() => void handleBuildHandoffPack("gallery")}
                  onOpenImageApproval={() =>
                    openImageApproval("final_handoff", "final_signoff")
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
        presetLabels={PRESET_LABELS}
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
        onRunReview={() => void runEvaluation(garment, provider)}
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
            松手载入图片或 .dxf
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default App;
