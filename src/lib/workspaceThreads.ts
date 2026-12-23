import type { CameraState } from "../components/canvas/InfiniteCanvas";
import { computeGarmentDetailSignature } from "./detailBatchPlan.ts";
import type { MessageKey } from "./i18n";
import { createInitialEvaluationState, evaluationTransition, TOTAL_GATES, type EvaluationMachineEvent, type EvaluationMachineState } from "./machines/evaluationMachine.ts";
import { createInitialVisualApprovalState, visualApprovalTransition, isApprovalBusy, type VisualApprovalMachineEvent, type VisualApprovalMachineState } from "./machines/visualApprovalMachine.ts";
import { createInitialDetailBatchState, detailBatchTransition, getDetailBatchProgress, isDetailBatchBusy, type DetailBatchMachineEvent, type DetailBatchMachineState } from "./machines/detailBatchMachine.ts";
import { createInitialHandoffPackState, handoffPackTransition, type HandoffPackMachineEvent, type HandoffPackMachineState } from "./machines/handoffPackMachine.ts";
import type {
  ApprovalArtifact,
  CanvasNode,
  ElementKind,
  FixedPresetKind,
  GarmentPackage,
  OptionHintMap,
} from "./types";

export type StatusNotice =
  | { key: MessageKey; params?: Record<string, string | number> }
  | {
      kind: "eval_next";
      label: string;
      targetKind: Exclude<ElementKind, "source_board">;
    }
  | { raw: string }
  | null;

export interface WorkspaceThreadState {
  threadId: string;
  basePresetId: string;
  forkLetter: string | null;
  designRevision: number;
  garment: GarmentPackage;
  nodes: CanvasNode[];
  focusedNodeId: string | null;
  camera: CameraState;
  statusNotice: StatusNotice;
  activePreset: FixedPresetKind;
  optionHints: OptionHintMap;
  isEvaluatingHints: boolean;
  initialPresetSignature: string;
  hasEvaluatedOnce: boolean;
  hasUnreadCompletion: boolean;
  evalMachine: EvaluationMachineState;
  approvalMachine: VisualApprovalMachineState;
  detailBatch: DetailBatchMachineState;
  handoffMachine: HandoffPackMachineState;
}

export interface WorkspaceThreadsStore {
  activeThreadId: string;
  threads: Record<string, WorkspaceThreadState>;
  order: string[];
}

export interface ThreadActivitySummary {
  threadId: string;
  basePresetId: string;
  forkLetter: string | null;
  isActive: boolean;
  isGenerating: boolean;
  hasUnreadCompletion: boolean;
  isSiblingFork: boolean;
  readyCount: number;
  totalCount: number;
  mode: "batch" | "single" | "idle";
  thumbnail: string | null;
}

export function cloneGarmentPackage(garment: GarmentPackage, nextId?: string): GarmentPackage {
  return {
    ...garment,
    id: nextId ?? garment.id,
    garmentSpec: garment.garmentSpec ? structuredClone(garment.garmentSpec) : undefined,
    pins: Array.isArray(garment.pins) ? garment.pins.map((p) => ({ ...p })) : [],
    approvalArtifact: garment.approvalArtifact ? { ...garment.approvalArtifact } : null,
    approvalGallery: Array.isArray(garment.approvalGallery)
      ? garment.approvalGallery.map((a) => ({ ...a }))
      : [],
    specBlindSpots: Array.isArray(garment.specBlindSpots)
      ? garment.specBlindSpots.map((s) => ({
          ...s,
          candidates: s.candidates.map((c) => ({ ...c })),
        }))
      : garment.specBlindSpots,
  };
}

export function createWorkspaceThreadState(params: {
  threadId: string;
  basePresetId: string;
  forkLetter?: string | null;
  garment: GarmentPackage;
  nodes: CanvasNode[];
  camera: CameraState;
  optionHints?: OptionHintMap;
  statusNotice?: StatusNotice;
}): WorkspaceThreadState {
  const freshGarment = cloneGarmentPackage(params.garment, params.threadId);
  bindGarmentArtifacts(freshGarment, params.threadId + ":0");
  return {
    threadId: params.threadId,
    basePresetId: params.basePresetId,
    forkLetter: params.forkLetter ?? null,
    designRevision: 0,
    garment: freshGarment,
    nodes: params.nodes.map((n) => ({ ...n })),
    focusedNodeId: "source_board",
    camera: { ...params.camera },
    statusNotice: params.statusNotice ?? null,
    activePreset: "view_pair",
    optionHints: params.optionHints ? { ...params.optionHints } : {},
    isEvaluatingHints: false,
    initialPresetSignature: computeGarmentDetailSignature(freshGarment),
    hasEvaluatedOnce: false,
    hasUnreadCompletion: false,
    evalMachine: createInitialEvaluationState(),
    approvalMachine: createInitialVisualApprovalState(Boolean(freshGarment.backImage)),
    detailBatch: createInitialDetailBatchState(),
    handoffMachine: createInitialHandoffPackState(),
  };
}

