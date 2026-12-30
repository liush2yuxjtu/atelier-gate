import { BookOpen, Focus, Hand, Maximize2, Minus, Mouse, Plus, X } from "lucide-react";
import { motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useI18n } from "../../lib/i18n";
import {
  canvasPointerTransition,
  createInitialCanvasPointerState,
  type CanvasPointerMachineState,
} from "../../lib/machines";
import {
  attachSafariGestureZoom,
  classifyWheelIntent,
  createWheelGestureSession,
  useNavInputMode,
} from "../../lib/trackpadGestures";
import type { CanvasNode, GateProbabilities } from "../../lib/types";

export interface CameraState {
  x: number;
  y: number;
  scale: number;
}

interface InfiniteCanvasProps {
  nodes: CanvasNode[];
  focusedNodeId: string | null;
  gates: GateProbabilities;
  humanApproved: boolean;
  camera: CameraState;
  readingMode: "normal" | "large";
  readerOpen: boolean;
  onCameraChange: (next: CameraState) => void;
  onNodeMove: (id: string, x: number, y: number) => void;
  onFocusNode: (id: string) => void;
  onFitView: () => void;
  onZoomToNode: (id: string) => void;
  onToggleReadingMode: () => void;
  onToggleReader: (nodeId?: string) => void;
  getNodeLabel: (node: CanvasNode) => string;
  renderNode: (node: CanvasNode, dragHandleProps: {
    onPointerDown: (event: ReactPointerEvent) => void;
  }) => ReactNode;
}

const NODE_HEIGHT_ESTIMATE = 420;
const MIN_CANVAS_SCALE = 0.45;
const MAX_CANVAS_SCALE = 2.0;
const NOOP_DRAG_HANDLE = {
  onPointerDown: (_event: ReactPointerEvent) => {},
};

