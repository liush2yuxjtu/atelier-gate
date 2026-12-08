import type { MessageKey } from "../i18n/locales/en.ts";
import type {
  ApprovalArtifact,
  ApprovalGroup,
  ApprovalPresetId,
  SpecBlindSpot,
  SpecImageRole,
} from "../types";
import type { DetailBatchSlotPlan } from "../detailBatchPlan.ts";

export type DetailBatchPhase =
  | "idle"
  | "generating"
  | "pending_review"
  | "finalized"
  | "error";

export type BatchPlateStatus = "generating" | "ready" | "error";

export interface DetailBatchSlot {
  id: string;
  presetId: ApprovalPresetId;
  group: ApprovalGroup;
  specRole: SpecImageRole;
  titleKey: MessageKey;
  reasonKey: MessageKey;
  titleZhOverride?: string;
  titleEnOverride?: string;
  reasonZhOverride?: string;
  reasonEnOverride?: string;
  detailHintEn: string;
  status: BatchPlateStatus;
  included: boolean;
  artifact: ApprovalArtifact | null;
  candidates: ApprovalArtifact[];
  selectedCandidateId: string | null;
  error: string | null;
  attempt: number;
}

export interface DetailBatchMachineState {
  phase: DetailBatchPhase;
  batchSeq: number;
  activeSeq: number | null;
  detailSignature: string | null;
  autoTriggered: boolean;
  slots: DetailBatchSlot[];
  activeSlotId: string | null;
  finalizedAt: number | null;
  staleAfterEdit: boolean;
  error: string | null;
}

export type DetailBatchMachineEvent =
  | {
      type: "START_BATCH";
      detailSignature: string;
      plan: DetailBatchSlotPlan[];
      autoTriggered: boolean;
    }
  | {
      type: "LOAD_PRESET_BATCH";
      detailSignature: string;
      slots: DetailBatchSlot[];
    }
  | {
      type: "PLATE_SUCCEED";
      seq: number;
      slotId: string;
      artifact: ApprovalArtifact;
      candidates?: ApprovalArtifact[];
    }
  | {
      type: "PLATE_FAIL";
      seq: number;
      slotId: string;
      error: string;
    }
  | {
      type: "START_SLOT_REGEN";
      slotId: string;
    }
  | {
      type: "SELECT_SLOT";
      slotId: string;
    }
  | {
      type: "SELECT_SLOT_CANDIDATE";
      slotId: string;
      candidateId: string;
    }
  | {
      type: "TOGGLE_SLOT_INCLUDE";
      slotId: string;
    }
  | {
      type: "FINALIZE_BATCH";
      finalizedAt: number;
    }
  | {
      type: "MARK_STALE";
    }
  | {
      type: "RESET";
    };

export const DETAIL_BATCH_TRANSITIONS: Record<
  DetailBatchPhase,
  Readonly<Partial<Record<DetailBatchMachineEvent["type"], DetailBatchPhase>>>
> = {
  idle: {
    START_BATCH: "generating",
    LOAD_PRESET_BATCH: "pending_review",
    RESET: "idle",
  },
  generating: {
    START_BATCH: "generating",
    LOAD_PRESET_BATCH: "pending_review",
    PLATE_SUCCEED: "pending_review",
    PLATE_FAIL: "error",
    SELECT_SLOT: "generating",
    MARK_STALE: "idle",
    RESET: "idle",
  },
  pending_review: {
    START_BATCH: "generating",
    LOAD_PRESET_BATCH: "pending_review",
    START_SLOT_REGEN: "generating",
    SELECT_SLOT: "pending_review",
    SELECT_SLOT_CANDIDATE: "pending_review",
    TOGGLE_SLOT_INCLUDE: "pending_review",
    FINALIZE_BATCH: "finalized",
    MARK_STALE: "pending_review",
    RESET: "idle",
  },
  finalized: {
    START_BATCH: "generating",
    LOAD_PRESET_BATCH: "pending_review",
    START_SLOT_REGEN: "generating",
    SELECT_SLOT: "finalized",
    SELECT_SLOT_CANDIDATE: "pending_review",
    TOGGLE_SLOT_INCLUDE: "pending_review",
    MARK_STALE: "finalized",
    RESET: "idle",
  },
  error: {
    START_BATCH: "generating",
    LOAD_PRESET_BATCH: "pending_review",
    START_SLOT_REGEN: "generating",
    SELECT_SLOT: "error",
    MARK_STALE: "error",
    RESET: "idle",
  },
};

export function createInitialDetailBatchState(): DetailBatchMachineState {
  return {
    phase: "idle",
    batchSeq: 0,
    activeSeq: null,
    detailSignature: null,
    autoTriggered: false,
    slots: [],
    activeSlotId: null,
    finalizedAt: null,
    staleAfterEdit: false,
    error: null,
  };
}