export function createInitialWorkspaceThreadsStore(
  initialThread: WorkspaceThreadState,
): WorkspaceThreadsStore {
  return {
    activeThreadId: initialThread.threadId,
    threads: {
      [initialThread.threadId]: initialThread,
    },
    order: [initialThread.threadId],
  };
}

export type WorkspaceThreadsAction =
  | {
      type: "SWITCH_OR_INIT";
      threadId: string;
      createIfMissing: () => WorkspaceThreadState;
    }
  | {
      type: "RESET_THREAD";
      threadId: string;
      freshThread: WorkspaceThreadState;
      activate?: boolean;
    }
  | {
      type: "FORK_THREAD";
      sourceThreadId: string;
      forkThreadId: string;
      forkLetter: string;
      forkNotice: StatusNotice;
    }
  | {
      type: "REMOVE_THREAD";
      threadId: string;
      fallbackThreadId: string;
    }
  | {
      type: "UPDATE_GARMENT";
      threadId?: string;
      updater: GarmentPackage | ((prev: GarmentPackage) => GarmentPackage);
      expectedRevision?: number;
    }
  | {
      type: "UPDATE_NODES";
      threadId?: string;
      updater: CanvasNode[] | ((prev: CanvasNode[]) => CanvasNode[]);
      computeCamera?: (nextNodes: CanvasNode[]) => CameraState;
    }
  | {
      type: "SET_CAMERA";
      threadId?: string;
      updater: CameraState | ((prev: CameraState) => CameraState);
    }
  | {
      type: "SET_FOCUSED_NODE";
      threadId?: string;
      nodeId: string | null;
    }
  | {
      type: "SET_ACTIVE_PRESET";
      threadId?: string;
      preset: FixedPresetKind;
    }
  | {
      type: "SET_STATUS_NOTICE";
      threadId?: string;
      notice: StatusNotice;
    }
  | {
      type: "SET_OPTION_HINTS";
      threadId?: string;
      hints: OptionHintMap;
    }
  | {
      type: "SET_EVALUATING_HINTS";
      threadId?: string;
      value: boolean;
    }
  | {
      type: "MARK_EVALUATED";
      threadId?: string;
    }
  | {
      type: "DISPATCH_EVAL";
      threadId?: string;
      action: EvaluationMachineEvent;
    }
  | {
      type: "DISPATCH_APPROVAL";
      threadId?: string;
      action: VisualApprovalMachineEvent;
    }
  | {
      type: "DISPATCH_DETAIL_BATCH";
      threadId?: string;
      action: DetailBatchMachineEvent;
    }
  | {
      type: "DISPATCH_HANDOFF";
      threadId?: string;
      action: HandoffPackMachineEvent;
    };

function patchThread(
  store: WorkspaceThreadsStore,
  targetId: string | undefined,
  updater: (thread: WorkspaceThreadState) => WorkspaceThreadState,
): WorkspaceThreadsStore {
  const id = targetId ?? store.activeThreadId;
  const current = store.threads[id];
  if (!current) return store;
  const next = updater(current);
  if (next === current) return store;
  return {
    ...store,
    threads: {
      ...store.threads,
      [id]: next,
    },
  };
}

const CONFIRMATION_FIELDS = [
  "viewsConfirmed", "colorConfirmed", "fabricConfirmed", "trimConfirmed",
  "sleeveConfirmed", "silhouetteConfirmed", "closureConfirmed", "patternConfirmed",
] as const;

function designSignature(thread: WorkspaceThreadState): string {
  return thread.threadId + ":" + thread.designRevision;
}

function bindGarmentArtifacts(garment: GarmentPackage, signature: string): void {
  const stamp = (art: ApprovalArtifact) => ({ ...art, designSignature: signature });
  if (garment.approvalArtifact) garment.approvalArtifact = stamp(garment.approvalArtifact);
  garment.approvalGallery = garment.approvalGallery?.map(stamp);
  garment.specBlindSpots = garment.specBlindSpots?.map((spot) => ({
    ...spot, candidates: spot.candidates.map(stamp),
  }));
}

