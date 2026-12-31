import { applyV2GateRequirements } from "../shared/garment-spec.mjs";
import { buildGarmentClarification } from "../shared/module01-clarifier.mjs";
import {
  PROVIDER_MODELS,
  buildEvaluationDecisionQuestions,
  buildEvaluationState,
  buildIntentDecisionQuestions,
  callLunaDecisions,
  evaluateDeterministicFallback,
  evaluateOptionHintsWithLuna,
  readJsonBody,
  resolveGatewayKey,
  resolveRequestLocale,
  resolveSampleImageDataUrl,
  setCors,
} from "../server/core.mjs";
import { resolveReferenceViews } from "../server/images.mjs";
import {
  buildIntentSignalQuestions,
  extractIntentSignalsFromAnswers,
} from "../server/intent-signals.mjs";
import {
  GATE_ORDER,
  GATE_PASS_THRESHOLD,
  INTENT_PATCH_CONFIDENCE_THRESHOLD,
} from "../server/machines/gateRoutingMachine.mjs";
import {
  createInitialGateRoutingState,
  evaluateGateRoutingTransition,
} from "../server/machines/index.mjs";
import { recordServerTelemetry, requestTelemetryIdentity } from "../server/telemetry.mjs";

const INTENT_QUESTIONS = buildIntentDecisionQuestions();
const INTENT_CHOICES = Object.fromEntries(INTENT_QUESTIONS.map(({ name, choices }) => [
  name, new Set(choices.map(({ value }) => value)),
]));
const INTENT_FIELDS = {
  silhouette_value: ["silhouette", "silhouetteConfirmed"],
  fabric_value: ["fabric", "fabricConfirmed"],
  closure_value: ["closure", "closureConfirmed"],
  neckline_value: ["neckline", "trimConfirmed"],
  finish_value: ["edgeFinish", "trimConfirmed"],
  size_value: ["sizeBase", "patternConfirmed"],
};
const EVALUATION_QUESTIONS = buildEvaluationDecisionQuestions();
const INTENT_SIGNAL_QUESTIONS = buildIntentSignalQuestions();
const NEXT_ELEMENTS = new Set(EVALUATION_QUESTIONS.find(({ name }) => name === "next_element").choices.map(({ value }) => value));

function probability(value) {
  const numeric = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof numeric === "number" && numeric >= 0 && numeric <= 1 ? numeric : 0;
}