export function isDetailBatchBusy(state: DetailBatchMachineState): boolean {
  return state.phase === "generating";
}

export function getDetailBatchProgress(state: DetailBatchMachineState): {
  total: number;
  ready: number;
  generating: number;
  failed: number;
  includedReady: number;
  done: number;
} {
  let ready = 0;
  let generating = 0;
  let failed = 0;
  let includedReady = 0;
  for (const slot of state.slots) {
    if (slot.status === "ready") {
      ready += 1;
      if (slot.included) includedReady += 1;
    } else if (slot.status === "generating") {
      generating += 1;
    } else {
      failed += 1;
    }
  }
  return {
    total: state.slots.length,
    ready,
    generating,
    failed,
    includedReady,
    done: ready + failed,
  };
}

export function buildPresetBlindSpotSlots(
  blindSpots: SpecBlindSpot[],
  existingGallery: ApprovalArtifact[] = [],
): DetailBatchSlot[] {
  return blindSpots
    .filter((spot) => spot.candidates.length > 0)
    .map((spot) => {
      const locked = existingGallery.find(
        (g) => g.presetId === spot.presetId && g.status === "approved",
      );
      const candidates: ApprovalArtifact[] = spot.candidates.map((cand) => ({
        ...cand,
        status: locked && cand.id === locked.id ? "approved" : "pending",
      }));
      const selected =
        (locked && candidates.find((c) => c.id === locked.id)) || candidates[0];
      return {
        id: `spot-${spot.id}`,
        presetId: spot.presetId,
        group: spot.group,
        specRole: spot.specRole,
        titleKey: `approval.preset.${spot.presetId}` as MessageKey,
        reasonKey: "batch.slot.presetBlindSpot.reason",
        titleZhOverride: spot.titleZh,
        titleEnOverride: spot.titleEn,
        reasonZhOverride: spot.whyZh,
        reasonEnOverride: spot.whyEn,
        detailHintEn: spot.whyEn,
        status: "ready",
        included: true,
        artifact: selected,
        candidates,
        selectedCandidateId: selected.id,
        error: null,
        attempt: 1,
      };
    });
}

