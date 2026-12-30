import assert from "node:assert/strict";
import { test } from "node:test";
import { SAMPLE_PRESETS } from "../../../../src/lib/samples.ts";
import { buildDetailBatchPlan, computeGarmentDetailSignature } from "../../../../src/lib/detailBatchPlan.ts";
import { assertEvaluationInvariants, resolveEvaluationTarget } from "../../../../src/lib/machines/evaluationMachine.ts";
import { createInitialWorkspaceThreadsStore, createWorkspaceThreadState, workspaceThreadsReducer } from "../../../../src/lib/workspaceThreads.ts";
import { WORKSPACE_PRESET_IDS, workspacePresetId } from "../../../../site/preset-ids.js";
import { sanitizeEvent } from "../../../../server/telemetry.mjs";
import { buildZeroContextSpecs } from "../../../../server/handoff.mjs";
import {
  clampVolumeRatio,
  flareExpansionForRatio,
  hasReadyV2Fabric,
  predictLocalVolumeHint,
  volumeTierForRatio,
} from "../../../../shared/garment-spec.mjs";
import { buildGarmentFeel } from "../../../../src/lib/garmentSpec.ts";
import { resolveVolumePredictionHint } from "../../../../src/lib/optionHints.ts";
import { computeVolumeGeometry } from "../../../../src/lib/volumeGeometry.ts";
import { CONFIRMED_GARMENT, PASSING_GATES } from "./fixtures.mjs";

const garment = { ...SAMPLE_PRESETS[0].garment, ...CONFIRMED_GARMENT };
const evaluation = { gates: PASSING_GATES, nextElement: "ready_seal", intentPatch: {} };
const artifact = {
  id: "fixture-plate", presetId: "collar_shoulder_zoom", status: "pending", imageUrl: "/samples/04/front.jpg",
};
const plan = buildDetailBatchPlan(garment).slice(0, 1);

function thread(threadId = "A") {
  return createWorkspaceThreadState({
    threadId, basePresetId: "draped-maxi", garment, nodes: [], camera: { x: 0, y: 0, zoom: 1 },
  });
}

function harness() {
  let state = createInitialWorkspaceThreadsStore(thread());
  const apply = (action) => (state = workspaceThreadsReducer(state, action));
  const current = (id) => state.threads[id ?? state.activeThreadId];
  return { apply, current };
}

const evaluate = (action, threadId) => ({ type: "DISPATCH_EVAL", action, threadId });
const approve = (action, threadId) => ({ type: "DISPATCH_APPROVAL", action, threadId });
const batches = (action, threadId) => ({ type: "DISPATCH_DETAIL_BATCH", action, threadId });
const handoff = (action, threadId) => ({ type: "DISPATCH_HANDOFF", action, threadId });

function startRequests(apply, current) {
  apply(evaluate({ type: "START" }));
  apply(approve({ type: "START_GENERATE", preset: artifact.presetId, note: "" }));
  apply(batches({ type: "START_BATCH", detailSignature: computeGarmentDetailSignature(current().garment), plan, autoTriggered: true }));
  apply(handoff({ type: "START_PACK", action: "zip" }));
  return {
    eval: current().evalMachine.activeSeq,
    image: current().approvalMachine.activeSeq,
    batch: current().detailBatch.activeSeq,
    pack: current().handoffMachine.activeSeq,
  };
}

function completeRequests(apply, sequences) {
  const result = { ...evaluation, gates: { ...PASSING_GATES, views: 0.35 }, nextElement: "view_pair" };
  apply(evaluate({ type: "SUCCEED", seq: sequences.eval, response: result, hadMessage: false }));
  apply(approve({ type: "GENERATE_SUCCEED", seq: sequences.image, artifact }));
  apply(batches({ type: "PLATE_SUCCEED", seq: sequences.batch, slotId: plan[0].id, artifact }));
  apply(handoff({ type: "PACK_SUCCEED", seq: sequences.pack, receipt: { packId: "fixture-pack" } }));
}

test("reset fences late evaluations, image requests, batches and packs", () => {
  const { apply, current } = harness();
  const old = startRequests(apply, current);
  apply({ type: "RESET_THREAD", threadId: "A", freshThread: thread() });
  const next = startRequests(apply, current);
  for (const key of Object.keys(next)) assert.ok(next[key] > old[key], key);
  const pending = current();
  completeRequests(apply, old);
  assert.equal(current(), pending);
  completeRequests(apply, next);
  assert.equal(current().evalMachine.phase, "evaluated");
  assert.equal(current().approvalMachine.phase, "pending_review");
  assert.equal(current().detailBatch.phase, "pending_review");
  assert.equal(current().handoffMachine.phase, "ready");
});