function validProbabilities(values, choices) {
  if (!values || typeof values !== "object") return {};
  return Object.fromEntries(Object.entries(values)
    .filter(([choice]) => choices.has(choice))
    .map(([choice, value]) => [choice, probability(value)]));
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const started = performance.now();
  const identity = requestTelemetryIdentity(req);
  let projectId;
  let totalCostUsd = 0;
  const reply = async (status, payload) => {
    const ok = status === 200;
    await recordServerTelemetry({
      ...identity,
      eventName: ok ? "eval_completed" : "eval_failed",
      presetId: projectId,
      projectId,
      latencyMs: Math.round(performance.now() - started),
      costUsd: totalCostUsd,
      properties: { statusCode: status, gates: payload.gates },
    });
    return res.status(status).json(payload);
  };

  try {
    const body = await readJsonBody(req);
    if (!body?.garment || typeof body.garment !== "object" || Array.isArray(body.garment)) {
      return reply(400, { error: "Expected a garment object" });
    }
    const modelMeta = PROVIDER_MODELS["luna-decisions"];
    const apiKey = resolveGatewayKey();
    const garment = { ...body.garment };
    const locale = resolveRequestLocale(req, body, "zh-CN");
    projectId = garment.id;
    const message = typeof body.message === "string" ? body.message.trim() : "";

    const views = await resolveReferenceViews(body, garment);
    const { front: frontResolved, back: backResolved } = views;
    const dxfResolved = await resolveSampleImageDataUrl(body.dxfImageDataUrl);
    const visionUrls = [...new Set([frontResolved, backResolved, dxfResolved].filter(Boolean))];

    if (!apiKey) {
      return reply(200, evaluateDeterministicFallback(garment, views, visionUrls.length, locale));
    }

    const intentPatch = {};
    let intentMeta = null;
    let routedPreset = null;
    let routedConfidence = 0;
    let topCandidates = [];

    if (message.length > 0) {
      const intentResult = await callLunaDecisions({
        promptText: `You are Atelier Gate's intent router for garment pre-drafting verification.\nCurrent garment: ${garment.title || "Garment"}\nDesigner message: ${message}\nClassify the designer's intent and extract any explicitly stated garment attribute.`,
        imageDataUrls: frontResolved ? [frontResolved] : [],
        questions: INTENT_QUESTIONS,
        apiKey,
      });
      totalCostUsd += intentResult.costUsd;
      const ans = intentResult.answers;
      const confOf = (answer) => probability(answer?.confidence ?? answer?.probability);
      const area = ans.intent_area?.choice;
      intentMeta = {
        area: INTENT_CHOICES.intent_area.has(area) ? area : "approve",
        confidence: confOf(ans.intent_area),
        latencyMs: intentResult.latencyMs,
      };

      if (INTENT_CHOICES.route_preset.has(ans.route_preset?.choice)) {
        routedPreset = ans.route_preset.choice;
        routedConfidence = confOf(ans.route_preset);
        topCandidates = Object.entries(validProbabilities(ans.route_preset.probabilities, INTENT_CHOICES.route_preset))
          .sort(([, left], [, right]) => right - left)
          .slice(0, 2)
          .map(([preset, probability]) => ({ preset, probability }));
      }

      for (const [question, [field, confirmedField]] of Object.entries(INTENT_FIELDS)) {
        if (garment.garmentSpec?.schemaVersion === 2 && (field === "fabric" || field === "sizeBase")) continue;
        const answer = ans[question];
        if (answer?.choice === "unchanged" || !INTENT_CHOICES[question].has(answer?.choice)) continue;
        if (confOf(answer) < INTENT_PATCH_CONFIDENCE_THRESHOLD) continue;
        intentPatch[field] = answer.choice;
        intentPatch[confirmedField] = true;
      }
      Object.assign(garment, intentPatch);
    }

    const evalState = buildEvaluationState(garment, message, views);
    const evalPrompt = [
      "You are Atelier Gate's multimodal garment design intake judge.",
      `Attached visual inputs: ${visionUrls.length} (${frontResolved ? "front photo" : "no front photo"}, ${backResolved ? "back photo" : "no back photo"}, ${dxfResolved ? `2D DXF pattern render (${garment.dxfName || "uploaded.dxf"})` : "no DXF render"}).`,
      "Evaluate each of the 8 verification gates strictly against the structured intake JSON below, AND answer the visual perception predicates by inspecting the attached garment reference photo(s) and/or 2D DXF pattern.",
      `Structured intake state:\n${JSON.stringify(evalState, null, 2)}`,
    ].join("\n\n");

    const shouldIncludeIntentSignals =
      body.includeIntentSignals === true &&
      Boolean(frontResolved);
    const evaluationQuestions = shouldIncludeIntentSignals
      ? [...EVALUATION_QUESTIONS, ...INTENT_SIGNAL_QUESTIONS]
      : EVALUATION_QUESTIONS;

    const shouldScoreOptionHints =
      body.includeOptionHints !== false &&
      Boolean(frontResolved || backResolved);

    const [evalResult, optionHintsResult] = await Promise.all([
      callLunaDecisions({
        promptText: evalPrompt,
        imageDataUrls: visionUrls,
        questions: evaluationQuestions,
        apiKey,
      }),
      shouldScoreOptionHints
        ? evaluateOptionHintsWithLuna({
            frontResolved,
            backResolved,
            apiKey,
            topology: garment.garmentSpec?.topology,
            garment,
          }).catch(() => ({ optionHints: {}, costUsd: 0, latencyMs: 0 }))
        : Promise.resolve({ optionHints: undefined, costUsd: 0, latencyMs: 0 }),
    ]);
    totalCostUsd += evalResult.costUsd + Number(optionHintsResult.costUsd || 0);

    const a = evalResult.answers;
    const intentSignals = shouldIncludeIntentSignals
      ? extractIntentSignalsFromAnswers(a)
      : undefined;
    const probOf = (answer) => probability(answer?.probability ?? answer?.noul);
    const gates = applyV2GateRequirements(
      Object.fromEntries(GATE_ORDER.map(({ key }) => [key, probOf(a["gate_" + key])])),
      garment,
    );
    if (!evalState.views_scope.views_confirmed) {
      gates.views = Math.min(gates.views, frontResolved || backResolved ? 0.35 : 0.02);
    }
    const score = Number(a.clarity_score?.score);
    const clarityScore = Number.isInteger(score) && score >= 0 && score <= 4 ? score : 0;

    const gateRoutingState = evaluateGateRoutingTransition(
      createInitialGateRoutingState(),
      {
        hasInput: Boolean(garment.dxfName || visionUrls.length),
        gates,
        hasMessage: message.length > 0,
        routedPreset,
        routedConfidence,
      },
    );
    const nextElementProbs = validProbabilities(a.next_element?.probabilities, NEXT_ELEMENTS);
    if (gateRoutingState.nextElement !== "ready_seal") delete nextElementProbs.ready_seal;
    const overallReadyProb = probOf(a.overall_ready);
    const overallReady = gateRoutingState.nextElement === "ready_seal"
      ? overallReadyProb : Math.min(overallReadyProb, GATE_PASS_THRESHOLD - 0.01);

    return reply(200, {
      provider: "luna-decisions",
      model: evalResult.model,
      label: modelMeta.label,
      endpoint: "v1/decisions",
      visionAttachedCount: visionUrls.length,
      costUsd: Number(totalCostUsd.toFixed(6)),
      visualSignals: {
        hemOccluded: probOf(a.visual_hem_occluded),
        sheerSplicing: probOf(a.visual_sheer_splicing),
      },
      latencyMs: evalResult.latencyMs + (intentMeta?.latencyMs || 0),
      usage: evalResult.usage,
      gates,
      overallReady,
      clarityScore,
      nextElement: gateRoutingState.nextElement,
      nextElementConfidence: a.next_element?.choice === gateRoutingState.nextElement
        ? probability(a.next_element.confidence ?? a.next_element.probability) : 1,
      nextElementProbs,
      routedPreset: gateRoutingState.routedPreset,
      routedConfidence: gateRoutingState.routedConfidence,
      uncertainSplit: gateRoutingState.uncertainSplit,
      gateRoutingPhase: gateRoutingState.phase,
      topCandidates,
      intentPatch,
      intentMeta,
      ...(intentSignals ? { intentSignals } : {}),
      optionHints: optionHintsResult.optionHints,
      optionHintsLatencyMs: optionHintsResult.latencyMs || 0,
      clarification: buildGarmentClarification(garment, {
        gates,
        hasFront: Boolean(frontResolved),
        hasBack: Boolean(backResolved),
        locale,
      }),
      timestamp: Date.now(),
    });
  } catch (error) {
    return reply(500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
