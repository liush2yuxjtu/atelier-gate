import {
  STEPS,
  choices,
  currentViews,
  isSatellite,
  type Card,
  type Road,
  type Step,
} from "../components/road/roadState.ts";
import type { CanvasDagKey } from "./i18n/slices/canvasDag.ts";

export type PredictedNodeChoice = {
  kind: Step;
  /** Calibrated D1 probability in [0.45, 0.92] */
  probability: number;
  /** Bare short percentage string, e.g. "86%" (never prefixed with a model name) */
  percentText: string;
  reasonKey: CanvasDagKey;
};

const REASON_KEY_BY_STEP: Record<Step, CanvasDagKey> = {
  photo: "canvasDag.predict.reason.photo",
  views: "canvasDag.predict.reason.views",
  fabric: "canvasDag.predict.reason.fabric",
  volume: "canvasDag.predict.reason.volume",
  details: "canvasDag.predict.reason.details",
  tryon: "canvasDag.predict.reason.tryon",
  send: "canvasDag.predict.reason.send",
};

const EVALUATE_ELEMENT_TO_STEP: Record<string, Step> = {
  photo: "photo",
  views: "views",
  view_pair: "views",
  color_sampling: "views",
  image_approval: "views",
  fabric: "fabric",
  fabric_drape: "fabric",
  surface_splicing: "fabric",
  volume: "volume",
  silhouette_stage: "volume",
  hem_occlusion: "volume",
  sleeve_armhole: "volume",
  ruching_pleats: "volume",
  details: "details",
  landmark_pins: "details",
  strap_shoulder: "details",
  corset_shaping: "details",
  closure_studio: "details",
  dxf_frame: "details",
  tryon: "tryon",
  send: "send",
  ready_seal: "send",
};

