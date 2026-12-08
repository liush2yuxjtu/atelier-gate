import type { Locale } from "../i18n/core.ts";
import type {
  ApprovalArtifact,
  ApprovalGroup,
  ApprovalPresetId,
  GarmentPackage,
} from "../types";
import { TOTAL_GATES } from "./evaluationMachine.ts";

export type VisualApprovalPhase =
  | "idle"
  | "generating"
  | "pending_review"
  | "approved"
  | "regenerating"
  | "error";

export type ApprovalViewMode = "generated" | "compare";

export interface ImageApprovalHint {
  kind: "missing_input" | "ready_finalize";
  label: string;
  group: ApprovalGroup;
  preset: ApprovalPresetId;
}

export interface VisualApprovalMachineState {
  phase: VisualApprovalPhase;
  group: ApprovalGroup;
  preset: ApprovalPresetId;
  draftNote: string;
  viewMode: ApprovalViewMode;
  genSeq: number;
  activeSeq: number | null;
  artifact: ApprovalArtifact | null;
  humanApproved: boolean;
  gallery: ApprovalArtifact[];
  error: string | null;
}

export type VisualApprovalMachineEvent =
  | {
      type: "CONFIGURE";
      group?: ApprovalGroup;
      preset?: ApprovalPresetId;
      draftNote?: string;
    }
  | { type: "SELECT_GROUP"; group: ApprovalGroup; firstPreset: ApprovalPresetId }
  | { type: "SELECT_PRESET"; preset: ApprovalPresetId }
  | { type: "SET_VIEW_MODE"; viewMode: ApprovalViewMode }
  | { type: "START_GENERATE"; preset: ApprovalPresetId; note: string }
  | { type: "GENERATE_SUCCEED"; seq: number; artifact: ApprovalArtifact }
  | { type: "GENERATE_FAIL"; seq: number; error: string }
  | { type: "APPROVE"; approvedAt: number }
  | { type: "REJECT_AND_REGENERATE"; preset: ApprovalPresetId; note: string }
  | { type: "RESET"; hasBackImage: boolean };

export const VISUAL_APPROVAL_TRANSITIONS: Record<
  VisualApprovalPhase,
  Readonly<Partial<Record<VisualApprovalMachineEvent["type"], VisualApprovalPhase>>>
> = {
  idle: {
    CONFIGURE: "idle",
    SELECT_GROUP: "idle",
    SELECT_PRESET: "idle",
    START_GENERATE: "generating",
    RESET: "idle",
  },
  generating: {
    GENERATE_SUCCEED: "pending_review",
    GENERATE_FAIL: "error",
    RESET: "idle",
  },
  pending_review: {
    CONFIGURE: "pending_review",
    SELECT_GROUP: "pending_review",
    SELECT_PRESET: "pending_review",
    SET_VIEW_MODE: "pending_review",
    START_GENERATE: "generating",
    APPROVE: "approved",
    REJECT_AND_REGENERATE: "regenerating",
    RESET: "idle",
  },
  approved: {
    CONFIGURE: "approved",
    SELECT_GROUP: "approved",
    SELECT_PRESET: "approved",
    SET_VIEW_MODE: "approved",
    START_GENERATE: "generating",
    REJECT_AND_REGENERATE: "regenerating",
    RESET: "idle",
  },
  regenerating: {
    GENERATE_SUCCEED: "pending_review",
    GENERATE_FAIL: "error",
    RESET: "idle",
  },
  error: {
    CONFIGURE: "error",
    SELECT_GROUP: "error",
    SELECT_PRESET: "error",
    START_GENERATE: "generating",
    REJECT_AND_REGENERATE: "regenerating",
    RESET: "idle",
  },
};