for (const sourceEvaluated of [false, true]) {
  test("fork independently evaluates from " + (sourceEvaluated ? "evaluated" : "pending") + " source", () => {
    const { apply, current } = harness();
    apply(evaluate({ type: "START" }, "A"));
    const sourceSeq = current("A").evalMachine.activeSeq;
    if (sourceEvaluated) {
      apply(evaluate({ type: "SUCCEED", seq: sourceSeq, response: evaluation, hadMessage: false }, "A"));
    }
    apply({ type: "FORK_THREAD", sourceThreadId: "A", forkThreadId: "B", forkLetter: "B", forkNotice: null });
    assertEvaluationInvariants(current("B").evalMachine);
    assert.equal(current("B").evalMachine.phase, "idle");
    apply(evaluate({ type: "START" }, "B"));
    const forkSeq = current("B").evalMachine.activeSeq;
    apply(evaluate({ type: "SUCCEED", seq: forkSeq, response: evaluation, hadMessage: false }, "B"));
    assert.equal(current("B").evalMachine.phase, "evaluated");
    if (!sourceEvaluated) {
      assert.equal(current("A").evalMachine.phase, "evaluating");
      apply(evaluate({ type: "SUCCEED", seq: sourceSeq, response: evaluation, hadMessage: false }, "A"));
      assert.equal(current("A").evalMachine.phase, "evaluated");
    }
    assert.equal(current("A").garment.id, "A");
    assert.equal(current("B").garment.id, "B");
  });
}

test("DXF completions patch their starting thread and drop after a reset or design edit", () => {
  const { apply, current } = harness();
  const firstRevision = current("A").designRevision;
  apply({ type: "SWITCH_OR_INIT", threadId: "B", createIfMissing: () => thread("B") });
  const upload = (expectedRevision, dxfName) => apply({
    type: "UPDATE_GARMENT", threadId: "A", expectedRevision, updater: (previous) => ({ ...previous, dxfName }),
  });
  const before = current("B").garment;
  upload(firstRevision, "design-a.dxf");
  assert.equal(current("B").garment, before);
  assert.equal(current("A").garment.dxfName, "design-a.dxf");
  const saved = current("A");
  upload(firstRevision, "outdated-a.dxf");
  assert.equal(current("A"), saved);
  apply({ type: "RESET_THREAD", threadId: "A", freshThread: thread() });
  const reset = current("A");
  upload(saved.designRevision, "late-after-reset.dxf");
  assert.equal(current("A"), reset);
});

test("design changes invalidate pending and approved visual assets and previously exported packs", () => {
  const { apply, current } = harness();
  const requests = startRequests(apply, current);
  apply(approve({ type: "GENERATE_SUCCEED", seq: requests.image, artifact }));
  apply(approve({ type: "APPROVE", approvedAt: 7 }));
  const oldArtifact = current().approvalMachine.artifact;
  assert.equal(oldArtifact.status, "approved");
  apply({ type: "UPDATE_GARMENT", updater: (previous) => ({ ...previous, humanApproved: true, approvalGallery: [oldArtifact] }) });
  const nextPack = handoff({ type: "START_PACK", action: "gallery" });
  apply(nextPack);
  apply(handoff({ type: "PACK_SUCCEED", seq: current().handoffMachine.activeSeq, receipt: { packId: "design-before" } }));
  assert.equal(current().handoffMachine.phase, "ready");
  apply(evaluate({ type: "START" }));
  const changed = { ...evaluation, intentPatch: { closure: "open_tie", closureConfirmed: true } };
  apply(evaluate({ type: "SUCCEED", seq: current().evalMachine.activeSeq, response: changed, hadMessage: true }));
  assert.equal(current().garment.closure, "open_tie");
  assert.equal(current().garment.humanApproved, false);
  assert.deepEqual(current().garment.approvalGallery, []);
  assert.equal(current().handoffMachine.phase, "empty");
  assert.equal(current().approvalMachine.phase, "idle");
  assert.equal(current().detailBatch.phase, "idle");
  assert.equal(current().evalMachine.evaluation, changed);

  apply(approve({ type: "LOAD_CANDIDATES", group: "part_macro", preset: artifact.presetId, candidates: [oldArtifact] }));
  apply(approve({ type: "APPROVE", approvedAt: 9 }));
  apply(batches({ type: "PLATE_SUCCEED", seq: requests.batch, slotId: plan[0].id, artifact }));
  apply(batches({ type: "FINALIZE_BATCH", finalizedAt: 9 }));
  assert.equal(current().approvalMachine.phase, "idle");
  assert.equal(current().detailBatch.phase, "idle");
  assert.equal(current().handoffMachine.receipt, null);
});