function updateGarment(thread: WorkspaceThreadState, garment: GarmentPackage): WorkspaceThreadState {
  if (garment === thread.garment) return thread;
  const previous = thread.garment;
  const changedDesign = garment.dxfPreview !== previous.dxfPreview ||
    computeGarmentDetailSignature(garment) !== computeGarmentDetailSignature(previous);
  const changedConfirmations = CONFIRMATION_FIELDS.some((key) => garment[key] !== previous[key]);
  const next = {
    ...thread,
    garment,
    handoffMachine: handoffPackTransition(thread.handoffMachine, { type: "INVALIDATE" }),
  };
  if (changedDesign || changedConfirmations) {
    next.evalMachine = evaluationTransition(thread.evalMachine, { type: "RESET" });
    next.isEvaluatingHints = false;
    next.nodes = thread.nodes.filter(({ kind }) => kind !== "ready_seal");
    if (thread.focusedNodeId === "ready_seal") next.focusedNodeId = "source_board";
  }
  if (changedDesign) {
    next.designRevision += 1;
    next.garment = { ...garment, humanApproved: false, approvalArtifact: null, approvalGallery: [], specBlindSpots: [] };
    next.approvalMachine = visualApprovalTransition(thread.approvalMachine, { type: "RESET", hasBackImage: Boolean(garment.backImage) });
    next.detailBatch = detailBatchTransition(thread.detailBatch, { type: "RESET" });
    next.hasUnreadCompletion = false;
  }
  return next;
}

