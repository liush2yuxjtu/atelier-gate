export * from "./canvasPointerMachine.ts";
export * from "./detailBatchMachine.ts";
export * from "./evaluationMachine.ts";
export * from "./handoffPackMachine.ts";
export * from "./pinboardMachine.ts";
export * from "./visualApprovalMachine.ts";
export * from "./workspaceChromeMachine.ts";

export interface RegisteredStateMachine {
  id: string;
  name: string;
  tlaSpec: string;
  sourceFile: string;
  states: readonly string[];
}

/**
 * Central explicit registry of all frontend state machines in Atelier Gate.
 * Every entry maps 1-to-1 to a verified TLA+ specification in tla/.
 */
export const FRONTEND_STATE_MACHINES: readonly RegisteredStateMachine[] = [
  {
    id: "evaluation",
    name: "EvaluationMachine",
    tlaSpec: "tla/EvaluationMachine.tla",
    sourceFile: "src/lib/machines/evaluationMachine.ts",
    states: ["idle", "evaluating", "evaluated", "error"],
  },
  {
    id: "visual_approval",
    name: "VisualApprovalMachine",
    tlaSpec: "tla/VisualApprovalMachine.tla",
    sourceFile: "src/lib/machines/visualApprovalMachine.ts",
    states: [
      "idle",
      "generating",
      "pending_review",
      "approved",
      "regenerating",
      "error",
    ],
  },
  {
    id: "detail_batch",
    name: "DetailBatchMachine",
    tlaSpec: "tla/DetailBatchMachine.tla",
    sourceFile: "src/lib/machines/detailBatchMachine.ts",
    states: ["idle", "generating", "pending_review", "finalized", "error"],
  },
  {
    id: "handoff_pack",
    name: "HandoffPackMachine",
    tlaSpec: "tla/HandoffPackMachine.tla",
    sourceFile: "src/lib/machines/handoffPackMachine.ts",
    states: ["empty", "packing", "ready", "error"],
  },
  {
    id: "canvas_pointer",
    name: "CanvasPointerMachine",
    tlaSpec: "tla/CanvasPointerMachine.tla",
    sourceFile: "src/lib/machines/canvasPointerMachine.ts",
    states: ["idle", "panning", "dragging_node"],
  },
  {
    id: "workspace_chrome",
    name: "WorkspaceChromeMachine",
    tlaSpec: "tla/WorkspaceChromeMachine.tla",
    sourceFile: "src/lib/machines/workspaceChromeMachine.ts",
    states: [
      "overlay:none|catalog|review_panel",
      "tour:dismissed|step_tray|step_ai",
      "fileDrop:idle|dragging",
      "tray:closed|expanded|collapsed",
    ],
  },
  {
    id: "pinboard",
    name: "PinboardMachine",
    tlaSpec: "tla/PinboardMachine.tla",
    sourceFile: "src/lib/machines/pinboardMachine.ts",
    states: ["stageView:front|back|flat", "pinMode:inspect|placing"],
  },
] as const;