test("batch finalization requires current visual plates and eight passing gates", () => {
  const { apply, current } = harness();
  const sequences = startRequests(apply, current);
  const seven = { ...evaluation, gates: { ...PASSING_GATES, color: 0.2 } };
  assert.equal(resolveEvaluationTarget(seven, false).targetElement, "color_sampling");
  apply(evaluate({ type: "SUCCEED", seq: sequences.eval, response: seven, hadMessage: false }));
  apply(batches({ type: "PLATE_SUCCEED", seq: sequences.batch, slotId: plan[0].id, artifact }));
  const finalize = batches({ type: "FINALIZE_BATCH", finalizedAt: 9 });
  apply(finalize);
  assert.equal(current().detailBatch.phase, "pending_review");
  apply(evaluate({ type: "START" }));
  apply(evaluate({ type: "SUCCEED", seq: current().evalMachine.activeSeq, response: evaluation, hadMessage: false }));
  apply(finalize);
  assert.equal(current().detailBatch.phase, "finalized");
});

test("telemetry shares the sample identifiers and retains fork and hem-preset attribution", () => {
  assert.deepEqual([...WORKSPACE_PRESET_IDS].sort(), SAMPLE_PRESETS.map(({ id }) => id).sort());
  const projectId = "clo-myz0571__dir-b-1735000000000";
  const event = sanitizeEvent({
    sessionId: "00000000-0000-4000-8000-000000000001",
    visitorId: "00000000-0000-4000-8000-000000000002",
    eventName: "approval_image_requested", projectId,
    properties: { approvalPreset: "untucked_hem_angle" },
  }, { now: 1_735_000_000_000 });
  assert.equal(workspacePresetId(projectId), "clo-myz0571");
  assert.equal(event.project_id, projectId);
  assert.equal(event.preset_id, "clo-myz0571");
  assert.equal(event.properties.approvalPreset, "untucked_hem_angle");
});

test("sample-maker craft fields validate in v2 spec and flow cleanly into bilingual handoff specs", () => {
  const baseGarment = SAMPLE_PRESETS.find((preset) => preset.id === "clo-myz0571")?.garment;
  assert.ok(baseGarment?.garmentSpec);
  const upgradedSpec = {
    ...baseGarment.garmentSpec,
    feel: buildGarmentFeel(
      "soft_a",
      "soft_gather",
      { collarFuse: true, placketFuse: false, cuffFuse: false },
      { qualityTier: "premium", topstitch: "double", interliningFirmness: "crisp", specialCraftAlert: true },
    ),
  };
  assert.equal(hasReadyV2Fabric(upgradedSpec), true);

  const invalidSpec = {
    ...upgradedSpec,
    feel: { ...upgradedSpec.feel, qualityTier: "unknown_tier" },
  };
  assert.equal(hasReadyV2Fabric(invalidSpec), false);

  const zhSpecs = buildZeroContextSpecs({ ...baseGarment, garmentSpec: upgradedSpec }, "zh-CN");
  const enSpecs = buildZeroContextSpecs({ ...baseGarment, garmentSpec: upgradedSpec }, "en");
  const zhJoined = zhSpecs.map(([k, v]) => `${k}:${v}`).join(" | ");
  const enJoined = enSpecs.map(([k, v]) => `${k}:${v}`).join(" | ");
  assert.match(zhJoined, /高档精工/);
  assert.match(zhJoined, /双道装饰明线/);
  assert.match(zhJoined, /骨感硬衬/);
  assert.match(zhJoined, /需核价 1 分钟初筛/);
  const enFeelEntry = enSpecs.find(([, v]) => /Premium tier/.test(v));
  assert.ok(enFeelEntry);
  assert.match(enFeelEntry[1], /Double topstitch/);
  assert.match(enFeelEntry[1], /Crisp interlining/);
  assert.match(enFeelEntry[1], /Pre-cost screen required/);
  assert.equal(/[\u4e00-\u9fff]/.test(`${enFeelEntry[0]}:${enFeelEntry[1]}`), false);
});

