#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  assertCanvasPointerInvariants,
  canvasPointerTransition,
  createInitialCanvasPointerState,
} from "../src/lib/machines/canvasPointerMachine.ts";
import {
  assertEvaluationInvariants,
  createInitialEvaluationState,
  evaluationTransition,
} from "../src/lib/machines/evaluationMachine.ts";
import {
  assertHandoffPackInvariants,
  createInitialHandoffPackState,
  handoffPackTransition,
} from "../src/lib/machines/handoffPackMachine.ts";
import {
  assertPinboardInvariants,
  createInitialPinboardState,
  pinboardTransition,
} from "../src/lib/machines/pinboardMachine.ts";
import {
  assertVisualApprovalInvariants,
  computeVisualApprovalHint,
  createInitialVisualApprovalState,
  visualApprovalTransition,
} from "../src/lib/machines/visualApprovalMachine.ts";
import {
  assertWorkspaceChromeInvariants,
  createInitialWorkspaceChromeState,
  workspaceChromeTransition,
} from "../src/lib/machines/workspaceChromeMachine.ts";
import {
  assertGateRoutingInvariants,
  assertOAuthInvariants,
  createInitialGateRoutingState,
  createInitialOAuthState,
  evaluateGateRoutingTransition,
  oauthTransition,
} from "../server/machines/index.mjs";

function makeEvalResponse(overrides = {}) {
  return {
    provider: "luna-decisions",
    model: "openai/gpt-6-luna-decisions",
    label: "Luna Decisions",
    latencyMs: 120,
    usage: null,
    gates: {
      views: 0.9,
      color: 0.9,
      fabric: 0.9,
      trim: 0.9,
      sleeve: 0.9,
      silhouette: 0.9,
      closure: 0.9,
      pattern: 0.9,
    },
    overallReady: 0.95,
    clarityScore: 4,
    nextElement: "ready_seal",
    nextElementConfidence: 0.95,
    nextElementProbs: {},
    routedPreset: null,
    routedConfidence: 0,
    uncertainSplit: false,
    topCandidates: [],
    intentPatch: {},
    intentMeta: null,
    timestamp: Date.now(),
    ...overrides,
  };
}

function makeArtifact(id = "art-1", presetId = "missing_back") {
  return {
    id,
    group: "missing_view",
    presetId,
    storyCode: "US-01",
    focusLabel: "补齐同款背面图",
    imageUrl: `/api/generated/${id}.png`,
    model: "gpt-6-luna",
    authSource: "pi-openai-codex-oauth",
    size: "1024x1536",
    sha256: "deadbeef",
    latencyMs: 1000,
    revisedPrompt: "",
    promptSummary: "",
    status: "pending",
    revisionNote: "",
    createdAt: Date.now(),
  };
}

function makeReceipt(id = "pack-1") {
  return {
    packId: id,
    garmentTitle: "Test Garment",
    handoffFormat: "design_spec_image_set",
    imageCount: 4,
    zoomInCount: 1,
    differentAngleCount: 1,
    zipUrl: `/api/handoff/${id}/download.zip`,
    galleryUrl: `/api/handoff/${id}/gallery`,
    zipBytes: 1024,
    files: [],
    createdAt: Date.now(),
  };
}

function testEvaluationMachine() {
  let s = createInitialEvaluationState();
  assertEvaluationInvariants(s);

  s = evaluationTransition(s, { type: "START" });
  const seq1 = s.requestSeq;
  s = evaluationTransition(s, { type: "RESET" });
  assert.equal(s.phase, "idle");
  assert.ok(s.requestSeq > seq1);

  s = evaluationTransition(s, {
    type: "SUCCEED",
    seq: seq1,
    response: makeEvalResponse(),
    hadMessage: false,
  });
  assert.equal(s.phase, "idle");
  assert.equal(s.evaluation, null);
  assertEvaluationInvariants(s);

  s = evaluationTransition(s, { type: "START" });
  const seq2 = s.requestSeq;
  s = evaluationTransition(s, {
    type: "SUCCEED",
    seq: seq2,
    response: makeEvalResponse(),
    hadMessage: false,
  });
  assert.equal(s.phase, "evaluated");
  assert.equal(s.passedCount, 8);
  assert.equal(s.routingOutcome, "ready_seal");
  assertEvaluationInvariants(s);
}

