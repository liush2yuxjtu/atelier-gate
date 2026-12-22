/**
 * Explicit State Machine: GarmentGateRoutingMachine
 * Maps 1-to-1 to tla/GarmentGateRoutingMachine.tla.
 *
 * Formalizes:
 *   1. The 8-gate garment readiness check (views, color, fabric, trim, sleeve, silhouette, closure, pattern).
 *   2. Two-stage Luna Decisions message routing (direct_eval vs intent_routed vs split_disambiguation).
 *   3. Next-element progression (first unconfirmed gate -> ready_seal when all 8 gates pass).
 */

export const GATE_ORDER = Object.freeze([
  { key: "views", card: "view_pair" },
  { key: "color", card: "color_sampling" },
  { key: "fabric", card: "fabric_drape" },
  { key: "trim", card: "landmark_pins" },
  { key: "sleeve", card: "sleeve_armhole" },
  { key: "silhouette", card: "silhouette_stage" },
  { key: "closure", card: "closure_studio" },
  { key: "pattern", card: "dxf_frame" },
]);

export const ROUTING_CONFIDENCE_THRESHOLD = 0.75;
export const INTENT_PATCH_CONFIDENCE_THRESHOLD = 0.45;
export const GATE_PASS_THRESHOLD = 0.72;

export function isGatePassed(score) {
  return typeof score === "number" && score >= GATE_PASS_THRESHOLD && score <= 1;
}

export function areAllGatesPassed(gates) {
  return GATE_ORDER.every(({ key }) => isGatePassed(gates?.[key]));
}

export const GATE_ROUTING_PHASES = Object.freeze([
  "blank",
  "collecting_gates",
  "split_disambiguation",
  "all_gates_ready",
]);

export function createInitialGateRoutingState() {
  return {
    phase: "blank",
    hasMessage: false,
    routedPreset: null,
    routedConfidence: 0,
    uncertainSplit: false,
    passedGateCount: 0,
    nextElement: "view_pair",
  };
}

export function evaluateGateRoutingTransition(
  _state,
  { hasInput, gates, hasMessage, routedPreset, routedConfidence },
) {
  if (!hasInput) {
    return createInitialGateRoutingState();
  }
  const failedGates = GATE_ORDER.filter(({ key }) => !isGatePassed(gates?.[key]));
  const passedGateCount = GATE_ORDER.length - failedGates.length;
  const uncertainSplit = Boolean(
    hasMessage &&
      routedPreset &&
      Number(routedConfidence ?? 0) < ROUTING_CONFIDENCE_THRESHOLD,
  );
  const resolvedNext = failedGates[0]?.card ?? "ready_seal";

  let phase = "collecting_gates";
  if (uncertainSplit) {
    phase = "split_disambiguation";
  } else if (passedGateCount === GATE_ORDER.length) {
    phase = "all_gates_ready";
  }

  return {
    phase,
    hasMessage: Boolean(hasMessage),
    routedPreset: routedPreset || null,
    routedConfidence: Number(routedConfidence ?? 0),
    uncertainSplit,
    passedGateCount,
    nextElement: resolvedNext,
  };
}

export function assertGateRoutingInvariants(state) {
  if (state.passedGateCount < 0 || state.passedGateCount > GATE_ORDER.length) {
    throw new Error(
      "GarmentGateRoutingMachine invariant violated: passedGateCount out of bounds",
    );
  }
  if (state.phase === "split_disambiguation" && (!state.hasMessage || !state.uncertainSplit)) {
    throw new Error(
      "GarmentGateRoutingMachine invariant violated: split_disambiguation requires hasMessage && uncertainSplit",
    );
  }
  if ((state.passedGateCount === GATE_ORDER.length) !== (state.nextElement === "ready_seal")) {
    throw new Error("GarmentGateRoutingMachine invariant violated: ready_seal requires exactly 8 passing gates");
  }
  if (
    state.phase === "all_gates_ready" &&
    (state.passedGateCount !== GATE_ORDER.length || state.nextElement !== "ready_seal")
  ) {
    throw new Error(
      "GarmentGateRoutingMachine invariant violated: all_gates_ready requires 8/8 gates and ready_seal",
    );
  }
}