test("continuous fullness slider values validate in v2 spec, predict first without auto-commit, and drive smooth parametric SVG geometry", () => {
  const baseGarment = SAMPLE_PRESETS.find((preset) => preset.id === "clo-myz0571")?.garment;
  assert.ok(baseGarment?.garmentSpec);

  // Continuous exact value 1.70x with smooth flare expansion
  assert.equal(clampVolumeRatio(1.71), 1.7);
  assert.equal(flareExpansionForRatio(1.0), 0);
  assert.equal(flareExpansionForRatio(1.3), 10);
  assert.equal(flareExpansionForRatio(1.7), 16.4);
  assert.equal(flareExpansionForRatio(1.8), 18);
  assert.equal(flareExpansionForRatio(2.2), 32);
  assert.equal(flareExpansionForRatio(2.6), 44);

  const continuousFeel = buildGarmentFeel(
    volumeTierForRatio(1.7),
    "loose",
    { collarFuse: false, placketFuse: false, cuffFuse: false },
    { fullnessRatio: 1.7, flareExpansionCm: flareExpansionForRatio(1.7), customFullnessVerified: true },
  );
  assert.equal(continuousFeel.fullnessRatio, 1.7);
  assert.equal(continuousFeel.flareExpansionCm, 16.4);
  assert.equal(continuousFeel.volumeTier, "balloon");
  assert.equal(continuousFeel.customFullnessVerified, true);

  const continuousSpec = { ...baseGarment.garmentSpec, feel: continuousFeel };
  assert.equal(hasReadyV2Fabric(continuousSpec), true);

  // Fail-closed when unverified arbitrary ratio or out-of-bounds ratio is injected
  assert.equal(
    hasReadyV2Fabric({ ...continuousSpec, feel: { ...continuousFeel, customFullnessVerified: false } }),
    false,
  );
  assert.equal(
    hasReadyV2Fabric({ ...continuousSpec, feel: { ...continuousFeel, fullnessRatio: 5.5 } }),
    false,
  );

  // Handoff specs format continuous ratio cleanly without CJK leakage in en
  const enSpecs = buildZeroContextSpecs({ ...baseGarment, garmentSpec: continuousSpec }, "en");
  const feelEntry = enSpecs.find(([, v]) => /1\.70×/.test(v));
  assert.ok(feelEntry, "EN handoff should include continuous 1.70x fullness ratio");
  assert.equal(/[\u4e00-\u9fff]/.test(`${feelEntry[0]}:${feelEntry[1]}`), false);

  // Prediction-first (D1/D2): bare % only, abstains below 45%, suppresses 0%/100% extremes
  const remoteHint = {
    status: "primary",
    top: [{ value: "balloon", probability: 0.86 }],
    distribution: [
      { value: "balloon", probability: 0.86 },
      { value: "soft_a", probability: 0.14 },
    ],
    maxProbability: 0.86,
  };
  const resolvedRemote = resolveVolumePredictionHint(remoteHint, baseGarment, true);
  assert.equal(resolvedRemote.status, "primary");
  assert.equal(resolvedRemote.probText, "86%");
  assert.equal(resolvedRemote.predictedRatio, 1.75);
  assert.equal(/luna|mcp|api|gpt/i.test(resolvedRemote.probText), false);

  const abstained = resolveVolumePredictionHint(
    { status: "abstain", top: [], distribution: [], maxProbability: 0.38, reasonCode: "low_confidence" },
    baseGarment,
    true,
  );
  assert.equal(abstained.status, "abstain");
  assert.equal(abstained.predictedRatio, null);
  assert.equal(abstained.probText, "");

  const extremeSuppressed = resolveVolumePredictionHint(
    { status: "primary", top: [{ value: "fitted", probability: 1.0 }], distribution: [{ value: "fitted", probability: 1.0 }], maxProbability: 1.0 },
    baseGarment,
    true,
  );
  assert.equal(extremeSuppressed.status, "hidden");
  assert.equal(extremeSuppressed.predictedRatio, null);

  // Local-first prediction abstains cleanly when no visual image is present
  const noImageLocal = predictLocalVolumeHint({ frontImage: "", backImage: null, silhouette: null });
  assert.equal(noImageLocal.status, "abstain");

  // Parametric SVG geometry scales smoothly across 1.00x -> 1.70x -> 2.60x -> 3.00x
  const g100 = computeVolumeGeometry(1.0);
  const g170 = computeVolumeGeometry(1.7);
  const g260 = computeVolumeGeometry(2.6);
  const g300 = computeVolumeGeometry(3.0);
  assert.ok(g100.hemHalfW < g170.hemHalfW && g170.hemHalfW < g260.hemHalfW && g260.hemHalfW < g300.hemHalfW);
  assert.ok(g100.dartOpacity > 0.9 && g170.dartOpacity === 0);
  assert.ok(g100.gatherOpacity === 0 && g170.gatherOpacity > 0.9);
  assert.equal(g100.folds.length, 0);
  assert.ok(g170.folds.length >= 2 && g260.folds.length > g170.folds.length);
  for (const g of [g100, g170, g260, g300]) {
    assert.equal(g.bodyOutlinePath.includes("NaN"), false);
    assert.equal(g.waistbandPath.includes("NaN"), false);
  }
});