function testVisualApprovalMachine() {
  let s = createInitialVisualApprovalState(false);
  assertVisualApprovalInvariants(s);

  assert.equal(
    computeVisualApprovalHint({ frontImage: "", backImage: null, dxfPreview: null }, 0, s),
    null,
  );
  assert.equal(
    computeVisualApprovalHint({ frontImage: "/f.jpg", backImage: null, dxfPreview: null }, 0, s)
      ?.kind,
    "missing_input",
  );
  assert.equal(
    computeVisualApprovalHint({ frontImage: "/f.jpg", backImage: "/b.jpg", dxfPreview: null }, 8, s)
      ?.kind,
    "ready_finalize",
  );

  s = visualApprovalTransition(s, {
    type: "START_GENERATE",
    preset: "missing_back",
    note: "",
  });
  const seq1 = s.genSeq;
  s = visualApprovalTransition(s, { type: "RESET", hasBackImage: true });
  s = visualApprovalTransition(s, {
    type: "GENERATE_SUCCEED",
    seq: seq1,
    artifact: makeArtifact("stale"),
  });
  assert.equal(s.phase, "idle");
  assert.equal(s.artifact, null);

  // Dedupe gallery by presetId on re-approval
  s = visualApprovalTransition(s, {
    type: "START_GENERATE",
    preset: "missing_back",
    note: "",
  });
  s = visualApprovalTransition(s, {
    type: "GENERATE_SUCCEED",
    seq: s.genSeq,
    artifact: makeArtifact("v1", "missing_back"),
  });
  s = visualApprovalTransition(s, { type: "APPROVE", approvedAt: 100 });
  assert.equal(s.gallery.length, 1);

  s = visualApprovalTransition(s, {
    type: "REJECT_AND_REGENERATE",
    preset: "missing_back",
    note: "v2",
  });
  s = visualApprovalTransition(s, {
    type: "GENERATE_SUCCEED",
    seq: s.genSeq,
    artifact: makeArtifact("v2", "missing_back"),
  });
  s = visualApprovalTransition(s, { type: "APPROVE", approvedAt: 200 });
  assert.equal(s.gallery.length, 1);
  assert.equal(s.gallery[0].id, "v2");
  assertVisualApprovalInvariants(s);

  // Dual-candidate generation & visual selection (Option A vs Option B)
  const candA = {
    ...makeArtifact("zoom-a", "collar_shoulder_zoom"),
    group: "part_macro",
    specRole: "zoom_in",
    variantLabel: "A",
  };
  const candB = {
    ...makeArtifact("zoom-b", "collar_shoulder_zoom"),
    group: "part_macro",
    specRole: "zoom_in",
    variantLabel: "B",
  };
  s = visualApprovalTransition(s, {
    type: "START_GENERATE",
    preset: "collar_shoulder_zoom",
    note: "",
  });
  s = visualApprovalTransition(s, {
    type: "GENERATE_SUCCEED",
    seq: s.genSeq,
    artifact: candA,
    candidates: [candA, candB],
  });
  assert.equal(s.phase, "pending_review");
  assert.equal(s.candidates.length, 2);
  assert.equal(s.selectedCandidateId, "zoom-a");
  assertVisualApprovalInvariants(s);

  s = visualApprovalTransition(s, {
    type: "SELECT_CANDIDATE",
    candidateId: "zoom-b",
  });
  assert.equal(s.selectedCandidateId, "zoom-b");
  assert.equal(s.artifact?.id, "zoom-b");
  assertVisualApprovalInvariants(s);

  s = visualApprovalTransition(s, { type: "APPROVE", approvedAt: 300 });
  assert.equal(s.phase, "approved");
  assert.equal(s.gallery.length, 2);
  assert.equal(s.gallery[1].id, "zoom-b");
  assertVisualApprovalInvariants(s);

  // Switching to Option A after approving Option B transitions back to pending_review until locked
  s = visualApprovalTransition(s, {
    type: "SELECT_CANDIDATE",
    candidateId: "zoom-a",
  });
  assert.equal(s.phase, "pending_review");
  assert.equal(s.humanApproved, false);
  assert.equal(s.selectedCandidateId, "zoom-a");
  assertVisualApprovalInvariants(s);

  // Loading pre-generated candidates with lockedId restores approved selection
  s = visualApprovalTransition(s, {
    type: "LOAD_CANDIDATES",
    group: "part_macro",
    preset: "collar_shoulder_zoom",
    candidates: [candA, candB],
    lockedId: "zoom-b",
  });
  assert.equal(s.phase, "approved");
  assert.equal(s.selectedCandidateId, "zoom-b");
  assertVisualApprovalInvariants(s);
}