export function detailBatchTransition(
  state: DetailBatchMachineState,
  event: DetailBatchMachineEvent,
): DetailBatchMachineState {
  switch (event.type) {
    case "START_BATCH": {
      if (event.plan.length === 0) return state;
      const nextSeq = state.batchSeq + 1;
      const slots: DetailBatchSlot[] = event.plan.map((item) => ({
        id: item.id,
        presetId: item.presetId,
        group: item.group,
        specRole: item.specRole,
        titleKey: item.titleKey,
        reasonKey: item.reasonKey,
        detailHintEn: item.detailHintEn,
        status: "generating",
        included: true,
        artifact: null,
        candidates: [],
        selectedCandidateId: null,
        error: null,
        attempt: 1,
      }));
      return {
        phase: "generating",
        batchSeq: nextSeq,
        activeSeq: nextSeq,
        detailSignature: event.detailSignature,
        autoTriggered: event.autoTriggered,
        slots,
        activeSlotId: slots[0].id,
        finalizedAt: null,
        staleAfterEdit: false,
        error: null,
      };
    }

    case "LOAD_PRESET_BATCH": {
      if (event.slots.length === 0) return state;
      const nextSeq = state.batchSeq + 1;
      const normalizedSlots: DetailBatchSlot[] = event.slots.map((slot) => {
        const picked =
          slot.candidates.find((c) => c.id === slot.selectedCandidateId) ??
          slot.artifact ??
          slot.candidates[0] ??
          null;
        return {
          ...slot,
          status: picked ? "ready" : "error",
          artifact: picked,
          selectedCandidateId: picked?.id ?? null,
          error: picked ? null : slot.error || "Missing candidate",
        };
      });
      const hasReady = normalizedSlots.some((s) => s.status === "ready");
      return {
        phase: hasReady ? "pending_review" : "error",
        batchSeq: nextSeq,
        activeSeq: null,
        detailSignature: event.detailSignature,
        autoTriggered: false,
        slots: normalizedSlots,
        activeSlotId: normalizedSlots[0].id,
        finalizedAt: null,
        staleAfterEdit: false,
        error: hasReady ? null : "No batch candidates available",
      };
    }

    case "PLATE_SUCCEED": {
      if (state.phase !== "generating" || event.seq !== state.activeSeq) {
        return state;
      }
      const exists = state.slots.some((s) => s.id === event.slotId);
      if (!exists) return state;

      const rawCandidates =
        Array.isArray(event.candidates) && event.candidates.length > 0
          ? event.candidates
          : [event.artifact];
      const pendingCandidates: ApprovalArtifact[] = rawCandidates.map((item) => ({
        ...item,
        status: "pending",
      }));
      const primary = pendingCandidates[0];

      const nextSlots: DetailBatchSlot[] = state.slots.map((slot) =>
        slot.id === event.slotId
          ? {
              ...slot,
              status: "ready",
              included: true,
              artifact: primary,
              candidates: pendingCandidates,
              selectedCandidateId: primary.id,
              error: null,
            }
          : slot,
      );
      const stillGenerating = nextSlots.some((s) => s.status === "generating");
      return {
        ...state,
        phase: stillGenerating ? "generating" : "pending_review",
        activeSeq: stillGenerating ? state.activeSeq : null,
        slots: nextSlots,
        activeSlotId:
          state.activeSlotId &&
          nextSlots.some(
            (s) => s.id === state.activeSlotId && s.status === "ready",
          )
            ? state.activeSlotId
            : event.slotId,
        finalizedAt: null,
        error: null,
      };
    }

    case "PLATE_FAIL": {
      if (state.phase !== "generating" || event.seq !== state.activeSeq) {
        return state;
      }
      const exists = state.slots.some((s) => s.id === event.slotId);
      if (!exists) return state;

      const nextSlots: DetailBatchSlot[] = state.slots.map((slot) =>
        slot.id === event.slotId
          ? {
              ...slot,
              status: "error",
              error: event.error,
            }
          : slot,
      );
      const stillGenerating = nextSlots.some((s) => s.status === "generating");
      if (stillGenerating) {
        return {
          ...state,
          slots: nextSlots,
        };
      }
      const hasReady = nextSlots.some((s) => s.status === "ready");
      return {
        ...state,
        phase: hasReady ? "pending_review" : "error",
        activeSeq: null,
        slots: nextSlots,
        finalizedAt: null,
        error: hasReady ? null : event.error,
      };
    }

    case "START_SLOT_REGEN": {
      if (state.phase === "idle" || state.activeSeq !== null) {
        return state;
      }
      const target = state.slots.find((s) => s.id === event.slotId);
      if (!target) return state;
      const nextSeq = state.batchSeq + 1;
      const nextSlots: DetailBatchSlot[] = state.slots.map((slot) =>
        slot.id === event.slotId
          ? {
              ...slot,
              status: "generating",
              error: null,
              attempt: slot.attempt + 1,
            }
          : slot,
      );
      return {
        ...state,
        phase: "generating",
        batchSeq: nextSeq,
        activeSeq: nextSeq,
        slots: nextSlots,
        activeSlotId: event.slotId,
        finalizedAt: null,
        error: null,
      };
    }

    case "SELECT_SLOT": {
      if (!state.slots.some((s) => s.id === event.slotId)) return state;
      return {
        ...state,
        activeSlotId: event.slotId,
      };
    }

    case "SELECT_SLOT_CANDIDATE": {
      if (state.activeSeq !== null) return state;
      const target = state.slots.find((s) => s.id === event.slotId);
      if (!target || target.status !== "ready") return state;
      const picked = target.candidates.find((c) => c.id === event.candidateId);
      if (!picked) return state;
      if (target.selectedCandidateId === picked.id) return state;

      const nextSlots: DetailBatchSlot[] = state.slots.map((slot) => {
        if (slot.id !== event.slotId) return slot;
        const nextArtifact: ApprovalArtifact = { ...picked, status: "pending" };
        return {
          ...slot,
          artifact: nextArtifact,
          candidates: slot.candidates.map((c) =>
            c.id === picked.id ? nextArtifact : { ...c, status: "pending" },
          ),
          selectedCandidateId: picked.id,
        };
      });
      return {
        ...state,
        phase: "pending_review",
        slots: nextSlots,
        activeSlotId: event.slotId,
        finalizedAt: null,
      };
    }

    case "TOGGLE_SLOT_INCLUDE": {
      if (state.activeSeq !== null) return state;
      const target = state.slots.find((s) => s.id === event.slotId);
      if (!target || target.status !== "ready") return state;

      const nextSlots: DetailBatchSlot[] = state.slots.map((slot) =>
        slot.id === event.slotId
          ? { ...slot, included: !slot.included }
          : slot,
      );
      return {
        ...state,
        phase: "pending_review",
        slots: nextSlots,
        finalizedAt: null,
      };
    }

    case "FINALIZE_BATCH": {
      if (state.phase !== "pending_review" || state.activeSeq !== null) {
        return state;
      }
      const includedReady = state.slots.filter(
        (s) => s.status === "ready" && s.included && Boolean(s.artifact),
      );
      if (includedReady.length === 0) return state;

      const nextSlots: DetailBatchSlot[] = state.slots.map((slot) => {
        if (slot.status !== "ready" || !slot.included || !slot.artifact) {
          return slot;
        }
        const approvedArt: ApprovalArtifact = {
          ...slot.artifact,
          status: "approved",
          approvedAt: event.finalizedAt,
        };
        return {
          ...slot,
          artifact: approvedArt,
          candidates:
            slot.candidates.length > 0
              ? slot.candidates.map((c) =>
                  c.id === approvedArt.id
                    ? approvedArt
                    : { ...c, status: "pending" },
                )
              : [approvedArt],
          selectedCandidateId: approvedArt.id,
        };
      });
      return {
        ...state,
        phase: "finalized",
        slots: nextSlots,
        finalizedAt: event.finalizedAt,
        staleAfterEdit: false,
        error: null,
      };
    }

    case "MARK_STALE": {
      if (state.phase === "idle") return state;
      if (state.phase === "generating") {
        const nextSeq = state.batchSeq + 1;
        const readySlots = state.slots.filter((s) => s.status === "ready");
        if (readySlots.length === 0) {
          return {
            phase: "idle",
            batchSeq: nextSeq,
            activeSeq: null,
            detailSignature: null,
            autoTriggered: false,
            slots: [],
            activeSlotId: null,
            finalizedAt: null,
            staleAfterEdit: false,
            error: null,
          };
        }
        const nextSlots: DetailBatchSlot[] = state.slots.map((slot) =>
          slot.status === "generating"
            ? { ...slot, status: "error", error: "Cancelled after design edit" }
            : slot,
        );
        return {
          ...state,
          phase: "pending_review",
          batchSeq: nextSeq,
          activeSeq: null,
          slots: nextSlots,
          finalizedAt: null,
          staleAfterEdit: true,
          error: null,
        };
      }
      return {
        ...state,
        staleAfterEdit: true,
      };
    }

    case "RESET": {
      return {
        phase: "idle",
        batchSeq: state.batchSeq + 1,
        activeSeq: null,
        detailSignature: null,
        autoTriggered: false,
        slots: [],
        activeSlotId: null,
        finalizedAt: null,
        staleAfterEdit: false,
        error: null,
      };
    }
  }
}

