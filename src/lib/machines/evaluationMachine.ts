import { GATE_ORDER, isGatePassed } from "../../../server/machines/gateRoutingMachine.mjs";
import type {
  ElementKind,
  EvaluationResponse,
  FixedPresetKind,
  GateKey,
  GateProbabilities,
} from "../types";

export const GATE_PASS_THRESHOLD = 0.72;
export const ROUTE_CONFIDENCE_THRESHOLD = 0.75;
export const TOTAL_GATES = 8;

export const SPECIALIST_PRESET_CARDS: ReadonlySet<FixedPresetKind> = new Set([
  "color_sampling",
  "hem_occlusion",
  "surface_splicing",
  "sleeve_armhole",
  "strap_shoulder",
  "corset_shaping",
  "ruching_pleats",
]);

export const EMPTY_GATES: GateProbabilities = {
  views: 0,
  color: 0,
  fabric: 0,
  trim: 0,
  sleeve: 0,
  silhouette: 0,
  closure: 0,
  pattern: 0,
};

export type EvaluationPhase = "idle" | "evaluating" | "evaluated" | "error";

export type EvaluationRoutingOutcome =
  | "none"
  | "split_disambiguation"
  | "specialist_routed"
  | "next_gate"
  | "ready_seal";

export interface EvaluationMachineState {
  phase: EvaluationPhase;
  requestSeq: number;
  activeSeq: number | null;
  evaluation: EvaluationResponse | null;
  gates: GateProbabilities;
  passedCount: number;
  routingOutcome: EvaluationRoutingOutcome;
  targetElement: Exclude<ElementKind, "source_board"> | null;
  error: string | null;
}

export type EvaluationMachineEvent =
  | { type: "START" }
  | {
      type: "SUCCEED";
      seq: number;
      response: EvaluationResponse;
      hadMessage: boolean;
    }
  | { type: "FAIL"; seq: number; error: string }
  | { type: "RESET" };

export const EVALUATION_TRANSITIONS: Record<
  EvaluationPhase,
  Readonly<Record<EvaluationMachineEvent["type"], EvaluationPhase>>
> = {
  idle: {
    START: "evaluating",
    SUCCEED: "idle",
    FAIL: "idle",
    RESET: "idle",
  },
  evaluating: {
    START: "evaluating",
    SUCCEED: "evaluated",
    FAIL: "error",
    RESET: "idle",
  },
  evaluated: {
    START: "evaluating",
    SUCCEED: "evaluated",
    FAIL: "evaluated",
    RESET: "idle",
  },
  error: {
    START: "evaluating",
    SUCCEED: "error",
    FAIL: "error",
    RESET: "idle",
  },
};

export function countPassedGates(gates: GateProbabilities): number {
  return (Object.keys(EMPTY_GATES) as GateKey[]).filter(
    (k) => isGatePassed(gates[k]),
  ).length;
}

export function resolveEvaluationTarget(
  response: EvaluationResponse,
  hadMessage: boolean,
): {
  routingOutcome: EvaluationRoutingOutcome;
  targetElement: Exclude<ElementKind, "source_board">;
} {
  const nextElement = response.nextElement === "ready_seal" && countPassedGates(response.gates) !== TOTAL_GATES
    ? (GATE_ORDER.find(({ key }) => !isGatePassed(response.gates[key as GateKey]))?.card as FixedPresetKind ?? "view_pair")
    : response.nextElement;
  if (
    hadMessage &&
    response.routedPreset &&
    !response.uncertainSplit &&
    SPECIALIST_PRESET_CARDS.has(response.routedPreset)
  ) {
    return {
      routingOutcome: "specialist_routed",
      targetElement: response.routedPreset,
    };
  }
  if (hadMessage && response.uncertainSplit) {
    return {
      routingOutcome: "split_disambiguation",
      targetElement: nextElement,
    };
  }
  if (nextElement === "ready_seal") {
    return {
      routingOutcome: "ready_seal",
      targetElement: "ready_seal",
    };
  }
  return {
    routingOutcome: "next_gate",
    targetElement: nextElement,
  };
}

export function createInitialEvaluationState(): EvaluationMachineState {
  return {
    phase: "idle",
    requestSeq: 0,
    activeSeq: null,
    evaluation: null,
    gates: { ...EMPTY_GATES },
    passedCount: 0,
    routingOutcome: "none",
    targetElement: null,
    error: null,
  };
}

export function evaluationTransition(
  state: EvaluationMachineState,
  event: EvaluationMachineEvent,
): EvaluationMachineState {
  switch (event.type) {
    case "START": {
      const nextSeq = state.requestSeq + 1;
      return {
        ...state,
        phase: "evaluating",
        requestSeq: nextSeq,
        activeSeq: nextSeq,
        error: null,
      };
    }
    case "SUCCEED": {
      if (state.phase !== "evaluating" || event.seq !== state.activeSeq) {
        return state;
      }
      const passedCount = countPassedGates(event.response.gates);
      const { routingOutcome, targetElement } = resolveEvaluationTarget(
        event.response,
        event.hadMessage,
      );
      return {
        ...state,
        phase: "evaluated",
        activeSeq: null,
        evaluation: event.response,
        gates: event.response.gates,
        passedCount,
        routingOutcome,
        targetElement,
        error: null,
      };
    }
    case "FAIL": {
      if (state.phase !== "evaluating" || event.seq !== state.activeSeq) {
        return state;
      }
      return {
        ...state,
        phase: "error",
        activeSeq: null,
        error: event.error,
      };
    }
    case "RESET": {
      // Increment requestSeq to fence off any in-flight evaluation from a previous project.
      return {
        phase: "idle",
        requestSeq: state.requestSeq + 1,
        activeSeq: null,
        evaluation: null,
        gates: { ...EMPTY_GATES },
        passedCount: 0,
        routingOutcome: "none",
        targetElement: null,
        error: null,
      };
    }
  }
}

export function assertEvaluationInvariants(state: EvaluationMachineState): void {
  if (state.requestSeq < 0) {
    throw new Error("EvaluationMachine invariant violated: requestSeq < 0");
  }
  if (state.passedCount < 0 || state.passedCount > TOTAL_GATES) {
    throw new Error("EvaluationMachine invariant violated: passedCount out of bounds");
  }
  if (state.phase === "evaluating") {
    if (state.activeSeq !== state.requestSeq || state.activeSeq <= 0) {
      throw new Error(
        "EvaluationMachine invariant violated: evaluating requires activeSeq === requestSeq > 0",
      );
    }
    if (state.error !== null) {
      throw new Error(
        "EvaluationMachine invariant violated: evaluating must have error === null",
      );
    }
  } else {
    if (state.activeSeq !== null) {
      throw new Error(
        "EvaluationMachine invariant violated: non-evaluating phase must have activeSeq === null",
      );
    }
  }
  if (state.phase === "idle") {
    if (
      state.evaluation !== null ||
      state.error !== null ||
      state.passedCount !== 0 ||
      state.routingOutcome !== "none"
    ) {
      throw new Error("EvaluationMachine invariant violated: idle state has stale data");
    }
  }
  if (state.phase === "evaluated") {
    if (state.evaluation === null || state.error !== null || state.targetElement === null) {
      throw new Error(
        "EvaluationMachine invariant violated: evaluated requires evaluation & targetElement and no error",
      );
    }
  }
  if (state.phase === "error") {
    if (state.error === null) {
      throw new Error("EvaluationMachine invariant violated: error phase requires error message");
    }
  }
}