function testHandoffPackMachine() {
  let s = createInitialHandoffPackState();
  s = handoffPackTransition(s, { type: "START_PACK", action: "zip" });
  const seq1 = s.packSeq;
  s = handoffPackTransition(s, { type: "INVALIDATE" });
  s = handoffPackTransition(s, {
    type: "PACK_SUCCEED",
    seq: seq1,
    receipt: makeReceipt("stale"),
  });
  assert.equal(s.phase, "empty");
  assert.equal(s.receipt, null);
  assertHandoffPackInvariants(s);
}

function testCanvasPointerMachine() {
  let s = createInitialCanvasPointerState();
  s = canvasPointerTransition(s, {
    type: "START_PAN",
    pointerId: 1,
    pointerX: 0,
    pointerY: 0,
    camX: 0,
    camY: 0,
  });
  s = canvasPointerTransition(s, {
    type: "START_NODE_DRAG",
    pointerId: 2,
    nodeId: "view_pair",
    pointerX: 0,
    pointerY: 0,
    startX: 0,
    startY: 0,
  });
  assert.equal(s.phase, "panning");
  s = canvasPointerTransition(s, { type: "POINTER_END" });
  assert.equal(s.phase, "idle");
  assertCanvasPointerInvariants(s);
}

function testWorkspaceChromeMachine() {
  let s = createInitialWorkspaceChromeState();
  s = workspaceChromeTransition(s, { type: "TOGGLE_CATALOG" });
  assert.equal(s.activeOverlay, "catalog");
  s = workspaceChromeTransition(s, { type: "OPEN_REVIEW_PANEL" });
  assert.equal(s.activeOverlay, "review_panel");
  s = workspaceChromeTransition(s, { type: "FILE_DRAG_ENTER" });
  s = workspaceChromeTransition(s, { type: "FILE_DRAG_ENTER" });
  s = workspaceChromeTransition(s, { type: "FILE_DRAG_LEAVE" });
  assert.equal(s.fileDropPhase, "dragging");
  s = workspaceChromeTransition(s, { type: "FILE_DRAG_LEAVE" });
  assert.equal(s.fileDropPhase, "idle");
  assertWorkspaceChromeInvariants(s);
}

function testPinboardMachine() {
  let s = createInitialPinboardState();
  s = pinboardTransition(s, {
    type: "TOGGLE_PIN_ROLE",
    role: "splice",
    hasActiveImage: true,
  });
  assert.equal(s.pinMode.phase, "placing");
  s = pinboardTransition(s, { type: "SET_STAGE_VIEW", view: "flat" });
  assert.equal(s.pinMode.phase, "inspect");
  assertPinboardInvariants(s, true, false);
}

function testOAuthMachine() {
  let s = createInitialOAuthState();
  s = oauthTransition(s, {
    type: "LOAD_EXPIRING",
    credential: { access: "old", refresh: "ref", expires: Date.now() },
  });
  s = oauthTransition(s, { type: "START_REFRESH" });
  assert.equal(s.phase, "refreshing");
  s = oauthTransition(s, { type: "REFRESH_FAIL", error: "network" });
  assert.equal(s.phase, "fallback_existing");
  assertOAuthInvariants(s);
}

function testGateRoutingMachine() {
  const s = evaluateGateRoutingTransition(createInitialGateRoutingState(), {
    hasInput: true,
    gates: {
      views: 0.9,
      color: 0.9,
      fabric: 0.9,
      trim: 0.9,
      sleeve: 0.9,
      silhouette: 0.9,
      closure: 0.9,
      pattern: 0.9,
    },
    hasMessage: false,
    routedPreset: null,
    routedConfidence: 0,
    nextElement: "ready_seal",
  });
  assert.equal(s.phase, "all_gates_ready");
  assert.equal(s.nextElement, "ready_seal");
  assertGateRoutingInvariants(s);
}

const suites = [
  ["EvaluationMachine", testEvaluationMachine],
  ["VisualApprovalMachine", testVisualApprovalMachine],
  ["HandoffPackMachine", testHandoffPackMachine],
  ["CanvasPointerMachine", testCanvasPointerMachine],
  ["WorkspaceChromeMachine", testWorkspaceChromeMachine],
  ["PinboardMachine", testPinboardMachine],
  ["OAuthCredentialMachine", testOAuthMachine],
  ["GarmentGateRoutingMachine", testGateRoutingMachine],
];

for (const [name, fn] of suites) {
  fn();
  console.log(`[PASS] ${name} runtime conformance & invariants`);
}
console.log(`\nAll ${suites.length}/${suites.length} state machine runtime suites passed.`);