export function createInitialVisualApprovalState(
  hasBackImage = false,
): VisualApprovalMachineState {
  return {
    phase: "idle",
    group: hasBackImage ? "final_handoff" : "missing_view",
    preset: hasBackImage ? "final_signoff" : "missing_back",
    draftNote: "",
    viewMode: "generated",
    genSeq: 0,
    activeSeq: null,
    artifact: null,
    humanApproved: false,
    gallery: [],
    error: null,
  };
}

export function isApprovalBusy(state: VisualApprovalMachineState): boolean {
  return state.phase === "generating" || state.phase === "regenerating";
}

export function getVisualApprovalStatusLabel(
  state: VisualApprovalMachineState,
  locale: Locale = "zh-CN",
): string {
  const isEn = locale === "en";
  switch (state.phase) {
    case "generating":
    case "regenerating":
      return isEn ? "Rendering" : "生成中";
    case "approved":
      return isEn ? "Approved" : "已人工签核";
    case "pending_review":
      return isEn ? "Pending Sign-Off" : "待人工签核";
    case "error":
      return isEn ? "Render Error" : "生成异常";
    case "idle":
      return isEn ? "Manual Trigger" : "手动触发";
  }
}

/**
 * Strict 2-condition hint policy:
 * ONLY hint when inputs are missing (blocking progress) OR all 8 gates are ready to finalize.
 */
export function computeVisualApprovalHint(
  garment: Pick<GarmentPackage, "frontImage" | "backImage" | "dxfPreview">,
  passedCount: number,
  approvalState: VisualApprovalMachineState,
  locale: Locale = "zh-CN",
): ImageApprovalHint | null {
  const isEn = locale === "en";
  if (!garment.frontImage && !garment.dxfPreview) {
    return null;
  }
  if (!garment.backImage) {
    return {
      kind: "missing_input",
      label: isEn ? "No back photo · Generate manually" : "缺背图 · 手动补全",
      group: "missing_view",
      preset: "missing_back",
    };
  }
  if (passedCount === TOTAL_GATES && !approvalState.humanApproved) {
    return {
      kind: "ready_finalize",
      label: isEn ? "8/8 Ready · Final sign-off" : "8/8 就绪 · 定稿签核",
      group: "final_handoff",
      preset: "final_signoff",
    };
  }
  return null;
}

