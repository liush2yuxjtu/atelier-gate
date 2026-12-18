#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  assertCanvasPointerInvariants,
  canvasPointerTransition,
  createInitialCanvasPointerState,
} from "../src/lib/machines/canvasPointerMachine.ts";
import {
  assertDetailBatchInvariants,
  createInitialDetailBatchState,
  detailBatchTransition,
  getDetailBatchProgress,
} from "../src/lib/machines/detailBatchMachine.ts";
import {
  buildDetailBatchPlan,
  computeGarmentDetailSignature,
  countDistinctDetailPlates,
  hasFinalizedDetailSet,
} from "../src/lib/detailBatchPlan.ts";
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
  classifyOptionProbabilities,
  resolveOptionHintVisual,
} from "../src/lib/optionHints.ts";
import {
  APPROVAL_PRESETS,
  buildApprovalPrompt,
  buildOptionHintQuestionBatches,
  parseOptionHintsFromAnswers,
} from "../server/core.mjs";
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

function testDetailBatchMachine() {
  const customBlouse = {
    id: "custom-yellow-lace",
    title: "Yellow Lace Blouse",
    subtitle: "",
    frontImage: "blob:front-1",
    backImage: "data:image/jpeg;base64,BACKIMG",
    technicalSvg: null,
    viewsConfirmed: true,
    backNote: "",
    silhouette: "bodycon",
    garmentLength: "hip",
    easeLevel: 25,
    silhouetteConfirmed: true,
    fabric: "lace_mesh",
    lining: "half_lined",
    drapeLevel: 55,
    stretchLevel: 30,
    fabricConfirmed: true,
    closure: "invisible_zip",
    closureConfirmed: true,
    neckline: "v_neck",
    edgeFinish: "lace_trim",
    pins: [],
    trimConfirmed: true,
    sizeBase: "M",
    dxfName: null,
    dxfEntityCount: 0,
    dxfPreview: null,
    patternConfirmed: true,
    sleeveStyle: "wrist_long",
    armholeEase: 40,
    sleeveConfirmed: true,
    strapStyle: "spaghetti",
    corsetBoning: "none",
    ruchingStyle: "smooth",
    ruchingDensity: 15,
    baseColorHex: "#d4a024",
    baseColorName: "Mustard Yellow",
    colorConfirmed: true,
    hemOcclusion: "visible_level",
    surfaceSplicing: "sheer_sleeves_opaque_body",
    scopeTarget: "top_only",
    humanApproved: false,
    approvalArtifact: null,
    approvalGallery: [
      {
        ...makeArtifact("back-fill", "missing_back"),
        imageUrl: "data:image/jpeg;base64,BACKIMG",
        status: "approved",
      },
    ],
  };

  // Approving missing_back alone must NEVER count as finalized detail plates
  assert.equal(countDistinctDetailPlates(customBlouse), 0);
  assert.equal(hasFinalizedDetailSet({ ...customBlouse, humanApproved: true }), false);

  const plan = buildDetailBatchPlan(customBlouse);
  assert.equal(plan.length, 5);
  assert.ok(plan.some((slot) => slot.presetId === "final_signoff"));
  assert.ok(plan.some((slot) => slot.presetId === "lace_sheer_macro"));
  assert.ok(plan.every((slot) => slot.presetId !== "missing_back"));
  assert.ok(plan.some((slot) => slot.specRole === "zoom_in"));
  assert.ok(plan.some((slot) => slot.specRole === "different_angle"));

  const closureCases = [
    [{ closure: "button_placket", closureLocation: "center_front", neckline: "stand_collar" }, "front_closure_macro"],
    [{ closure: "invisible_zip", closureLocation: "front" }, "front_closure_macro"],
    [{ closure: "front_half_zip", closureLocation: "none" }, "front_closure_macro"],
    [{ closure: "side_zip" }, "side_closure_macro"],
    [{ closure: "invisible_zip", closureLocation: "left_side" }, "side_closure_macro"],
    [{ closure: "invisible_zip", closureLocation: "center_back", neckline: "stand_collar" }, "back_closure_macro"],
    [{ closure: "lace_up" }, "back_closure_macro"],
    [{ closure: "pull_on", closureLocation: "center_back" }, "back_neck_hairup_zoom"],
  ];
  for (const [patch, expected] of closureCases) {
    const closurePlate = buildDetailBatchPlan({ ...customBlouse, ...patch }).at(-1);
    assert.equal(closurePlate.presetId, expected);
    assert.equal(closurePlate.group, "part_macro");
    assert.equal(closurePlate.specRole, "zoom_in");
  }

  const detailedBlouse = { ...customBlouse, hemFinish: "twin_needle", cuffFinish: "button_cuff" };
  for (const [presetId, preset] of Object.entries(APPROVAL_PRESETS)) {
    if (preset.specRole !== "zoom_in") continue;
    const result = buildApprovalPrompt(detailedBlouse, presetId, "Preserve the visible edge");
    assert.match(result.prompt, /100mm macro lens/);
    assert.match(result.prompt, /Strictly exclude the model's face, eyes, head, forearms, hands, waist outline, hips, and lower body/);
    assert.match(result.prompt, /Preserve the visible edge/);
    assert.doesNotMatch(result.prompt, /Target scope:|Silhouette:|Length:|Hem contour:|Sleeves:|shirt cuff|tie hair|earrings|waist-up front studio/i);
  }
  const neckline = buildApprovalPrompt(detailedBlouse, "neckline_strap_edit");
  assert.match(neckline.prompt, /V-neckline/);
  assert.match(neckline.prompt, /Local edge finish:.*lace/);
  const closure = buildApprovalPrompt(
    { ...detailedBlouse, closure: "button_placket", hardwareFinish: "antique_brass" },
    "front_closure_macro",
  );
  assert.match(closure.prompt, /button placket.*antique brass/);
  assert.doesNotMatch(closure.prompt, /V-neckline|lace border trim/);
  const full = buildApprovalPrompt(detailedBlouse, "final_signoff");
  assert.equal(full.specRole, "different_angle");
  assert.match(full.prompt, /Target scope:.*Silhouette:.*Length:.*Hem contour:.*Sleeves:/);

  const sig1 = computeGarmentDetailSignature(customBlouse);
  const sig2 = computeGarmentDetailSignature({
    ...customBlouse,
    fabric: "satin",
  });
  assert.notEqual(sig1, sig2);

  let s = createInitialDetailBatchState();
  assertDetailBatchInvariants(s);

  s = detailBatchTransition(s, {
    type: "START_BATCH",
    detailSignature: sig1,
    plan,
    autoTriggered: true,
  });
  const seq1 = s.batchSeq;
  assert.equal(s.phase, "generating");
  assert.equal(s.slots.length, 5);
  assertDetailBatchInvariants(s);

  // Out-of-order resolution + partial failure stays in pending_review
  for (let i = 0; i < 4; i++) {
    const slot = plan[i];
    s = detailBatchTransition(s, {
      type: "PLATE_SUCCEED",
      seq: seq1,
      slotId: slot.id,
      artifact: {
        ...makeArtifact(`batch-art-${i}`, slot.presetId),
        group: slot.group,
        specRole: slot.specRole,
      },
    });
    assert.equal(s.phase, "generating");
    assertDetailBatchInvariants(s);
  }
  s = detailBatchTransition(s, {
    type: "PLATE_FAIL",
    seq: seq1,
    slotId: plan[4].id,
    error: "transient timeout",
  });
  assert.equal(s.phase, "pending_review");
  assert.equal(getDetailBatchProgress(s).ready, 4);
  assert.equal(getDetailBatchProgress(s).failed, 1);
  assertDetailBatchInvariants(s);

  // Single-slot retry recovers the failed 5th plate without losing the first 4
  s = detailBatchTransition(s, {
    type: "START_SLOT_REGEN",
    slotId: plan[4].id,
  });
  const seq2 = s.batchSeq;
  assert.equal(s.phase, "generating");
  // Stale response from seq1 must be fenced and ignored
  s = detailBatchTransition(s, {
    type: "PLATE_FAIL",
    seq: seq1,
    slotId: plan[4].id,
    error: "stale failure",
  });
  assert.equal(s.phase, "generating");

  s = detailBatchTransition(s, {
    type: "PLATE_SUCCEED",
    seq: seq2,
    slotId: plan[4].id,
    artifact: {
      ...makeArtifact("batch-art-4", plan[4].presetId),
      group: plan[4].group,
      specRole: plan[4].specRole,
    },
  });
  assert.equal(s.phase, "pending_review");
  assert.equal(getDetailBatchProgress(s).ready, 5);
  assertDetailBatchInvariants(s);

  // Finalize all 5 plates
  s = detailBatchTransition(s, { type: "FINALIZE_BATCH", finalizedAt: 500 });
  assert.equal(s.phase, "finalized");
  assert.ok(s.slots.every((slot) => slot.artifact?.status === "approved"));
  assertDetailBatchInvariants(s);

  const finalizedBlouse = {
    ...customBlouse,
    humanApproved: true,
    approvalGallery: s.slots.map((slot) => slot.artifact),
  };
  assert.equal(countDistinctDetailPlates(finalizedBlouse), 5);
  assert.equal(hasFinalizedDetailSet(finalizedBlouse), true);

  // Garment edit marks batch stale; project switch resets cleanly
  s = detailBatchTransition(s, { type: "MARK_STALE" });
  assert.equal(s.staleAfterEdit, true);
  assertDetailBatchInvariants(s);

  s = detailBatchTransition(s, { type: "RESET" });
  assert.equal(s.phase, "idle");
  assert.equal(s.slots.length, 0);
  assertDetailBatchInvariants(s);
}

function testOptionHints() {
  const [batchA, batchB] = buildOptionHintQuestionBatches();
  const allQuestions = [...batchA, ...batchB];
  assert.equal(allQuestions.length, 21);
  const uniqueNames = new Set(allQuestions.map((q) => q.name));
  assert.equal(uniqueNames.size, 21);
  for (const q of allQuestions) {
    assert.equal(q.type, "choice");
    assert.ok(Array.isArray(q.choices) && q.choices.length >= 3);
  }

  const parsed = parseOptionHintsFromAnswers(
    {
      // Real openai/gpt-6-luna-decisions /v1/decisions array format
      neckline: {
        probabilities: [
          { value: "criss_cross", probability: 0.91 },
          { value: "v_neck", probability: 0.05 },
          { value: "boat", probability: 0.04 },
        ],
      },
      // Legacy object map format also supported
      fabric: {
        probabilities: { lace_mesh: 0.54, chiffon: 0.33, jersey: 0.13 },
      },
      closure: {
        probabilities: [
          { value: "invisible_zip", probability: 0.72 },
          { value: "pull_on", probability: 0.2 },
          { value: "side_zip", probability: 0.08 },
        ],
      },
      edgeFinish: {
        probabilities: [
          { value: "ruched", probability: 0.34 },
          { value: "clean_faced", probability: 0.31 },
          { value: "lace_trim", probability: 0.22 },
          { value: "rib_binding", probability: 0.13 },
        ],
      },
    },
    { hasBackPhoto: false },
  );

  // 1. Primary high-prob hint
  assert.equal(parsed.neckline.status, "primary");
  assert.equal(parsed.neckline.top.length, 1);
  assert.equal(parsed.neckline.top[0].value, "criss_cross");

  // 2. Top-2 split hint
  assert.equal(parsed.fabric.status, "split");
  assert.equal(parsed.fabric.top.length, 2);
  assert.equal(parsed.fabric.top[0].value, "lace_mesh");
  assert.equal(parsed.fabric.top[1].value, "chiffon");

  // 3. Back-missing abstention on back-hidden closure
  assert.equal(parsed.closure.status, "abstain");
  assert.equal(parsed.closure.reasonCode, "missing_back");
  assert.equal(parsed.closure.top.length, 0);
  assert.equal(parsed.closure.distribution.length, 3);

  // Front-visible closure still hints even when back photo is missing
  const frontZipParsed = parseOptionHintsFromAnswers(
    {
      closure: {
        probabilities: { front_full_zip: 0.86, pull_on: 0.09, button_placket: 0.05 },
      },
    },
    { hasBackPhoto: false },
  );
  assert.equal(frontZipParsed.closure.status, "primary");
  assert.equal(frontZipParsed.closure.top[0].value, "front_full_zip");

  // 4. Low-confidence (< 45%) abstention
  assert.equal(parsed.edgeFinish.status, "abstain");
  assert.equal(parsed.edgeFinish.reasonCode, "low_confidence");
  assert.equal(parsed.edgeFinish.top.length, 0);
  assert.equal(parsed.edgeFinish.distribution.length, 4);

  // 5. Frontend parity & visual states (pure "91%" with zero "Luna" prefix)
  const feNeck = classifyOptionProbabilities({ criss_cross: 0.91, v_neck: 0.05 });
  assert.equal(feNeck?.status, "primary");

  const unselectedPrimary = resolveOptionHintVisual(feNeck ?? undefined, "criss_cross", null, true, false);
  assert.equal(unselectedPrimary.role, "primary");
  assert.equal(unselectedPrimary.dataHint, "primary");
  assert.equal(unselectedPrimary.probText, "91%");
  assert.equal(unselectedPrimary.barWidthPct, 91);
  assert.equal(unselectedPrimary.showDiamond, true);

  const matched = resolveOptionHintVisual(feNeck ?? undefined, "criss_cross", "criss_cross", true, false);
  assert.equal(matched.role, "matched");
  assert.equal(matched.dataHint, undefined);
  assert.equal(matched.probText, "91%");
  assert.ok(!matched.probText.includes("Luna"));
  assert.equal(matched.barWidthPct, 0);

  const overriddenGhost = resolveOptionHintVisual(feNeck ?? undefined, "criss_cross", "v_neck", true, false);
  assert.equal(overriddenGhost.role, "ghost");
  assert.equal(overriddenGhost.dataHint, "ghost");
  assert.equal(overriddenGhost.probText, "91%");

  const hidden = resolveOptionHintVisual(feNeck ?? undefined, "criss_cross", null, false, false);
  assert.equal(hidden.role, "none");
  assert.equal(hidden.probText, "");
  assert.equal(hidden.barWidthPct, 0);
}

const suites = [
  ["EvaluationMachine", testEvaluationMachine],
  ["VisualApprovalMachine", testVisualApprovalMachine],
  ["DetailBatchMachine", testDetailBatchMachine],
  ["HandoffPackMachine", testHandoffPackMachine],
  ["CanvasPointerMachine", testCanvasPointerMachine],
  ["WorkspaceChromeMachine", testWorkspaceChromeMachine],
  ["PinboardMachine", testPinboardMachine],
  ["OAuthCredentialMachine", testOAuthMachine],
  ["GarmentGateRoutingMachine", testGateRoutingMachine],
  ["OptionHintsClassifier", testOptionHints],
];

for (const [name, fn] of suites) {
  fn();
  console.log(`[PASS] ${name} runtime conformance & invariants`);
}
console.log(`\nAll ${suites.length}/${suites.length} state machine runtime suites passed.`);