function clampProb(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Bridge `/api/evaluate` `nextElementProbs` into per-Step probabilities in [0, 1].
 */
export function mapEvaluateToStepProbs(
  nextElementProbs?: Record<string, number>,
): Partial<Record<Step, number>> {
  if (!nextElementProbs || typeof nextElementProbs !== "object") return {};
  const mapped: Partial<Record<Step, number>> = {};
  for (const [rawKey, rawVal] of Object.entries(nextElementProbs)) {
    const step = EVALUATE_ELEMENT_TO_STEP[rawKey];
    if (!step) continue;
    const numeric = typeof rawVal === "number" ? rawVal : Number(rawVal);
    if (!Number.isFinite(numeric) || numeric <= 0) continue;
    const clamped = clampProb(numeric, 0, 1);
    const prev = mapped[step] ?? 0;
    if (clamped > prev) mapped[step] = clamped;
  }
  return mapped;
}

/**
 * Deterministic 0ms local-first predictor for the next canvas nodes,
 * smoothly blended with optional remote probabilities.
 * Returns Top-3 ranked picks calibrated to DECISION-UX D1 [0.45, 0.92]
 * alongside all 7 selectable canvas steps.
 */
export function predictNextNodes(
  road: Road,
  fromCard: Card,
  done: Record<Step, boolean>,
  remoteProbs?: Partial<Record<Step, number>>,
): { top3: PredictedNodeChoice[]; allSteps: readonly Step[] } {
  const main = choices(road);
  const viewSet = currentViews(main);
  const fromStep: Step = isSatellite(fromCard.data)
    ? "details"
    : fromCard.data.kind;
  const fromIndex = STEPS.indexOf(fromStep);

  const missingFront = !main.photo.image || !done.photo;
  const missingBack = !viewSet.back || !done.views;
  const fabricUnconfirmed =
    !(
      main.fabric.swatch ||
      main.fabric.drape ||
      main.fabric.reference ||
      main.fabric.sloperPresetId
    ) || !done.fabric;
  const volumeUntuned =
    (main.volume.dials.length === 0 &&
      Object.keys(main.volume.ratios).length === 0) ||
    !done.volume;
  const detailsIncomplete =
    (main.details.crafts.length === 0 &&
      !main.details.sized &&
      !main.details.closure) ||
    !done.details;

  const allUpstreamReady =
    !missingFront &&
    !missingBack &&
    !fabricUnconfirmed &&
    !volumeUntuned &&
    !detailsIncomplete;

  const hasReadyTryOnJob = road.cards.some(
    (c) => c.data.kind === "tryon" && c.data.job?.stage === "ready",
  );
  const tryOnReady = Boolean(done.tryon || hasReadyTryOnJob || road.reviewed);

  const scores = new Map<Step, number>();
  for (const step of STEPS) {
    scores.set(step, 16);
  }
  const addScore = (step: Step, delta: number) => {
    scores.set(step, (scores.get(step) ?? 0) + delta);
  };

  // 1. Garment completeness signals
  if (missingFront) addScore("photo", 54);
  if (missingBack) addScore("views", 48);
  if (fabricUnconfirmed) addScore("fabric", 44);
  if (volumeUntuned) addScore("volume", 39);
  if (detailsIncomplete) addScore("details", 36);

  // Earliest undone step gets a gentle sequencing nudge so the pipeline stays clear
  const firstUndone = STEPS.find((step) => !done[step]);
  if (firstUndone) {
    addScore(firstUndone, 14);
  }

  // 2. Downstream readiness signals
  if (allUpstreamReady) {
    addScore("tryon", tryOnReady ? 18 : 66);
  } else {
    // Still allow early try-on once front & fabric are present
    if (!missingFront && !fabricUnconfirmed) addScore("tryon", 18);
  }

  if (tryOnReady) {
    addScore("send", done.send ? 20 : 72);
  } else if (allUpstreamReady) {
    addScore("send", 26);
  }

  // 3. Context-sensitive progression from `fromCard`
  const immediateNext = STEPS[fromIndex + 1];
  const secondNext = STEPS[fromIndex + 2];
  if (immediateNext) {
    addScore(immediateNext, done[immediateNext] ? 16 : 32);
  }
  if (secondNext) {
    addScore(secondNext, done[secondNext] ? 8 : 14);
  }

  // From tryon or send, branching back to refine fabric / volume / details is common
  if (fromStep === "tryon") {
    addScore("send", tryOnReady ? 22 : 12);
    addScore("volume", 16);
    addScore("fabric", 14);
    addScore("details", 12);
  } else if (fromStep === "send") {
    addScore("tryon", 20);
    addScore("views", 14);
    addScore("fabric", 12);
  } else if (fromStep === "fabric") {
    addScore("volume", 14);
    addScore("tryon", 10);
  } else if (fromStep === "details") {
    addScore("tryon", 18);
    addScore("volume", 10);
  }

  // Slightly deprioritize self-step in Top-3 because Duplicate Current is always one click away
  addScore(fromStep, -22);

  // 4. Blend optional remote probabilities cleanly
  if (remoteProbs) {
    for (const step of STEPS) {
      const rp = remoteProbs[step];
      if (typeof rp === "number" && Number.isFinite(rp) && rp > 0) {
        const clamped = clampProb(rp, 0, 1);
        const local = scores.get(step) ?? 16;
        // Remote probability contributes meaningfully while respecting deterministic readiness
        scores.set(step, local * 0.65 + clamped * 100 * 0.35 + (clamped >= 0.6 ? 12 : 0));
      }
    }
  }

  // Sort deterministically by score descending, then STEPS order
  const ordered = [...STEPS].sort((a, b) => {
    const diff = (scores.get(b) ?? 0) - (scores.get(a) ?? 0);
    if (Math.abs(diff) > 1e-6) return diff;
    return STEPS.indexOf(a) - STEPS.indexOf(b);
  });

  const topSteps = ordered.slice(0, 3);
  const maxScore = Math.max(1, scores.get(topSteps[0]) ?? 1);

  const calibrated: number[] = [];
  const top3: PredictedNodeChoice[] = topSteps.map((kind, idx) => {
    const raw = Math.max(1, scores.get(kind) ?? 1);
    const ratio = raw / maxScore;
    const remoteBoost =
      remoteProbs && typeof remoteProbs[kind] === "number" && Number.isFinite(remoteProbs[kind]!)
        ? clampProb(remoteProbs[kind]!, 0, 1) * 0.06
        : 0;

    // Calibrate into D1 visible band [0.45, 0.92] with clear rank separation
    let prob = 0.45 + ratio * 0.41 + remoteBoost - idx * 0.05;
    if (idx === 0) {
      prob = clampProb(Math.max(0.72, prob), 0.45, 0.92);
    } else {
      const prev = calibrated[idx - 1];
      prob = clampProb(Math.min(prev - 0.04, prob), 0.45, 0.92);
    }
    const rounded = Number(prob.toFixed(2));
    calibrated.push(rounded);

    return {
      kind,
      probability: rounded,
      percentText: `${Math.round(rounded * 100)}%`,
      reasonKey: REASON_KEY_BY_STEP[kind],
    };
  });

  return {
    top3,
    allSteps: STEPS,
  };
}