export function workspaceThreadsReducer(
  store: WorkspaceThreadsStore,
  action: WorkspaceThreadsAction,
): WorkspaceThreadsStore {
  switch (action.type) {
    case "SWITCH_OR_INIT": {
      const existing = store.threads[action.threadId];
      if (existing) {
        const cleared = existing.hasUnreadCompletion
          ? { ...existing, hasUnreadCompletion: false }
          : existing;
        return {
          ...store,
          activeThreadId: action.threadId,
          threads:
            cleared === existing
              ? store.threads
              : { ...store.threads, [action.threadId]: cleared },
        };
      }
      const created = action.createIfMissing();
      return {
        activeThreadId: created.threadId,
        threads: {
          ...store.threads,
          [created.threadId]: created,
        },
        order: [...store.order, created.threadId],
      };
    }

    case "RESET_THREAD": {
      const current = store.threads[action.threadId];
      const fresh = action.freshThread;
      const reset = current ? {
        ...fresh,
        garment: { ...fresh.garment },
        designRevision: current.designRevision + 1,
        evalMachine: { ...fresh.evalMachine, requestSeq: current.evalMachine.requestSeq },
        approvalMachine: { ...fresh.approvalMachine, genSeq: current.approvalMachine.genSeq },
        detailBatch: { ...fresh.detailBatch, batchSeq: current.detailBatch.batchSeq },
        handoffMachine: { ...fresh.handoffMachine, packSeq: current.handoffMachine.packSeq },
      } : fresh;
      if (current) bindGarmentArtifacts(reset.garment, designSignature(reset));
      return {
        activeThreadId: action.activate ? action.threadId : store.activeThreadId,
        threads: { ...store.threads, [action.threadId]: reset },
        order: current ? store.order : [...store.order, action.threadId],
      };
    }

    case "FORK_THREAD": {
      const source = store.threads[action.sourceThreadId];
      if (!source || store.threads[action.forkThreadId]) return store;
      const forkedThread = createWorkspaceThreadState({
        threadId: action.forkThreadId,
        basePresetId: source.basePresetId,
        forkLetter: action.forkLetter,
        garment: { ...source.garment, humanApproved: false },
        nodes: source.nodes.filter((node) => node.kind !== "ready_seal"),
        camera: source.camera,
        optionHints: source.optionHints,
        statusNotice: action.forkNotice,
      });
      return {
        activeThreadId: forkedThread.threadId,
        threads: { ...store.threads, [forkedThread.threadId]: forkedThread },
        order: [...store.order, forkedThread.threadId],
      };
    }

    case "REMOVE_THREAD": {
      if (!store.threads[action.threadId]) return store;
      const nextThreads = { ...store.threads };
      delete nextThreads[action.threadId];
      const nextOrder = store.order.filter((id) => id !== action.threadId);
      const nextActive =
        store.activeThreadId === action.threadId
          ? nextThreads[action.fallbackThreadId]
            ? action.fallbackThreadId
            : nextOrder[0] ?? action.fallbackThreadId
          : store.activeThreadId;
      return {
        activeThreadId: nextActive,
        threads: nextThreads,
        order: nextOrder,
      };
    }

    case "UPDATE_GARMENT":
      return patchThread(store, action.threadId, (thread) => {
        if (action.expectedRevision !== undefined && action.expectedRevision !== thread.designRevision) return thread;
        const nextGarment = typeof action.updater === "function" ? action.updater(thread.garment) : action.updater;
        return updateGarment(thread, nextGarment);
      });

    case "UPDATE_NODES":
      return patchThread(store, action.threadId, (thread) => {
        const nextNodes =
          typeof action.updater === "function"
            ? action.updater(thread.nodes)
            : action.updater;
        const nextCamera = action.computeCamera
          ? action.computeCamera(nextNodes)
          : thread.camera;
        return {
          ...thread,
          nodes: nextNodes,
          camera: nextCamera,
        };
      });

    case "SET_CAMERA":
      return patchThread(store, action.threadId, (thread) => {
        const nextCamera =
          typeof action.updater === "function"
            ? action.updater(thread.camera)
            : action.updater;
        return { ...thread, camera: nextCamera };
      });

    case "SET_FOCUSED_NODE":
      return patchThread(store, action.threadId, (thread) =>
        thread.focusedNodeId === action.nodeId
          ? thread
          : { ...thread, focusedNodeId: action.nodeId },
      );

    case "SET_ACTIVE_PRESET":
      return patchThread(store, action.threadId, (thread) =>
        thread.activePreset === action.preset
          ? thread
          : { ...thread, activePreset: action.preset },
      );

    case "SET_STATUS_NOTICE":
      return patchThread(store, action.threadId, (thread) => ({
        ...thread,
        statusNotice: action.notice,
      }));

    case "SET_OPTION_HINTS":
      return patchThread(store, action.threadId, (thread) => ({
        ...thread,
        optionHints: action.hints,
      }));

    case "SET_EVALUATING_HINTS":
      return patchThread(store, action.threadId, (thread) =>
        thread.isEvaluatingHints === action.value
          ? thread
          : { ...thread, isEvaluatingHints: action.value },
      );

    case "MARK_EVALUATED":
      return patchThread(store, action.threadId, (thread) =>
        thread.hasEvaluatedOnce ? thread : { ...thread, hasEvaluatedOnce: true },
      );

    case "DISPATCH_EVAL":
      return patchThread(store, action.threadId, (thread) => {
        const nextEval = evaluationTransition(thread.evalMachine, action.action);
        if (nextEval === thread.evalMachine) return thread;
        const intentPatch = action.action.type === "SUCCEED" ? action.action.response.intentPatch : null;
        const updates = intentPatch && Object.keys(intentPatch).length
          ? updateGarment(thread, { ...thread.garment, ...intentPatch })
          : thread;
        const gateStatusChanged = (thread.evalMachine.passedCount === TOTAL_GATES) !== (nextEval.passedCount === TOTAL_GATES);
        return {
          ...updates,
          handoffMachine: gateStatusChanged && updates === thread
            ? handoffPackTransition(thread.handoffMachine, { type: "INVALIDATE" })
            : updates.handoffMachine,
          evalMachine: nextEval,
          hasEvaluatedOnce: thread.hasEvaluatedOnce || nextEval.phase === "evaluated",
        };
      });

    case "DISPATCH_APPROVAL":
      return patchThread(store, action.threadId, (thread) => {
        const signature = designSignature(thread);
        const current = thread.approvalMachine;
        let event = action.action;
        if (event.type === "APPROVE" && current.artifact?.designSignature !== signature) return thread;
        if (event.type === "LOAD_CANDIDATES" && event.candidates.some((art) => art.designSignature !== signature)) return thread;
        if (event.type === "GENERATE_SUCCEED") {
          const stamp = (art: ApprovalArtifact) => ({ ...art, designSignature: signature });
          event = { ...event, artifact: stamp(event.artifact), candidates: event.candidates?.map(stamp) };
        }
        const nextApproval = visualApprovalTransition(current, event);
        if (nextApproval === current) return thread;
        const justFinished = thread.threadId !== store.activeThreadId &&
          event.type === "GENERATE_SUCCEED" && nextApproval.phase === "pending_review";
        return {
          ...thread,
          approvalMachine: nextApproval,
          hasUnreadCompletion: thread.hasUnreadCompletion || justFinished,
        };
      });

    case "DISPATCH_DETAIL_BATCH":
      return patchThread(store, action.threadId, (thread) => {
        const signature = designSignature(thread);
        const prevBatch = thread.detailBatch;
        let event = action.action;
        if (event.type === "START_SLOT_REGEN" && prevBatch.staleAfterEdit) return thread;
        if (event.type === "FINALIZE_BATCH" && (
          prevBatch.staleAfterEdit || thread.evalMachine.passedCount !== TOTAL_GATES ||
          prevBatch.slots.some((slot) => slot.included && slot.status === "ready" && slot.artifact?.designSignature !== signature)
        )) return thread;
        if (event.type === "PLATE_SUCCEED") {
          const stamp = (art: ApprovalArtifact) => ({ ...art, designSignature: signature });
          event = { ...event, artifact: stamp(event.artifact), candidates: event.candidates?.map(stamp) };
        }
        const nextBatch = detailBatchTransition(prevBatch, event);
        if (nextBatch === prevBatch) return thread;
        const justFinished = thread.threadId !== store.activeThreadId &&
          prevBatch.phase === "generating" && nextBatch.phase === "pending_review";
        return {
          ...thread,
          detailBatch: nextBatch,
          hasUnreadCompletion: thread.hasUnreadCompletion || justFinished,
        };
      });

    case "DISPATCH_HANDOFF":
      return patchThread(store, action.threadId, (thread) => {
        const nextHandoff = handoffPackTransition(
          thread.handoffMachine,
          action.action,
        );
        if (nextHandoff === thread.handoffMachine) return thread;
        return { ...thread, handoffMachine: nextHandoff };
      });

    default:
      return store;
  }
}

