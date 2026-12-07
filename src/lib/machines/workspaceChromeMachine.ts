export type ActiveOverlay = "none" | "catalog" | "review_panel";
export type GuidedTourPhase = "dismissed" | "step_tray" | "step_ai";
export type FileDropPhase = "idle" | "dragging";
export type BuilderTrayPhase = "closed" | "expanded" | "collapsed";
export type AiStripPhase = "open" | "closed";

export interface WorkspaceChromeMachineState {
  activeOverlay: ActiveOverlay;
  tourPhase: GuidedTourPhase;
  fileDropPhase: FileDropPhase;
  fileDragDepth: number;
  desktopTrayPhase: BuilderTrayPhase;
  aiStripPhase: AiStripPhase;
}

export type WorkspaceChromeMachineEvent =
  | { type: "TOGGLE_CATALOG" }
  | { type: "CLOSE_OVERLAY" }
  | { type: "OPEN_REVIEW_PANEL" }
  | { type: "TOGGLE_DESKTOP_TRAY" }
  | { type: "TOGGLE_TRAY_COLLAPSE" }
  | { type: "TOGGLE_AI_STRIP" }
  | { type: "START_TOUR" }
  | { type: "TOUR_NEXT" }
  | { type: "TOUR_DISMISS" }
  | { type: "FILE_DRAG_ENTER" }
  | { type: "FILE_DRAG_LEAVE" }
  | { type: "FILE_DROP_FINISH" };

export const WORKSPACE_OVERLAY_TRANSITIONS: Record<
  ActiveOverlay,
  Readonly<Partial<Record<WorkspaceChromeMachineEvent["type"], ActiveOverlay>>>
> = {
  none: {
    TOGGLE_CATALOG: "catalog",
    OPEN_REVIEW_PANEL: "review_panel",
    CLOSE_OVERLAY: "none",
  },
  catalog: {
    TOGGLE_CATALOG: "none",
    OPEN_REVIEW_PANEL: "review_panel",
    CLOSE_OVERLAY: "none",
  },
  review_panel: {
    TOGGLE_CATALOG: "catalog",
    OPEN_REVIEW_PANEL: "review_panel",
    CLOSE_OVERLAY: "none",
  },
};

export const GUIDED_TOUR_TRANSITIONS: Record<
  GuidedTourPhase,
  Readonly<Partial<Record<"START_TOUR" | "TOUR_NEXT" | "TOUR_DISMISS", GuidedTourPhase>>>
> = {
  dismissed: {
    START_TOUR: "step_tray",
    TOUR_NEXT: "dismissed",
    TOUR_DISMISS: "dismissed",
  },
  step_tray: {
    START_TOUR: "step_tray",
    TOUR_NEXT: "step_ai",
    TOUR_DISMISS: "dismissed",
  },
  step_ai: {
    START_TOUR: "step_tray",
    TOUR_NEXT: "dismissed",
    TOUR_DISMISS: "dismissed",
  },
};

export function createInitialWorkspaceChromeState(): WorkspaceChromeMachineState {
  return {
    activeOverlay: "none",
    tourPhase: "dismissed",
    fileDropPhase: "idle",
    fileDragDepth: 0,
    desktopTrayPhase: "closed",
    aiStripPhase: "open",
  };
}

export function tourPhaseToStepNumber(phase: GuidedTourPhase): 0 | 1 | 2 {
  if (phase === "step_tray") return 1;
  if (phase === "step_ai") return 2;
  return 0;
}

export function workspaceChromeTransition(
  state: WorkspaceChromeMachineState,
  event: WorkspaceChromeMachineEvent,
): WorkspaceChromeMachineState {
  switch (event.type) {
    case "TOGGLE_CATALOG":
      return {
        ...state,
        activeOverlay: state.activeOverlay === "catalog" ? "none" : "catalog",
      };
    case "OPEN_REVIEW_PANEL":
      return {
        ...state,
        activeOverlay: "review_panel",
      };
    case "CLOSE_OVERLAY":
      return {
        ...state,
        activeOverlay: "none",
      };
    case "TOGGLE_DESKTOP_TRAY":
      return {
        ...state,
        desktopTrayPhase:
          state.desktopTrayPhase === "closed" ? "expanded" : "closed",
      };
    case "TOGGLE_TRAY_COLLAPSE":
      return {
        ...state,
        desktopTrayPhase:
          state.desktopTrayPhase === "collapsed" ? "expanded" : "collapsed",
      };
    case "TOGGLE_AI_STRIP":
      return {
        ...state,
        aiStripPhase: state.aiStripPhase === "open" ? "closed" : "open",
      };
    case "START_TOUR":
      return {
        ...state,
        tourPhase: "step_tray",
      };
    case "TOUR_NEXT":
      return {
        ...state,
        tourPhase:
          state.tourPhase === "step_tray" ? "step_ai" : "dismissed",
      };
    case "TOUR_DISMISS":
      return {
        ...state,
        tourPhase: "dismissed",
      };
    case "FILE_DRAG_ENTER": {
      const nextDepth = state.fileDragDepth + 1;
      return {
        ...state,
        fileDragDepth: nextDepth,
        fileDropPhase: "dragging",
      };
    }
    case "FILE_DRAG_LEAVE": {
      const nextDepth = Math.max(0, state.fileDragDepth - 1);
      return {
        ...state,
        fileDragDepth: nextDepth,
        fileDropPhase: nextDepth > 0 ? "dragging" : "idle",
      };
    }
    case "FILE_DROP_FINISH":
      return {
        ...state,
        fileDragDepth: 0,
        fileDropPhase: "idle",
      };
  }
}

export function assertWorkspaceChromeInvariants(
  state: WorkspaceChromeMachineState,
): void {
  if (state.fileDragDepth < 0) {
    throw new Error(
      "WorkspaceChromeMachine invariant violated: fileDragDepth < 0",
    );
  }
  const draggingMatchesDepth =
    (state.fileDropPhase === "dragging") === (state.fileDragDepth > 0);
  if (!draggingMatchesDepth) {
    throw new Error(
      "WorkspaceChromeMachine invariant violated: fileDropPhase must match fileDragDepth > 0",
    );
  }
}