export function InfiniteCanvas({
  nodes,
  focusedNodeId,
  gates,
  humanApproved,
  camera,
  readingMode,
  readerOpen,
  onCameraChange,
  onNodeMove,
  onFocusNode,
  onFitView,
  onZoomToNode,
  onToggleReadingMode,
  onToggleReader,
  getNodeLabel,
  renderNode,
}: InfiniteCanvasProps) {
  const { t } = useI18n();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [navMode, setNavMode] = useNavInputMode();
  const navModeRef = useRef(navMode);
  navModeRef.current = navMode;
  const wheelSessionRef = useRef(createWheelGestureSession());
  const [spacePanning, setSpacePanning] = useState(false);
  const spacePanningRef = useRef(false);
  spacePanningRef.current = spacePanning;
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
    startCamX: number;
    startCamY: number;
  } | null>(null);
  const [pointerMachine, dispatchPointer] = useReducer(
    canvasPointerTransition,
    undefined,
    createInitialCanvasPointerState,
  );
  const pointerStateRef = useRef<CanvasPointerMachineState>(pointerMachine);
  pointerStateRef.current = pointerMachine;

  const handleTouchPinchDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== "touch") return;
      const target = event.target as HTMLElement;
      if (target.closest("[data-canvas-ui='true']")) return;
      if (target.closest("[data-reader-sheet='true']")) return;
      if (target.closest(".lv-stage, .lv-measure-stage")) return;
      const touches = activeTouchesRef.current;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size === 2) {
        event.preventDefault();
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore synthetic/canceled pointer capture errors
        }
        pointerStateRef.current = { phase: "idle" };
        dispatchPointer({ type: "POINTER_END" });
        const pts = Array.from(touches.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const cam = cameraRef.current;
        pinchRef.current = {
          startDist: Math.max(12, dist),
          startScale: cam.scale,
          startMidX: midX,
          startMidY: midY,
          startCamX: cam.x,
          startCamY: cam.y,
        };
      }
    },
    [],
  );

  const handleBackgroundPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement;
      if (target.closest("[data-canvas-ui='true']")) return;
      if (target.closest(".lv-stage, .lv-measure-stage")) return;

      if (event.pointerType === "touch") {
        if (activeTouchesRef.current.size >= 2) return;
      }

      const isMiddle = event.button === 1;
      const isSpaceDrag = spacePanningRef.current && event.button === 0;
      if (!isMiddle && !isSpaceDrag) {
        if (event.button !== 0) return;
        if (target.closest("[data-canvas-node='true']")) return;
      } else {
        event.preventDefault();
      }
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic/canceled pointer capture errors
      }
      const next = canvasPointerTransition(pointerStateRef.current, {
        type: "START_PAN",
        pointerId: event.pointerId,
        pointerX: event.clientX,
        pointerY: event.clientY,
        camX: camera.x,
        camY: camera.y,
      });
      pointerStateRef.current = next;
      dispatchPointer({
        type: "START_PAN",
        pointerId: event.pointerId,
        pointerX: event.clientX,
        pointerY: event.clientY,
        camX: camera.x,
        camY: camera.y,
      });
    },
    [camera.x, camera.y],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "touch") {
        const touches = activeTouchesRef.current;
        if (touches.has(event.pointerId)) {
          touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
        }
        if (touches.size === 2 && pinchRef.current) {
          event.preventDefault();
          const pts = Array.from(touches.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const midX = (pts[0].x + pts[1].x) * 0.5;
          const midY = (pts[0].y + pts[1].y) * 0.5;
          const p = pinchRef.current;
          const rect = viewportRef.current?.getBoundingClientRect();
          const left = rect ? rect.left : 0;
          const top = rect ? rect.top : 0;
          const nextScale = Math.min(
            MAX_CANVAS_SCALE,
            Math.max(MIN_CANVAS_SCALE, p.startScale * (dist / p.startDist)),
          );
          const startLocalX = p.startMidX - left;
          const startLocalY = p.startMidY - top;
          const worldX = (startLocalX - p.startCamX) / p.startScale;
          const worldY = (startLocalY - p.startCamY) / p.startScale;
          const curLocalX = midX - left;
          const curLocalY = midY - top;
          onCameraChange({
            scale: nextScale,
            x: curLocalX - worldX * nextScale,
            y: curLocalY - worldY * nextScale,
          });
          return;
        }
      }

      const current = pointerStateRef.current;
      if (current.phase === "dragging_node") {
        const dx = (event.clientX - current.pointerX) / camera.scale;
        const dy = (event.clientY - current.pointerY) / camera.scale;
        onNodeMove(
          current.nodeId,
          Math.round(current.startX + dx),
          Math.round(current.startY + dy),
        );
        return;
      }
      if (current.phase === "panning") {
        onCameraChange({
          ...camera,
          x: current.camX + (event.clientX - current.pointerX),
          y: current.camY + (event.clientY - current.pointerY),
        });
      }
    },
    [camera, onCameraChange, onNodeMove],
  );

  const handlePointerUp = useCallback((event?: ReactPointerEvent<HTMLDivElement>) => {
    if (event && event.pointerType === "touch") {
      const touches = activeTouchesRef.current;
      touches.delete(event.pointerId);
      if (touches.size < 2) {
        pinchRef.current = null;
      }
      if (touches.size === 1) {
        const [remainId, pt] = Array.from(touches.entries())[0];
        const cam = cameraRef.current;
        const next = canvasPointerTransition({ phase: "idle" }, {
          type: "START_PAN",
          pointerId: remainId,
          pointerX: pt.x,
          pointerY: pt.y,
          camX: cam.x,
          camY: cam.y,
        });
        pointerStateRef.current = next;
        dispatchPointer({
          type: "START_PAN",
          pointerId: remainId,
          pointerX: pt.x,
          pointerY: pt.y,
          camX: cam.x,
          camY: cam.y,
        });
        return;
      }
    } else if (!event) {
      activeTouchesRef.current.clear();
      pinchRef.current = null;
    }
    pointerStateRef.current = { phase: "idle" };
    dispatchPointer({ type: "POINTER_END" });
  }, []);

  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const zoomAroundCenter = useCallback(
    (nextScaleRaw: number) => {
      const nextScale = Math.min(
        MAX_CANVAS_SCALE,
        Math.max(MIN_CANVAS_SCALE, nextScaleRaw),
      );
      const cam = cameraRef.current;
      const el = viewportRef.current;
      const vw = el ? el.clientWidth : window.innerWidth;
      const vh = el ? el.clientHeight : window.innerHeight;
      const cx = vw / 2;
      const cy = vh / 2;
      const worldX = (cx - cam.x) / cam.scale;
      const worldY = (cy - cam.y) / cam.scale;
      onCameraChange({
        scale: nextScale,
        x: Math.round(cx - worldX * nextScale),
        y: Math.round(cy - worldY * nextScale),
      });
    },
    [onCameraChange],
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const zoomAtClientPoint = (factor: number, clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      const cam = cameraRef.current;
      const nextScale = Math.min(
        MAX_CANVAS_SCALE,
        Math.max(MIN_CANVAS_SCALE, cam.scale * factor),
      );
      const cursorX = clientX - rect.left;
      const cursorY = clientY - rect.top;
      const worldX = (cursorX - cam.x) / cam.scale;
      const worldY = (cursorY - cam.y) / cam.scale;
      onCameraChange({
        scale: nextScale,
        x: cursorX - worldX * nextScale,
        y: cursorY - worldY * nextScale,
      });
    };

    const onWheel = (event: WheelEvent) => {
      const target = event.target as HTMLElement | null;
      // Never hijack 3D Lite Viewer stages — they own their own non-passive wheel & pinch handlers
      if (target?.closest(".lv-stage, .lv-measure-stage")) return;
      // Keep Focus Reader & floating HUD completely isolated from background canvas pan/zoom
      if (target?.closest("[data-reader-sheet='true']") || target?.closest("[data-canvas-ui='true']")) {
        if (event.ctrlKey || event.metaKey) event.preventDefault();
        return;
      }
      // Allow scrollable panels inside cards to scroll naturally, while blocking accidental browser pinch-zoom
      const scrollable = target?.closest("[data-scrollable='true']") as HTMLElement | null;
      if (scrollable) {
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          return;
        }
        const canScrollY = scrollable.scrollHeight > scrollable.clientHeight + 1;
        const canScrollX = scrollable.scrollWidth > scrollable.clientWidth + 1;
        if (canScrollY || canScrollX) return;
      }

      event.preventDefault();
      const intent = classifyWheelIntent(event, navModeRef.current, wheelSessionRef.current);
      if (intent.kind === "absorb") return;
      if (intent.kind === "zoom") {
        zoomAtClientPoint(intent.factor, event.clientX, event.clientY);
        return;
      }
      const cam = cameraRef.current;
      onCameraChange({
        ...cam,
        x: cam.x - intent.dx,
        y: cam.y - intent.dy,
      });
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    const detachSafari = attachSafariGestureZoom(el, wheelSessionRef.current, (ratio, cx, cy) => {
      zoomAtClientPoint(ratio, cx || window.innerWidth / 2, cy || window.innerHeight / 2);
    });
    return () => {
      el.removeEventListener("wheel", onWheel);
      detachSafari();
    };
  }, [onCameraChange]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (event.code === "Space" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setSpacePanning(true);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "0") {
        onFitView();
      } else if (event.key === "1") {
        zoomAroundCenter(1);
      } else if (event.key === "=" || event.key === "+") {
        zoomAroundCenter(cameraRef.current.scale * 1.12);
      } else if (event.key === "-") {
        zoomAroundCenter(cameraRef.current.scale * 0.88);
      } else if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        onToggleReader();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") setSpacePanning(false);
    };
    const onBlur = () => setSpacePanning(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [onFitView, onToggleReader, zoomAroundCenter]);

  const sourceNode = useMemo(
    () => nodes.find((n) => n.kind === "source_board") ?? nodes[0],
    [nodes],
  );

  const edges = useMemo(() => {
    if (!sourceNode) return [];
    const srcRight = sourceNode.x + sourceNode.width;
    const srcLeft = sourceNode.x;
    const srcMidY = sourceNode.y + 300;

    return nodes
      .filter((n) => n.id !== sourceNode.id)
      .map((node) => {
        const isRight = node.x + node.width / 2 >= sourceNode.x + sourceNode.width / 2;
        const x1 = isRight ? srcRight : srcLeft;
        const y1 = srcMidY;
        const x2 = isRight ? node.x : node.x + node.width;
        const y2 = node.y + 120;
        const bend = Math.max(80, Math.abs(x2 - x1) * 0.42);
        const cx1 = isRight ? x1 + bend : x1 - bend;
        const cx2 = isRight ? x2 - bend : x2 + bend;
        const d = `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;
        const passed =
          node.kind === "image_approval"
            ? humanApproved
            : node.gate
              ? gates[node.gate] >= 0.72
              : node.kind === "ready_seal";
        const active = node.id === focusedNodeId;
        return { id: node.id, d, x1, y1, x2, y2, passed, active };
      });
  }, [nodes, sourceNode, gates, focusedNodeId, humanApproved]);

  const gridSpacing = Math.max(14, 28 * camera.scale);
  const gridOffsetX = ((camera.x % gridSpacing) + gridSpacing) % gridSpacing;
  const gridOffsetY = ((camera.y % gridSpacing) + gridSpacing) % gridSpacing;

  const minimapBounds = useMemo(() => {
    let minX = -200;
    let minY = -200;
    let maxX = 1100;
    let maxY = 700;
    for (const n of nodes) {
      minX = Math.min(minX, n.x - 120);
      minY = Math.min(minY, n.y - 120);
      maxX = Math.max(maxX, n.x + n.width + 120);
      maxY = Math.max(maxY, n.y + NODE_HEIGHT_ESTIMATE + 120);
    }
    return { minX, minY, width: maxX - minX, height: maxY - minY };
  }, [nodes]);

  const zoomLod =
    camera.scale < 0.65 ? "macro" : camera.scale < 0.85 ? "mid" : "detail";
  const counterScale = Math.min(1.85, Math.max(1, 1 / Math.max(MIN_CANVAS_SCALE, camera.scale)));
  const readerNode = useMemo(
    () =>
      nodes.find((n) => n.id === focusedNodeId) ??
      nodes[nodes.length - 1] ??
      nodes[0] ??
      null,
    [focusedNodeId, nodes],
  );

  const visualEditor = readerNode?.kind === "fabric_drape" || readerNode?.kind === "dxf_frame";

  return (
    <div
      ref={viewportRef}
      onPointerDownCapture={handleTouchPinchDown}
      onPointerDown={handleBackgroundPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      data-pointer-phase={pointerMachine.phase}
      data-zoom-lod={zoomLod}
      data-canvas-scale={camera.scale.toFixed(2)}
      data-canvas-pan={`${Math.round(camera.x)},${Math.round(camera.y)}`}
      data-nav-mode={navMode}
      className="relative h-full w-full overflow-hidden select-none"
      style={{
        cursor: pointerMachine.phase === "panning" ? "grabbing" : spacePanning ? "grab" : "grab",
        overscrollBehavior: "none",
        touchAction: "none",
        backgroundColor: "var(--bg-canvas)",
        backgroundImage: `radial-gradient(circle, var(--bg-dot) 1.25px, transparent 1.25px)`,
        backgroundSize: `${gridSpacing}px ${gridSpacing}px`,
        backgroundPosition: `${gridOffsetX}px ${gridOffsetY}px`,
      }}
    >
      {/* Clip the world below the header while keeping the camera origin fixed. */}
      <div
        data-canvas-world="true"
        className={`absolute inset-0 z-0${readerOpen ? " max-sm:invisible" : ""}${readerOpen && visualEditor ? " lg:invisible" : ""}`}
        style={{ clipPath: "inset(var(--workspace-header-height, 0px) 0 0)" }}
      >
        {/* Transformed World Layer */}
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={
            {
              transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.scale})`,
              willChange: "transform",
              "--canvas-scale": camera.scale,
            } as CSSProperties
          }
        >
          {/* Animated Tailor Basting-Stitch Connectors */}
          <svg
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
            width="1"
            height="1"
            aria-hidden="true"
          >
            {edges.map((edge) => (
              <g key={edge.id}>
                <path
                  d={edge.d}
                  fill="none"
                  stroke={
                    edge.passed
                      ? "var(--pass)"
                      : edge.active
                        ? "var(--accent)"
                        : "var(--border-strong)"
                  }
                  strokeWidth={edge.active ? 2.4 : 1.75}
                  strokeLinecap="round"
                  className={edge.passed ? "" : "basting-thread-active"}
                  opacity={edge.passed ? 0.65 : edge.active ? 0.95 : 0.7}
                />
                <circle
                  cx={edge.x1}
                  cy={edge.y1}
                  r={4.5}
                  fill="var(--surface)"
                  stroke={edge.passed ? "var(--pass)" : "var(--accent)"}
                  strokeWidth={2}
                />
                <circle
                  cx={edge.x2}
                  cy={edge.y2}
                  r={4.5}
                  fill={edge.passed ? "var(--pass)" : "var(--accent)"}
                />
              </g>
            ))}
          </svg>

          {/* Spawned Generative UI Nodes */}
          {nodes.map((node) => {
            const isFocused = focusedNodeId === node.id;
            const isPassed =
              node.kind === "ready_seal"
                ? true
                : node.kind === "image_approval"
                  ? humanApproved
                  : node.gate
                    ? gates[node.gate] >= 0.72
                    : false;
            return (
              <motion.div
                key={node.id}
                data-canvas-node="true"
                data-focused={isFocused ? "true" : "false"}
                data-passed={isPassed ? "true" : "false"}
                initial={{ opacity: 0, scale: 0.9, y: 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 28 }}
                onPointerDown={() => onFocusNode(node.id)}
                className="canvas-node absolute cursor-default select-text"
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  zIndex: isFocused ? 20 : node.kind === "source_board" ? 10 : 12,
                }}
              >
                {/* Counter-scaled zoom-invariant node chrome (stays >=14px screen-space when zoomed out or focused) */}
                {camera.scale < 0.9 || isFocused ? (
                  <div
                    data-node-lod-pill="true"
                    className="canvas-node-lod-pill pointer-events-auto flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/96 px-2.5 py-1 backdrop-blur-md"
                    style={{
                      transform: `scale(${counterScale})`,
                      boxShadow: "var(--shadow-float)",
                    }}
                  >
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{
                        backgroundColor: isPassed
                          ? "var(--pass)"
                          : isFocused
                            ? "var(--accent)"
                            : "var(--border-strong)",
                      }}
                      aria-hidden="true"
                    />
                    <span className="max-w-[180px] truncate text-[13px] font-semibold text-[var(--ink)]">
                      {getNodeLabel(node)}
                    </span>
                    {camera.scale < 0.92 ? (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onZoomToNode(node.id);
                        }}
                        aria-label={t("canvas.zoomToCardAria", {
                          label: getNodeLabel(node),
                        })}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[13px] font-semibold tabular-nums text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--ink)] hover:text-white"
                      >
                        <Focus className="size-3" aria-hidden="true" />
                        <span>100%</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleReader(node.id);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--ink)] px-2 py-0.5 text-[13px] font-semibold text-white transition-opacity duration-150 hover:opacity-90"
                    >
                      <BookOpen className="size-3" aria-hidden="true" />
                      <span>{t("canvas.focusCardAction")}</span>
                    </button>
                  </div>
                ) : null}
                {readerOpen && readerNode?.id === node.id ? (
                  <div
                    data-reader-docked-placeholder="true"
                    className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-[22px] border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/85 px-6 py-10 text-center"
                  >
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-[13px] font-semibold text-[var(--accent)]">
                      <BookOpen className="size-3.5" aria-hidden="true" />
                      <span>{t("reader.titleBadge")}</span>
                    </span>
                    <span className="atelier-body font-semibold text-[var(--ink)]">
                      {getNodeLabel(node)}
                    </span>
                    <span className="atelier-sm text-[var(--ink-muted)]">
                      {t("reader.dockedPlaceholder")}
                    </span>
                  </div>
                ) : (
                  renderNode(node, {
                    onPointerDown: (event: ReactPointerEvent) => {
                      if (event.button !== 0) return;
                      const target = event.target as HTMLElement;
                      if (target.closest("button, input, textarea, select, label")) return;
                      event.stopPropagation();
                      onFocusNode(node.id);
                      const dragEvent = {
                        type: "START_NODE_DRAG" as const,
                        pointerId: event.pointerId,
                        nodeId: node.id,
                        pointerX: event.clientX,
                        pointerY: event.clientY,
                        startX: node.x,
                        startY: node.y,
                      };
                      pointerStateRef.current = canvasPointerTransition(
                        pointerStateRef.current,
                        dragEvent,
                      );
                      dispatchPointer(dragEvent);
                      try {
                        viewportRef.current?.setPointerCapture(event.pointerId);
                      } catch {
                        // Ignore synthetic/canceled pointer capture errors
                      }
                    },
                  })
                )}
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Top-Right Readability & Mobile Zoom Capsule (Zero header or bottom-dock collision on all viewports) */}
      <div
        data-canvas-ui="true"
        data-readability-bar="true"
        className="pointer-events-auto fixed top-[108px] right-2.5 z-20 flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-1.5 py-1 backdrop-blur-md sm:top-[124px] lg:top-[68px] sm:right-5 sm:gap-1 sm:px-2"
        style={{ boxShadow: "var(--shadow-float)" }}
      >
        <div className="flex items-center gap-0.5 lg:hidden" data-mobile-zoom-controls="true">
          <button
            type="button"
            onClick={() => zoomAroundCenter(camera.scale * 0.86)}
            aria-label={t("canvas.zoomOutAria")}
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Minus className="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => zoomAroundCenter(1)}
            aria-label={t("canvas.resetZoom100Aria")}
            title={t("canvas.resetZoom100Title")}
            className="cursor-pointer rounded-full px-1.5 py-0.5 text-[12px] font-semibold tabular-nums text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
          >
            {Math.round(camera.scale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => zoomAroundCenter(camera.scale * 1.15)}
            aria-label={t("canvas.zoomInAria")}
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onFitView}
            aria-label={t("canvas.fitViewAria")}
            title={t("canvas.fitViewAria")}
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Maximize2 className="size-3.5" aria-hidden="true" />
          </button>
          <span className="mx-0.5 h-3.5 w-px bg-[var(--border)]" />
        </div>
        <button
          type="button"
          data-reading-mode-toggle="true"
          onClick={onToggleReadingMode}
          aria-pressed={readingMode === "large"}
          aria-label={
            readingMode === "large"
              ? t("canvas.readingModeOnAria")
              : t("canvas.readingModeOffAria")
          }
          title={t("canvas.readingModeTitle")}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-semibold transition-colors duration-150"
          style={{
            backgroundColor:
              readingMode === "large" ? "var(--ink)" : "transparent",
            color: readingMode === "large" ? "var(--selected-ink)" : "var(--ink)",
          }}
        >
          <span>A+</span>
          <span className="hidden sm:inline">{t("canvas.readingModeLabel")}</span>
        </button>
        <button
          type="button"
          data-focus-reader-toggle="true"
          onClick={() => onToggleReader()}
          aria-pressed={readerOpen}
          aria-label={t("canvas.focusReaderAria")}
          title={t("canvas.focusReaderTitle")}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold transition-colors duration-150"
          style={{
            backgroundColor: readerOpen
              ? "var(--accent)"
              : "var(--surface-subtle)",
            color: readerOpen ? "var(--selected-ink)" : "var(--ink)",
          }}
        >
          <BookOpen className="size-3.5" aria-hidden="true" />
          <span>{t("canvas.focusReaderLabel")}</span>
        </button>
      </div>

      {/* Bottom-Right Compact Canvas Zoom Controls (Shown from lg/1024px+ with tight width so centered bottom dock never collides) */}
      <div
        data-canvas-ui="true"
        className="pointer-events-auto fixed right-5 bottom-5 z-30 hidden flex-col items-end gap-2.5 lg:flex"
      >
        {nodes.length > 2 && !nodes.some((n) => n.kind === "ready_seal") ? (
          <div
            className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 p-2 backdrop-blur-md"
            style={{ boxShadow: "var(--shadow-float)" }}
          >
            <svg
              width="148"
              height="92"
              viewBox={`${minimapBounds.minX} ${minimapBounds.minY} ${minimapBounds.width} ${minimapBounds.height}`}
              className="block rounded-xl bg-[var(--bg-canvas)]"
              aria-label={t("canvas.minimapAria")}
            >
              {nodes.map((n) => {
                const passed =
                  n.kind === "image_approval"
                    ? humanApproved
                    : n.gate
                      ? gates[n.gate] >= 0.72
                      : n.kind === "ready_seal";
                const isFocus = n.id === focusedNodeId;
                return (
                  <rect
                    key={n.id}
                    x={n.x}
                    y={n.y}
                    width={n.width}
                    height={320}
                    rx={32}
                    fill={
                      n.kind === "source_board"
                        ? "#111214"
                        : passed
                          ? "#0f7b4f"
                          : isFocus
                            ? "#d9381e"
                            : "#a8a496"
                    }
                    opacity={isFocus || n.kind === "source_board" ? 0.95 : 0.65}
                    className="cursor-pointer"
                    onClick={() => onZoomToNode(n.id)}
                  />
                );
              })}
            </svg>
          </div>
        ) : null}

        <div
          className="flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-2 py-1.5 backdrop-blur-md"
          style={{ boxShadow: "var(--shadow-float)" }}
        >
          <button
            type="button"
            onClick={() => zoomAroundCenter(camera.scale * 0.86)}
            aria-label={t("canvas.zoomOutAria")}
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Minus className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomAroundCenter(1)}
            aria-label={t("canvas.resetZoom100Aria")}
            title={t("canvas.resetZoom100Title")}
            className="w-12 cursor-pointer rounded-full text-center atelier-sm font-semibold tabular-nums text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
          >
            {Math.round(camera.scale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => zoomAroundCenter(camera.scale * 1.15)}
            aria-label={t("canvas.zoomInAria")}
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Plus className="size-3.5" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-[var(--border)]" />
          <button
            type="button"
            onClick={onFitView}
            aria-label={t("canvas.fitViewAria")}
            title={t("canvas.fitViewAria")}
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Maximize2 className="size-3.5" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-[var(--border)]" />
          <button
            type="button"
            data-nav-mode-toggle="true"
            onClick={() => setNavMode(navMode === "trackpad" ? "mouse" : "trackpad")}
            aria-label={t("canvas.navMode.toggleAria")}
            title={
              navMode === "trackpad"
                ? t("canvas.navMode.trackpadTitle")
                : t("canvas.navMode.mouseTitle")
            }
            className="inline-flex size-7 cursor-pointer items-center justify-center gap-1 rounded-full text-[12px] font-semibold text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] xl:w-auto xl:px-2"
          >
            {navMode === "trackpad" ? (
              <Hand className="size-3.5" aria-hidden="true" />
            ) : (
              <Mouse className="size-3.5" aria-hidden="true" />
            )}
            <span className="hidden xl:inline">
              {navMode === "trackpad"
                ? t("canvas.navMode.trackpad")
                : t("canvas.navMode.mouse")}
            </span>
          </button>
        </div>
      </div>

      {/* 1:1 Screen-Space Focus Reader Side-Sheet (Heptabase / Linear pattern: read & edit any card at crisp 100% scale) */}
      {readerOpen && readerNode ? (
        <aside
          data-canvas-ui="true"
          data-reader-sheet="true"
          data-visual-editor={visualEditor ? "true" : undefined}
          aria-label={t("reader.titleBadge")}
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed inset-x-0 bottom-0 z-40 flex w-full flex-col overflow-hidden rounded-t-[20px] border-t border-[var(--border-strong)] bg-[var(--surface)] sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[min(560px,calc(100vw-32px))] sm:rounded-[24px] sm:border"
          style={{
            top: "var(--workspace-header-height, 56px)",
            boxShadow: "var(--shadow-node-active)",
          }}
        >
          <div className="reader-editor-header flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="reader-editor-badge inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[13px] font-semibold text-[var(--accent)]">
                <BookOpen className="size-3.5" aria-hidden="true" />
                <span>{t("reader.titleBadge")}</span>
              </span>
              <span className="truncate atelier-sm font-semibold text-[var(--ink)]">
                {getNodeLabel(readerNode)}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => onZoomToNode(readerNode.id)}
                className="reader-editor-zoom inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[13px] font-semibold text-[var(--ink)] transition-colors duration-150 hover:border-[var(--ink)]"
              >
                <Focus className="size-3.5" aria-hidden="true" />
                <span>{t("reader.zoomCardBtn")}</span>
              </button>
              <button
                type="button"
                onClick={onToggleReadingMode}
                aria-pressed={readingMode === "large"}
                aria-label={
                  readingMode === "large"
                    ? t("canvas.readingModeOnAria")
                    : t("canvas.readingModeOffAria")
                }
                className="cursor-pointer rounded-full border border-[var(--border)] px-2.5 py-1 text-[13px] font-semibold transition-colors duration-150"
                style={{
                  backgroundColor:
                    readingMode === "large" ? "var(--ink)" : "var(--surface)",
                  color: readingMode === "large" ? "var(--selected-ink)" : "var(--ink)",
                }}
              >
                A+
              </button>
              <button
                type="button"
                onClick={() => onToggleReader()}
                aria-label={t("reader.closeAria")}
                className="flex size-8 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {nodes.length > 1 ? (
            <div
              className="reader-editor-navigation flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[var(--border)] bg-[var(--bg-canvas)]/70 px-4 py-2"
              data-scrollable="true"
            >
              {nodes.map((item) => {
                const active = item.id === readerNode.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onFocusNode(item.id)}
                    className="shrink-0 cursor-pointer rounded-full border px-3 py-1 text-[13px] font-semibold transition-colors duration-150"
                    style={{
                      borderColor: active ? "var(--ink)" : "var(--border)",
                      backgroundColor: active ? "var(--ink)" : "var(--surface)",
                      color: active ? "var(--selected-ink)" : "var(--ink)",
                    }}
                  >
                    {getNodeLabel(item)}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div
            className="reader-sheet-node-host min-h-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)]/45 p-3"
            data-scrollable="true"
          >
            {renderNode(readerNode, NOOP_DRAG_HANDLE)}
          </div>
        </aside>
      ) : null}
    </div>
  );
}
