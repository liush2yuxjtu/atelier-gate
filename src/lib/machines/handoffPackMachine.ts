import type { HandoffPackReceipt } from "../types";

export type HandoffPackPhase = "empty" | "packing" | "ready" | "error";
export type HandoffPackAction = "zip" | "gallery";

export interface HandoffPackMachineState {
  phase: HandoffPackPhase;
  packSeq: number;
  activeSeq: number | null;
  pendingAction: HandoffPackAction | null;
  receipt: HandoffPackReceipt | null;
  error: string | null;
}

export type HandoffPackMachineEvent =
  | { type: "START_PACK"; action: HandoffPackAction }
  | { type: "PACK_SUCCEED"; seq: number; receipt: HandoffPackReceipt }
  | { type: "PACK_FAIL"; seq: number; error: string }
  | { type: "INVALIDATE" };

export const HANDOFF_PACK_TRANSITIONS: Record<
  HandoffPackPhase,
  Readonly<Record<HandoffPackMachineEvent["type"], HandoffPackPhase>>
> = {
  empty: {
    START_PACK: "packing",
    PACK_SUCCEED: "empty",
    PACK_FAIL: "empty",
    INVALIDATE: "empty",
  },
  packing: {
    START_PACK: "packing",
    PACK_SUCCEED: "ready",
    PACK_FAIL: "error",
    INVALIDATE: "empty",
  },
  ready: {
    START_PACK: "ready",
    PACK_SUCCEED: "ready",
    PACK_FAIL: "ready",
    INVALIDATE: "empty",
  },
  error: {
    START_PACK: "packing",
    PACK_SUCCEED: "error",
    PACK_FAIL: "error",
    INVALIDATE: "empty",
  },
};

export function createInitialHandoffPackState(): HandoffPackMachineState {
  return {
    phase: "empty",
    packSeq: 0,
    activeSeq: null,
    pendingAction: null,
    receipt: null,
    error: null,
  };
}

export function handoffPackTransition(
  state: HandoffPackMachineState,
  event: HandoffPackMachineEvent,
): HandoffPackMachineState {
  switch (event.type) {
    case "START_PACK": {
      if (state.phase === "packing" || state.phase === "ready") {
        return state;
      }
      const nextSeq = state.packSeq + 1;
      return {
        ...state,
        phase: "packing",
        packSeq: nextSeq,
        activeSeq: nextSeq,
        pendingAction: event.action,
        receipt: null,
        error: null,
      };
    }
    case "PACK_SUCCEED": {
      if (state.phase !== "packing" || event.seq !== state.activeSeq) {
        return state;
      }
      return {
        ...state,
        phase: "ready",
        activeSeq: null,
        pendingAction: null,
        receipt: event.receipt,
        error: null,
      };
    }
    case "PACK_FAIL": {
      if (state.phase !== "packing" || event.seq !== state.activeSeq) {
        return state;
      }
      return {
        ...state,
        phase: "error",
        activeSeq: null,
        pendingAction: null,
        receipt: null,
        error: event.error,
      };
    }
    case "INVALIDATE": {
      // Increment packSeq so any in-flight export for the prior garment state is discarded.
      return {
        phase: "empty",
        packSeq: state.packSeq + 1,
        activeSeq: null,
        pendingAction: null,
        receipt: null,
        error: null,
      };
    }
  }
}

export function assertHandoffPackInvariants(
  state: HandoffPackMachineState,
): void {
  if (state.phase === "packing") {
    if (
      state.activeSeq !== state.packSeq ||
      state.activeSeq <= 0 ||
      state.pendingAction === null ||
      state.receipt !== null ||
      state.error !== null
    ) {
      throw new Error(
        "HandoffPackMachine invariant violated: invalid packing state",
      );
    }
  } else if (state.activeSeq !== null || state.pendingAction !== null) {
    throw new Error(
      "HandoffPackMachine invariant violated: activeSeq/pendingAction must be null outside packing",
    );
  }
  if (state.phase === "ready" && (state.receipt === null || state.error !== null)) {
    throw new Error(
      "HandoffPackMachine invariant violated: ready requires receipt and no error",
    );
  }
  if (state.phase === "empty" && (state.receipt !== null || state.error !== null)) {
    throw new Error(
      "HandoffPackMachine invariant violated: empty must have null receipt and null error",
    );
  }
  if (state.phase === "error" && (state.error === null || state.receipt !== null)) {
    throw new Error(
      "HandoffPackMachine invariant violated: error requires error string and null receipt",
    );
  }
}