export function visualApprovalTransition(
  state: VisualApprovalMachineState,
  event: VisualApprovalMachineEvent,
): VisualApprovalMachineState {
  switch (event.type) {
    case "CONFIGURE": {
      if (isApprovalBusy(state)) return state;
      return {
        ...state,
        group: event.group ?? state.group,
        preset: event.preset ?? state.preset,
        draftNote:
          typeof event.draftNote === "string" ? event.draftNote : state.draftNote,
        error: state.phase === "error" ? null : state.error,
        phase: state.phase === "error" ? (state.artifact ? "pending_review" : "idle") : state.phase,
      };
    }
    case "SELECT_GROUP": {
      if (isApprovalBusy(state)) return state;
      return {
        ...state,
        group: event.group,
        preset: event.firstPreset,
      };
    }
    case "SELECT_PRESET": {
      if (isApprovalBusy(state)) return state;
      return {
        ...state,
        preset: event.preset,
      };
    }
    case "SET_VIEW_MODE": {
      if (!state.artifact || isApprovalBusy(state)) return state;
      return {
        ...state,
        viewMode: event.viewMode,
      };
    }
    case "START_GENERATE": {
      if (isApprovalBusy(state)) return state;
      const nextSeq = state.genSeq + 1;
      return {
        ...state,
        phase: "generating",
        preset: event.preset,
        draftNote: event.note,
        genSeq: nextSeq,
        activeSeq: nextSeq,
        humanApproved: false,
        error: null,
      };
    }
    case "REJECT_AND_REGENERATE": {
      if (isApprovalBusy(state)) return state;
      const nextSeq = state.genSeq + 1;
      const rejectedArtifact: ApprovalArtifact | null = state.artifact
        ? { ...state.artifact, status: "rejected" }
        : null;
      return {
        ...state,
        phase: rejectedArtifact ? "regenerating" : "generating",
        preset: event.preset,
        draftNote: event.note,
        genSeq: nextSeq,
        activeSeq: nextSeq,
        artifact: rejectedArtifact,
        humanApproved: false,
        error: null,
      };
    }
    case "GENERATE_SUCCEED": {
      if (!isApprovalBusy(state) || event.seq !== state.activeSeq) {
        return state;
      }
      const pendingArtifact: ApprovalArtifact = {
        ...event.artifact,
        status: "pending",
      };
      return {
        ...state,
        phase: "pending_review",
        activeSeq: null,
        artifact: pendingArtifact,
        humanApproved: false,
        viewMode: "generated",
        error: null,
      };
    }
    case "GENERATE_FAIL": {
      if (!isApprovalBusy(state) || event.seq !== state.activeSeq) {
        return state;
      }
      return {
        ...state,
        phase: "error",
        activeSeq: null,
        humanApproved: false,
        error: event.error,
      };
    }
    case "APPROVE": {
      if (state.phase !== "pending_review" || !state.artifact) {
        return state;
      }
      const approvedArtifact: ApprovalArtifact = {
        ...state.artifact,
        status: "approved",
        approvedAt: event.approvedAt,
      };
      const nextGallery = [
        ...state.gallery.filter(
          (a) =>
            a.presetId !== approvedArtifact.presetId &&
            a.id !== approvedArtifact.id,
        ),
        approvedArtifact,
      ];
      return {
        ...state,
        phase: "approved",
        artifact: approvedArtifact,
        humanApproved: true,
        gallery: nextGallery,
        error: null,
      };
    }
    case "RESET": {
      return {
        phase: "idle",
        group: event.hasBackImage ? "final_handoff" : "missing_view",
        preset: event.hasBackImage ? "final_signoff" : "missing_back",
        draftNote: "",
        viewMode: "generated",
        genSeq: state.genSeq + 1,
        activeSeq: null,
        artifact: null,
        humanApproved: false,
        gallery: [],
        error: null,
      };
    }
  }
}

export function assertVisualApprovalInvariants(
  state: VisualApprovalMachineState,
): void {
  const busy = isApprovalBusy(state);
  if (busy) {
    if (state.activeSeq !== state.genSeq || state.activeSeq <= 0) {
      throw new Error(
        "VisualApprovalMachine invariant violated: busy phase requires activeSeq === genSeq > 0",
      );
    }
    if (state.humanApproved) {
      throw new Error(
        "VisualApprovalMachine invariant violated: cannot be humanApproved while busy",
      );
    }
    if (state.error !== null) {
      throw new Error(
        "VisualApprovalMachine invariant violated: error must be null while busy",
      );
    }
  } else if (state.activeSeq !== null) {
    throw new Error(
      "VisualApprovalMachine invariant violated: non-busy phase must have activeSeq === null",
    );
  }

  if (state.phase === "approved") {
    if (!state.humanApproved || !state.artifact || state.artifact.status !== "approved") {
      throw new Error(
        "VisualApprovalMachine invariant violated: approved phase requires humanApproved && artifact.status === 'approved'",
      );
    }
  } else if (state.humanApproved) {
    throw new Error(
      "VisualApprovalMachine invariant violated: humanApproved can ONLY be true in approved phase",
    );
  }

  if (state.phase === "pending_review") {
    if (!state.artifact || state.artifact.status !== "pending") {
      throw new Error(
        "VisualApprovalMachine invariant violated: pending_review requires artifact.status === 'pending'",
      );
    }
  }

  if (state.phase === "regenerating") {
    if (!state.artifact || state.artifact.status !== "rejected") {
      throw new Error(
        "VisualApprovalMachine invariant violated: regenerating requires rejected prior artifact",
      );
    }
  }

  if (state.phase === "error" && state.error === null) {
    throw new Error(
      "VisualApprovalMachine invariant violated: error phase requires error message",
    );
  }
}
