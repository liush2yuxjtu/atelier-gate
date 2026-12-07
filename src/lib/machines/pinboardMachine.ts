import type { PinRole } from "../types";

export type StageView = "front" | "back" | "flat";

export type PinMode =
  | { phase: "inspect" }
  | { phase: "placing"; role: PinRole };

export interface PinboardMachineState {
  stageView: StageView;
  pinMode: PinMode;
}

export type PinboardMachineEvent =
  | { type: "SET_STAGE_VIEW"; view: StageView }
  | { type: "TOGGLE_PIN_ROLE"; role: PinRole; hasActiveImage: boolean }
  | { type: "COMMIT_PIN" }
  | { type: "CANCEL_PIN" }
  | { type: "SYNC_IMAGES"; hasFrontImage: boolean; hasBackImage: boolean };

export const PINBOARD_PIN_TRANSITIONS: Record<
  PinMode["phase"],
  Readonly<Record<PinboardMachineEvent["type"], PinMode["phase"]>>
> = {
  inspect: {
    SET_STAGE_VIEW: "inspect",
    TOGGLE_PIN_ROLE: "placing",
    COMMIT_PIN: "inspect",
    CANCEL_PIN: "inspect",
    SYNC_IMAGES: "inspect",
  },
  placing: {
    SET_STAGE_VIEW: "inspect",
    TOGGLE_PIN_ROLE: "placing",
    COMMIT_PIN: "inspect",
    CANCEL_PIN: "inspect",
    SYNC_IMAGES: "inspect",
  },
};

export function createInitialPinboardState(): PinboardMachineState {
  return {
    stageView: "front",
    pinMode: { phase: "inspect" },
  };
}

export function canPlacePinOnView(
  view: StageView,
  hasFrontImage: boolean,
  hasBackImage: boolean,
): boolean {
  if (view === "front") return hasFrontImage;
  if (view === "back") return hasBackImage;
  return false;
}

export function pinboardTransition(
  state: PinboardMachineState,
  event: PinboardMachineEvent,
): PinboardMachineState {
  switch (event.type) {
    case "SET_STAGE_VIEW":
      return {
        stageView: event.view,
        pinMode: { phase: "inspect" },
      };
    case "TOGGLE_PIN_ROLE": {
      if (state.stageView === "flat" || !event.hasActiveImage) {
        return {
          ...state,
          pinMode: { phase: "inspect" },
        };
      }
      if (state.pinMode.phase === "placing" && state.pinMode.role === event.role) {
        return {
          ...state,
          pinMode: { phase: "inspect" },
        };
      }
      return {
        ...state,
        pinMode: { phase: "placing", role: event.role },
      };
    }
    case "COMMIT_PIN":
    case "CANCEL_PIN":
      return {
        ...state,
        pinMode: { phase: "inspect" },
      };
    case "SYNC_IMAGES": {
      if (
        state.pinMode.phase === "placing" &&
        !canPlacePinOnView(state.stageView, event.hasFrontImage, event.hasBackImage)
      ) {
        return {
          ...state,
          pinMode: { phase: "inspect" },
        };
      }
      return state;
    }
  }
}

export function assertPinboardInvariants(
  state: PinboardMachineState,
  hasFrontImage: boolean,
  hasBackImage: boolean,
): void {
  if (
    state.pinMode.phase === "placing" &&
    !canPlacePinOnView(state.stageView, hasFrontImage, hasBackImage)
  ) {
    throw new Error(
      "PinboardMachine invariant violated: cannot be in placing mode without an active image on non-flat stageView",
    );
  }
}
