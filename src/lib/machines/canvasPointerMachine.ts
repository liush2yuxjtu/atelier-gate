export type CanvasPointerPhase = "idle" | "panning" | "dragging_node";

export type CanvasPointerMachineState =
  | { phase: "idle" }
  | {
      phase: "panning";
      pointerId: number;
      pointerX: number;
      pointerY: number;
      camX: number;
      camY: number;
    }
  | {
      phase: "dragging_node";
      pointerId: number;
      nodeId: string;
      pointerX: number;
      pointerY: number;
      startX: number;
      startY: number;
    };

export type CanvasPointerMachineEvent =
  | {
      type: "START_PAN";
      pointerId: number;
      pointerX: number;
      pointerY: number;
      camX: number;
      camY: number;
    }
  | {
      type: "START_NODE_DRAG";
      pointerId: number;
      nodeId: string;
      pointerX: number;
      pointerY: number;
      startX: number;
      startY: number;
    }
  | { type: "POINTER_END" };

export const CANVAS_POINTER_TRANSITIONS: Record<
  CanvasPointerPhase,
  Readonly<Record<CanvasPointerMachineEvent["type"], CanvasPointerPhase>>
> = {
  idle: {
    START_PAN: "panning",
    START_NODE_DRAG: "dragging_node",
    POINTER_END: "idle",
  },
  panning: {
    START_PAN: "panning",
    START_NODE_DRAG: "panning",
    POINTER_END: "idle",
  },
  dragging_node: {
    START_PAN: "dragging_node",
    START_NODE_DRAG: "dragging_node",
    POINTER_END: "idle",
  },
};

export function createInitialCanvasPointerState(): CanvasPointerMachineState {
  return { phase: "idle" };
}

export function canvasPointerTransition(
  state: CanvasPointerMachineState,
  event: CanvasPointerMachineEvent,
): CanvasPointerMachineState {
  switch (event.type) {
    case "START_PAN": {
      if (state.phase !== "idle") return state;
      return {
        phase: "panning",
        pointerId: event.pointerId,
        pointerX: event.pointerX,
        pointerY: event.pointerY,
        camX: event.camX,
        camY: event.camY,
      };
    }
    case "START_NODE_DRAG": {
      if (state.phase !== "idle") return state;
      return {
        phase: "dragging_node",
        pointerId: event.pointerId,
        nodeId: event.nodeId,
        pointerX: event.pointerX,
        pointerY: event.pointerY,
        startX: event.startX,
        startY: event.startY,
      };
    }
    case "POINTER_END": {
      if (state.phase === "idle") return state;
      return { phase: "idle" };
    }
  }
}

export function assertCanvasPointerInvariants(
  state: CanvasPointerMachineState,
): void {
  if (state.phase === "dragging_node" && state.nodeId.length === 0) {
    throw new Error(
      "CanvasPointerMachine invariant violated: dragging_node requires non-empty nodeId",
    );
  }
}
