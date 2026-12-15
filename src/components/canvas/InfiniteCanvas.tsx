import { Maximize2, Minus, Plus } from "lucide-react";
import { motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useI18n } from "../../lib/i18n";
import {
  canvasPointerTransition,
  createInitialCanvasPointerState,
  type CanvasPointerMachineState,
} from "../../lib/machines";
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
  onCameraChange: (next: CameraState) => void;
  onNodeMove: (id: string, x: number, y: number) => void;
  onFocusNode: (id: string) => void;
  onFitView: () => void;
  renderNode: (node: CanvasNode, dragHandleProps: {
    onPointerDown: (event: ReactPointerEvent) => void;
  }) => ReactNode;
}

const NODE_HEIGHT_ESTIMATE = 420;

export function InfiniteCanvas({
  nodes,
  focusedNodeId,
  gates,
  humanApproved,
  camera,
  onCameraChange,
  onNodeMove,
  onFocusNode,
  onFitView,
  renderNode,
}: InfiniteCanvasProps) {
  const { t } = useI18n();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [pointerMachine, dispatchPointer] = useReducer(
    canvasPointerTransition,
    undefined,
    createInitialCanvasPointerState,
  );
  const pointerStateRef = useRef<CanvasPointerMachineState>(pointerMachine);
  pointerStateRef.current = pointerMachine;

  const handleBackgroundPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement;
      if (target.closest("[data-canvas-node='true']")) return;
      if (target.closest("[data-canvas-ui='true']")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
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

  const handlePointerUp = useCallback(() => {
    pointerStateRef.current = { phase: "idle" };
    dispatchPointer({ type: "POINTER_END" });
  }, []);

  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-scrollable='true']")) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const cam = cameraRef.current;
      const isPinchOrZoom = event.ctrlKey || event.metaKey || event.deltaX === 0;
      if (isPinchOrZoom && Math.abs(event.deltaY) >= 2) {
        const factor = Math.exp(-event.deltaY * 0.0014);
        const nextScale = Math.min(1.65, Math.max(0.38, cam.scale * factor));
        const cursorX = event.clientX - rect.left;
        const cursorY = event.clientY - rect.top;
        const worldX = (cursorX - cam.x) / cam.scale;
        const worldY = (cursorY - cam.y) / cam.scale;
        onCameraChange({
          scale: nextScale,
          x: cursorX - worldX * nextScale,
          y: cursorY - worldY * nextScale,
        });
        return;
      }
      onCameraChange({
        ...cam,
        x: cam.x - event.deltaX,
        y: cam.y - event.deltaY,
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [onCameraChange]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (event.key === "0") {
        onFitView();
      } else if (event.key === "=" || event.key === "+") {
        onCameraChange({ ...camera, scale: Math.min(1.65, camera.scale * 1.12) });
      } else if (event.key === "-") {
        onCameraChange({ ...camera, scale: Math.max(0.38, camera.scale * 0.88) });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [camera, onCameraChange, onFitView]);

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

  return (
    <div
      ref={viewportRef}
      onPointerDown={handleBackgroundPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      data-pointer-phase={pointerMachine.phase}
      className="relative h-full w-full overflow-hidden select-none"
      style={{
        cursor: pointerMachine.phase === "panning" ? "grabbing" : "grab",
        backgroundColor: "var(--bg-canvas)",
        backgroundImage: `radial-gradient(circle, var(--bg-dot) 1.25px, transparent 1.25px)`,
        backgroundSize: `${gridSpacing}px ${gridSpacing}px`,
        backgroundPosition: `${gridOffsetX}px ${gridOffsetY}px`,
      }}
    >
      {/* Transformed World Layer */}
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{
          transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.scale})`,
          willChange: "transform",
        }}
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
              {renderNode(node, {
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
                  viewportRef.current?.setPointerCapture(event.pointerId);
                },
              })}
            </motion.div>
          );
        })}
      </div>

      {/* Bottom-Right Canvas Controls (Shown from lg/1024px+ so centered bottom dock never collides on tablets/phones) */}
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
                    onClick={() => onFocusNode(n.id)}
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
            onClick={() =>
              onCameraChange({ ...camera, scale: Math.max(0.38, camera.scale * 0.86) })
            }
            aria-label={t("canvas.zoomOutAria")}
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Minus className="size-3.5" />
          </button>
          <span className="w-12 text-center atelier-sm tabular-nums text-[var(--ink)]">
            {Math.round(camera.scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              onCameraChange({ ...camera, scale: Math.min(1.65, camera.scale * 1.15) })
            }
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
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Maximize2 className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