export function assertDetailBatchInvariants(
  state: DetailBatchMachineState,
): void {
  const anyGenerating = state.slots.some((s) => s.status === "generating");
  const anyReady = state.slots.some((s) => s.status === "ready");
  const anyIncludedApproved = state.slots.some(
    (s) =>
      s.status === "ready" &&
      s.included &&
      s.artifact?.status === "approved",
  );

  if (state.phase === "generating") {
    if (state.activeSeq !== state.batchSeq || state.activeSeq <= 0) {
      throw new Error(
        "DetailBatchMachine invariant violated: generating requires activeSeq === batchSeq > 0",
      );
    }
    if (!anyGenerating) {
      throw new Error(
        "DetailBatchMachine invariant violated: generating requires at least one generating slot",
      );
    }
    if (state.finalizedAt !== null || state.error !== null) {
      throw new Error(
        "DetailBatchMachine invariant violated: generating requires finalizedAt === null and error === null",
      );
    }
  } else {
    if (state.activeSeq !== null) {
      throw new Error(
        "DetailBatchMachine invariant violated: non-generating phase requires activeSeq === null",
      );
    }
    if (anyGenerating) {
      throw new Error(
        "DetailBatchMachine invariant violated: non-generating phase cannot have generating slots",
      );
    }
  }

  if (state.phase === "idle") {
    if (
      state.slots.length !== 0 ||
      state.finalizedAt !== null ||
      state.error !== null
    ) {
      throw new Error(
        "DetailBatchMachine invariant violated: idle requires empty slots, null finalizedAt, null error",
      );
    }
  }

  if (state.phase === "pending_review") {
    if (!anyReady || state.finalizedAt !== null) {
      throw new Error(
        "DetailBatchMachine invariant violated: pending_review requires >=1 ready slot and null finalizedAt",
      );
    }
  }

  if (state.phase === "finalized") {
    if (state.finalizedAt === null || !anyIncludedApproved) {
      throw new Error(
        "DetailBatchMachine invariant violated: finalized requires finalizedAt and >=1 included approved ready slot",
      );
    }
  }

  if (state.phase === "error") {
    if (
      state.error === null ||
      state.slots.length === 0 ||
      !state.slots.every((s) => s.status === "error") ||
      state.finalizedAt !== null
    ) {
      throw new Error(
        "DetailBatchMachine invariant violated: error phase requires all slots in error and non-null error",
      );
    }
  }
}