export function getThreadActivitySummary(
  thread: WorkspaceThreadState,
  activeThreadId: string,
  activeBasePresetId: string,
): ThreadActivitySummary {
  const batchBusy = isDetailBatchBusy(thread.detailBatch);
  const approvalBusy = isApprovalBusy(thread.approvalMachine);
  const progress = getDetailBatchProgress(thread.detailBatch);
  const mode: "batch" | "single" | "idle" =
    batchBusy || thread.detailBatch.slots.length > 0
      ? "batch"
      : approvalBusy || Boolean(thread.approvalMachine.artifact)
        ? "single"
        : "idle";
  const readyCount =
    mode === "batch"
      ? progress.ready
      : thread.approvalMachine.artifact
        ? 1
        : 0;
  const totalCount =
    mode === "batch"
      ? progress.total
      : approvalBusy || thread.approvalMachine.artifact
        ? 1
        : 0;
  const thumbnail =
    thread.detailBatch.slots.find((s) => s.artifact?.imageUrl)?.artifact?.imageUrl ||
    thread.approvalMachine.artifact?.imageUrl ||
    thread.garment.frontImage ||
    null;

  return {
    threadId: thread.threadId,
    basePresetId: thread.basePresetId,
    forkLetter: thread.forkLetter,
    isActive: thread.threadId === activeThreadId,
    isGenerating: batchBusy || approvalBusy,
    hasUnreadCompletion: thread.hasUnreadCompletion,
    isSiblingFork:
      thread.basePresetId === activeBasePresetId &&
      (thread.forkLetter !== null ||
        thread.threadId !== activeThreadId),
    readyCount,
    totalCount,
    mode,
    thumbnail,
  };
}

export function getQuietMultiThreadSurface(store: WorkspaceThreadsStore): {
  backgroundRunning: ThreadActivitySummary[];
  backgroundUnread: ThreadActivitySummary[];
  siblingDirections: ThreadActivitySummary[];
  hasAnySurface: boolean;
} {
  const active = store.threads[store.activeThreadId];
  if (!active) {
    return {
      backgroundRunning: [],
      backgroundUnread: [],
      siblingDirections: [],
      hasAnySurface: false,
    };
  }
  const all = store.order
    .map((id) => store.threads[id])
    .filter((t): t is WorkspaceThreadState => Boolean(t))
    .map((t) =>
      getThreadActivitySummary(t, store.activeThreadId, active.basePresetId),
    );

  const backgroundRunning = all.filter((s) => !s.isActive && s.isGenerating);
  const backgroundUnread = all.filter(
    (s) => !s.isActive && !s.isGenerating && s.hasUnreadCompletion,
  );
  const family = all.filter((s) => s.basePresetId === active.basePresetId);
  const siblingDirections = family.length > 1 ? family : [];

  return {
    backgroundRunning,
    backgroundUnread,
    siblingDirections,
    hasAnySurface:
      backgroundRunning.length > 0 ||
      backgroundUnread.length > 0 ||
      siblingDirections.length > 0,
  };
}
