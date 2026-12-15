import type { CameraState } from "../components/canvas/InfiniteCanvas";
import { computeGarmentDetailSignature } from "./detailBatchPlan";
import type { MessageKey } from "./i18n";
import {
  createInitialDetailBatchState,
  createInitialEvaluationState,
  createInitialHandoffPackState,
  createInitialVisualApprovalState,
  detailBatchTransition,
  evaluationTransition,
  getDetailBatchProgress,
  handoffPackTransition,
  isApprovalBusy,
  isDetailBatchBusy,
  visualApprovalTransition,
  type DetailBatchMachineEvent,
  type DetailBatchMachineState,
  type EvaluationMachineEvent,
  type EvaluationMachineState,
  type HandoffPackMachineEvent,
  type HandoffPackMachineState,
  type VisualApprovalMachineEvent,
  type VisualApprovalMachineState,
} from "./machines";
import type {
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
  return {
    threadId: params.threadId,
    basePresetId: params.basePresetId,
    forkLetter: params.forkLetter ?? null,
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
      const exists = Boolean(store.threads[action.threadId]);
      return {
        activeThreadId: action.activate ? action.threadId : store.activeThreadId,
        threads: {
          ...store.threads,
          [action.threadId]: action.freshThread,
        },
        order: exists ? store.order : [...store.order, action.threadId],
      };
    }

    case "FORK_THREAD": {
      const source = store.threads[action.sourceThreadId];
      if (!source) return store;
      const forkedGarment = cloneGarmentPackage(source.garment, action.forkThreadId);
      const forkedNodes = source.nodes
        .filter((n) => n.kind !== "ready_seal")
        .map((n) => ({ ...n }));
      const forkedThread: WorkspaceThreadState = {
        threadId: action.forkThreadId,
        basePresetId: source.basePresetId,
        forkLetter: action.forkLetter,
        garment: forkedGarment,
        nodes: forkedNodes,
        focusedNodeId: source.focusedNodeId === "ready_seal" ? "source_board" : source.focusedNodeId,
        camera: { ...source.camera },
        statusNotice: action.forkNotice,
        activePreset: source.activePreset,
        optionHints: { ...source.optionHints },
        isEvaluatingHints: false,
        initialPresetSignature: computeGarmentDetailSignature(forkedGarment),
        hasEvaluatedOnce: source.hasEvaluatedOnce,
        hasUnreadCompletion: false,
        evalMachine: {
          ...source.evalMachine,
          phase: source.evalMachine.phase === "evaluating" ? "evaluated" : source.evalMachine.phase,
          activeSeq: null,
          gates: { ...source.evalMachine.gates },
        },
        // Detached image-generation machines so the forked direction can run concurrently
        approvalMachine: createInitialVisualApprovalState(Boolean(forkedGarment.backImage)),
        detailBatch: createInitialDetailBatchState(),
        handoffMachine: createInitialHandoffPackState(),
      };
      return {
        activeThreadId: forkedThread.threadId,
        threads: {
          ...store.threads,
          [forkedThread.threadId]: forkedThread,
        },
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
        const nextGarment =
          typeof action.updater === "function"
            ? action.updater(thread.garment)
            : action.updater;
        return nextGarment === thread.garment
          ? thread
          : { ...thread, garment: nextGarment };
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
        return {
          ...thread,
          evalMachine: nextEval,
          hasEvaluatedOnce:
            thread.hasEvaluatedOnce || nextEval.phase === "evaluated",
        };
      });

    case "DISPATCH_APPROVAL":
      return patchThread(store, action.threadId, (thread) => {
        const nextApproval = visualApprovalTransition(
          thread.approvalMachine,
          action.action,
        );
        if (nextApproval === thread.approvalMachine) return thread;
        const isBackground = thread.threadId !== store.activeThreadId;
        const justFinished =
          isBackground &&
          action.action.type === "GENERATE_SUCCEED" &&
          nextApproval.phase === "pending_review";
        return {
          ...thread,
          approvalMachine: nextApproval,
          hasUnreadCompletion: thread.hasUnreadCompletion || justFinished,
        };
      });

    case "DISPATCH_DETAIL_BATCH":
      return patchThread(store, action.threadId, (thread) => {
        const prevBatch = thread.detailBatch;
        const nextBatch = detailBatchTransition(prevBatch, action.action);
        if (nextBatch === prevBatch) return thread;
        const isBackground = thread.threadId !== store.activeThreadId;
        const justFinished =
          isBackground &&
          prevBatch.phase === "generating" &&
          nextBatch.phase === "pending_review";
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
