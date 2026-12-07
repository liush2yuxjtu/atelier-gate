import { Check, Maximize2, Menu, PanelBottom, Plus, RotateCcw, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useMemo,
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
import { SAMPLE_PRESETS, type SamplePreset } from "./lib/samples";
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
  GateProbabilities,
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

const TOTAL_GATES = 8;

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

const EMPTY_GATES: GateProbabilities = {
  views: 0,
  color: 0,
  fabric: 0,
  trim: 0,
  sleeve: 0,
  silhouette: 0,
  closure: 0,
  pattern: 0,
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
  const [evaluation, setEvaluation] = useState<EvaluationResponse | null>(null);
  const [gates, setGates] = useState<GateProbabilities>(EMPTY_GATES);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const [errorLine, setErrorLine] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [reviewPanelOpen, setReviewPanelOpen] = useState(false);
  const [desktopTrayOpen, setDesktopTrayOpen] = useState(false);
  const [tourStep, setTourStep] = useState<0 | 1 | 2>(0);
  const [activePreset, setActivePreset] = useState<FixedPresetKind>("view_pair");
  const [approvalGroup, setApprovalGroup] =
    useState<ApprovalGroup>("missing_view");
  const [approvalPreset, setApprovalPreset] =
    useState<ApprovalPresetId>("missing_back");
  const [approvalDraftNote, setApprovalDraftNote] = useState("");
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageGenError, setImageGenError] = useState<string | null>(null);
  const [handoffPack, setHandoffPack] = useState<HandoffPackReceipt | null>(
    null,
  );
  const [isPackingHandoff, setIsPackingHandoff] = useState(false);

  const evalSeqRef = useRef(0);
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
    ) => {
      const spec = ELEMENT_LAYOUT[kind];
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
    [],
  );

  const runEvaluation = useCallback(
    async (
      targetGarment: GarmentPackage,
      targetProvider: ProviderId,
      message?: string,
      triggerLabel?: string,
    ) => {
      const seq = ++evalSeqRef.current;
      setIsEvaluating(true);
      setErrorLine(null);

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
          headers: { "Content-Type": "application/json" },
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

        setEvaluation(data);
        setGates(data.gates);

        // Two-stage fixed-bucket routing: if a designer message routed with >= 0.75 confidence
        // to one of the converged specialist / CLO3D appended cards, spawn it directly on the infinite canvas.
        const specialistCards = new Set<FixedPresetKind>([
          "color_sampling",
          "hem_occlusion",
          "surface_splicing",
          "sleeve_armhole",
          "strap_shoulder",
          "corset_shaping",
          "ruching_pleats",
        ]);
        const targetKind: Exclude<ElementKind, "source_board"> =
          message &&
          data.routedPreset &&
          !data.uncertainSplit &&
          specialistCards.has(data.routedPreset)
            ? data.routedPreset
            : data.nextElement;

        const spec = ELEMENT_LAYOUT[targetKind];
        if (message && data.uncertainSplit) {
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
        spawnOrFocusElement(targetKind, targetProvider, true);
      } catch (err) {
        if (seq !== evalSeqRef.current) return;
        setErrorLine(
          err instanceof Error ? err.message : "核验请求失败，请重试",
        );
      } finally {
        if (seq === evalSeqRef.current) {
          setIsEvaluating(false);
        }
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
    (nextId: string) => {
      const found = allPresets.find((p) => p.id === nextId);
      if (!found) return;
      setPresetId(found.id);
      const fresh = { ...found.garment };
      setGarment(fresh);
      const base = initialNodes();
      setNodes(base);
      setFocusedNodeId("source_board");
      setCamera(centerCameraForNodes(base));
      setGates(EMPTY_GATES);
      setEvaluation(null);
      setStatusLine(
        !fresh.frontImage && !fresh.dxfPreview
          ? "空白项目 · 拖入图片或 .dxf"
          : null,
      );
      setImageGenError(null);
      setApprovalDraftNote("");
      setApprovalGroup(fresh.backImage ? "final_handoff" : "missing_view");
      setApprovalPreset(fresh.backImage ? "final_signoff" : "missing_back");
      setHandoffPack(null);
    },
    [allPresets],
  );

  const handleCreateNewProject = useCallback(() => {
    const seq = customProjects.length + 1;
    const id = `custom-${Date.now()}`;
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
      garmentLength: "hip",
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
    setGates(EMPTY_GATES);
    setEvaluation(null);
    setErrorLine(null);
    setImageGenError(null);
    setApprovalDraftNote("");
    setApprovalGroup("missing_view");
    setApprovalPreset("missing_back");
    setHandoffPack(null);
    setStatusLine("空白项目 · 拖入图片或 .dxf");
  }, [customProjects.length]);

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
    (patch: Partial<GarmentPackage>, triggerLabel: string) => {
      const updated: GarmentPackage = { ...garment, ...patch };
      setGarment(updated);
      syncCustomProject(updated);
      setHandoffPack(null);
      void runEvaluation(updated, provider, undefined, triggerLabel);
    },
    [garment, provider, runEvaluation, syncCustomProject],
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
      setGarment(updated);
      syncCustomProject(updated);
      setHandoffPack(null);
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
    [garment, provider, runEvaluation, syncCustomProject],
  );

  const handleUploadDxf = useCallback(
    async (file: File) => {
      const text = await file.text();
      const parsed = parseDxfText(file.name, text);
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
      setHandoffPack(null);
      spawnOrFocusElement("dxf_frame", provider, true);
      void runEvaluation(updated, provider, undefined, `已载入 ${file.name}`);
    },
    [garment, provider, runEvaluation, spawnOrFocusElement, syncCustomProject],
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
      setIsDraggingFile(false);
      const files = Array.from(event.dataTransfer.files || []);
      if (files.length === 0) return;
      if (files.length === 1) {
        handleAttachFile(files[0]);
        return;
      }

      const dxfFile = files.find((f) => f.name.toLowerCase().endsWith(".dxf"));
      const imageFiles = files.filter((f) => f.type.startsWith("image/"));
      let nextGarment: GarmentPackage = { ...garment };
      const notes: string[] = [];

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
        nextGarment = {
          ...nextGarment,
          subtitle: `本地载入：${notes.join(" + ")}`,
        };
        setGarment(nextGarment);
        syncCustomProject(nextGarment);
        setHandoffPack(null);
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
      provider,
      runEvaluation,
      spawnOrFocusElement,
      syncCustomProject,
    ],
  );

  const openImageApproval = useCallback(
    (group?: ApprovalGroup, preset?: ApprovalPresetId, draftNote?: string) => {
      if (group) setApprovalGroup(group);
      if (preset) setApprovalPreset(preset);
      if (typeof draftNote === "string") setApprovalDraftNote(draftNote);
      setImageGenError(null);
      spawnOrFocusElement("image_approval", provider, true);
    },
    [provider, spawnOrFocusElement],
  );

  const handleGenerateApprovalImage = useCallback(
    async (presetId: ApprovalPresetId, revisionNote: string) => {
      setIsGeneratingImage(true);
      setImageGenError(null);
      setApprovalPreset(presetId);
      spawnOrFocusElement("image_approval", provider, true);

      try {
        const refUrl =
          presetId === "back_closure_macro" && garment.backImage
            ? garment.backImage
            : garment.frontImage;
        const referenceImageDataUrl = await blobUrlToDataUrl(refUrl);

        const response = await fetch("/api/generate-approval-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            garment: {
              ...garment,
              dxfPreview: undefined,
              approvalArtifact: undefined,
              approvalGallery: undefined,
            },
            presetId,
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

        setGarment((prev) => ({
          ...prev,
          humanApproved: false,
          approvalArtifact: data,
        }));
        setStatusLine(
          `Pi Codex OAuth · 已生成 ${data.storyCode} ${data.focusLabel}（待人工签核）`,
        );
      } catch (err) {
        setImageGenError(
          err instanceof Error
            ? err.message
            : "视觉签核图生成失败，请检查 Pi Codex OAuth 登录状态",
        );
      } finally {
        setIsGeneratingImage(false);
      }
    },
    [garment, provider, spawnOrFocusElement],
  );

  const handleApproveVisual = useCallback(() => {
    const art = garment.approvalArtifact;
    if (!art) return;

    const approvedArtifact: ApprovalArtifact = {
      ...art,
      status: "approved",
      approvedAt: Date.now(),
    };
    const nextGallery = [
      ...(garment.approvalGallery ?? []).filter(
        (a) =>
          a.presetId !== approvedArtifact.presetId &&
          a.id !== approvedArtifact.id,
      ),
      approvedArtifact,
    ];
    setHandoffPack(null);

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
  }, [garment, provider, runEvaluation, spawnOrFocusElement, syncCustomProject]);

  const handleRejectAndRegenerate = useCallback(
    (revisionNote: string) => {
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
      void handleGenerateApprovalImage(approvalPreset, revisionNote);
    },
    [approvalPreset, handleGenerateApprovalImage],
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
  }, [garment]);

  const handleTalkSend = useCallback(
    (message: string) => {
      if (message.includes("补齐同款背面图") && !garment.backImage) {
        handleConfirmPatch(
          {
            backImage: currentPreset.backAsset,
            viewsConfirmed: true,
            backNote: "同款背面参考图",
          },
          "已补齐背面图",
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
      setIsPackingHandoff(true);
      setErrorLine(null);
      try {
        let receipt = handoffPack;
        if (!receipt) {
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
            headers: { "Content-Type": "application/json" },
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
            zipBase64?: string;
            galleryHtml?: string;
          };
          if (!response.ok) {
            throw new Error(data.error || `HTTP ${response.status}`);
          }
          if (data.zipBase64) {
            const bin = atob(data.zipBase64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            data.zipUrl = URL.createObjectURL(
              new Blob([bytes], { type: "application/zip" }),
            );
          }
          if (data.galleryHtml) {
            data.galleryUrl = URL.createObjectURL(
              new Blob([data.galleryHtml], { type: "text/html;charset=utf-8" }),
            );
          }
          receipt = data;
          setHandoffPack(data);
        }

        if (action === "zip") {
          const link = document.createElement("a");
          link.href = receipt.zipUrl;
          link.download = `${receipt.packId}-handoff-pack.zip`;
          link.click();
          setStatusLine(
            `已导出零上下文交付图包（${receipt.imageCount} 张图 · ${(receipt.zipBytes / 1024).toFixed(0)} KB）`,
          );
        } else {
          window.open(receipt.galleryUrl, "_blank", "noopener,noreferrer");
          setStatusLine(
            `已打开零上下文交付图库画廊（${receipt.imageCount} 张内嵌原图）`,
          );
        }
      } catch (err) {
        setErrorLine(
          err instanceof Error ? err.message : "打包零上下文交付图包失败",
        );
      } finally {
        setIsPackingHandoff(false);
      }
    },
    [evaluation, garment, handoffPack],
  );

  const activeGate = useMemo<GateKey | null>(() => {
    const node = nodes.find((n) => n.id === focusedNodeId);
    return node?.gate ?? null;
  }, [nodes, focusedNodeId]);

  const passedCount = useMemo(
    () => Object.values(gates).filter((v) => v >= 0.72).length,
    [gates],
  );

  // Strict 2-condition hint policy: ONLY hint when inputs are missing (blocking progress) OR all 8 gates are ready to finalize
  const imageHint = useMemo<{
    kind: "missing_input" | "ready_finalize";
    label: string;
    group: ApprovalGroup;
    preset: ApprovalPresetId;
  } | null>(() => {
    if (!garment.frontImage && !garment.dxfPreview) {
      return null;
    }
    if (!garment.backImage) {
      return {
        kind: "missing_input",
        label: "缺背图 · 手动补全",
        group: "missing_view",
        preset: "missing_back",
      };
    }
    if (passedCount === TOTAL_GATES && !garment.humanApproved) {
      return {
        kind: "ready_finalize",
        label: "8/8 就绪 · 定稿签核",
        group: "final_handoff",
        preset: "final_signoff",
      };
    }
    return null;
  }, [
    garment.backImage,
    garment.dxfPreview,
    garment.frontImage,
    garment.humanApproved,
    passedCount,
  ]);

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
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
            onClick={() => setCatalogOpen((prev) => !prev)}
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
            onClick={() => setReviewPanelOpen(true)}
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
            onClick={() => setDesktopTrayOpen((prev) => !prev)}
            aria-pressed={desktopTrayOpen}
            aria-label="切换底部步进托盘"
            title="底部托盘"
            className="hidden size-8 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 hover:bg-[var(--surface-subtle)] md:flex"
            style={{
              color: desktopTrayOpen ? "var(--accent)" : "var(--ink-muted)",
              backgroundColor: desktopTrayOpen ? "var(--accent-soft)" : undefined,
            }}
          >
            <PanelBottom className="size-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => handleSelectPreset(presetId)}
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
                onClick={() => setCatalogOpen(false)}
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
                      setCatalogOpen(false);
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
                    imageHint?.group ?? approvalGroup,
                    imageHint?.preset ?? approvalPreset,
                  );
                  setCatalogOpen(false);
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
        onFocusNode={(id) => setFocusedNodeId(id)}
        onFitView={() => setCamera(centerCameraForNodes(nodes))}
        renderNode={(node, dragHandleProps) => {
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
                    const updated: GarmentPackage = {
                      ...garment,
                      pins: [...garment.pins, pin],
                    };
                    setGarment(updated);
                    syncCustomProject(updated);
                    setHandoffPack(null);
                    setStatusLine(`已在图上标注：${pin.label}`);
                    if (pin.preset) {
                      spawnOrFocusElement(pin.preset, provider, true);
                    }
                  }}
                  onUploadPhoto={handleUploadPhoto}
                  onUploadDxf={(file) => void handleUploadDxf(file)}
                  onExpandReview={() => setReviewPanelOpen(true)}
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
                  onConfirm={handleConfirmPatch}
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
                  onConfirm={handleConfirmPatch}
                />
              );
            case "silhouette_stage":
              return (
                <SilhouetteStageNode
                  garment={garment}
                  probability={gates.silhouette}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "hem_occlusion":
              return (
                <HemOcclusionNode
                  garment={garment}
                  probability={gates.silhouette}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "sleeve_armhole":
              return (
                <SleeveArmholeNode
                  garment={garment}
                  probability={gates.sleeve}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "surface_splicing":
              return (
                <SurfaceSplicingNode
                  garment={garment}
                  probability={gates.fabric}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "strap_shoulder":
              return (
                <StrapShoulderNode
                  garment={garment}
                  probability={gates.trim}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "corset_shaping":
              return (
                <CorsetShapingNode
                  garment={garment}
                  probability={gates.silhouette}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "ruching_pleats":
              return (
                <RuchingPleatsNode
                  garment={garment}
                  probability={gates.trim}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "fabric_drape":
              return (
                <FabricDrapeNode
                  garment={garment}
                  probability={gates.fabric}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "closure_studio":
              return (
                <ClosureStudioNode
                  garment={garment}
                  probability={gates.closure}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "landmark_pins":
              return (
                <LandmarkPinsNode
                  garment={garment}
                  probability={gates.trim}
                  dragHandleProps={dragHandleProps}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "dxf_frame":
              return (
                <DxfPatternNode
                  garment={garment}
                  probability={gates.pattern}
                  dragHandleProps={dragHandleProps}
                  onUploadDxf={(file) => void handleUploadDxf(file)}
                  onConfirm={handleConfirmPatch}
                />
              );
            case "image_approval":
              return (
                <ImageApprovalNode
                  key={`${garment.id}-${approvalDraftNote}`}
                  garment={garment}
                  artifact={garment.approvalArtifact ?? null}
                  activeGroup={approvalGroup}
                  activePreset={approvalPreset}
                  initialNote={approvalDraftNote}
                  isGenerating={isGeneratingImage}
                  errorLine={imageGenError}
                  hintReason={imageHint?.kind ?? null}
                  dragHandleProps={dragHandleProps}
                  onSelectGroup={setApprovalGroup}
                  onSelectPreset={setApprovalPreset}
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
        desktopTrayOpen={desktopTrayOpen}
        tourStep={tourStep}
        imageHint={imageHint ? { kind: imageHint.kind, label: imageHint.label } : null}
        onOpenImageHint={() => {
          if (imageHint) {
            openImageApproval(imageHint.group, imageHint.preset);
          }
        }}
        onTourNext={() => setTourStep(2)}
        onTourDismiss={() => setTourStep(0)}
        onStepPreset={(nextPreset) => {
          setActivePreset(nextPreset);
          spawnOrFocusElement(nextPreset, provider, true);
        }}
        onOpenCatalog={() => setCatalogOpen((prev) => !prev)}
        onQuickPatch={handleConfirmPatch}
        onSend={handleTalkSend}
        onAttachFile={handleAttachFile}
        onPickPreset={(preset) => spawnOrFocusElement(preset, provider, true)}
      />

      {/* Click-to-Expand Multimodal Luna Decisions Review Panel */}
      <LunaReviewPanel
        open={reviewPanelOpen}
        garment={garment}
        gates={gates}
        evaluation={evaluation}
        isEvaluating={isEvaluating}
        onClose={() => setReviewPanelOpen(false)}
        onRunReview={() => void runEvaluation(garment, provider)}
        onSendRevision={(message) => handleTalkSend(message)}
        onJumpToGate={(gate) => {
          setReviewPanelOpen(false);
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
