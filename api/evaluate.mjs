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
  resolveSampleImageDataUrl,
  setCors,
} from "../server/core.mjs";
import {
  createInitialGateRoutingState,
  evaluateGateRoutingTransition,
} from "../server/machines/index.mjs";
import { recordServerTelemetry, requestTelemetryIdentity } from "../server/telemetry.mjs";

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
    const modelMeta = PROVIDER_MODELS["luna-decisions"];
    const apiKey = resolveGatewayKey();
    const garment = { ...(body.garment || {}) };
    projectId = garment.id;
    const message = typeof body.message === "string" ? body.message.trim() : "";

    const visionUrls = [];
    const frontResolved =
      (typeof body.frontImageDataUrl === "string" &&
      body.frontImageDataUrl.startsWith("data:image/")
        ? body.frontImageDataUrl
        : await resolveSampleImageDataUrl(garment.frontImage)) || null;
    const backResolved =
      (typeof body.backImageDataUrl === "string" &&
      body.backImageDataUrl.startsWith("data:image/")
        ? body.backImageDataUrl
        : await resolveSampleImageDataUrl(garment.backImage)) || null;
    const dxfResolved =
      typeof body.dxfImageDataUrl === "string" &&
      body.dxfImageDataUrl.startsWith("data:image/")
        ? body.dxfImageDataUrl
        : null;
    if (frontResolved) visionUrls.push(frontResolved);
    if (backResolved) visionUrls.push(backResolved);
    if (dxfResolved) visionUrls.push(dxfResolved);

    if (!apiKey) {
      return reply(200, evaluateDeterministicFallback(garment, visionUrls.length));
    }

    let intentPatch = {};
    let intentMeta = null;
    let routedPreset = null;
    let routedConfidence = 0;
    let uncertainSplit = false;
    let topCandidates = [];

    if (message.length > 0) {
      const intentResult = await callLunaDecisions({
        promptText: `You are Atelier Gate's intent router for garment pre-drafting verification.\nCurrent garment: ${garment.title || "Garment"}\nDesigner message: ${message}\nClassify the designer's intent and extract any explicitly stated garment attribute.`,
        imageDataUrls: frontResolved ? [frontResolved] : [],
        questions: buildIntentDecisionQuestions(),
        apiKey,
      });
      totalCostUsd += intentResult.costUsd;
      const ans = intentResult.answers;
      intentMeta = {
        area: ans.intent_area?.choice || "approve",
        confidence: Number(
          ans.intent_area?.confidence ?? ans.intent_area?.probability ?? 0,
        ),
        latencyMs: intentResult.latencyMs,
      };

      if (ans.route_preset?.choice) {
        routedPreset = ans.route_preset.choice;
        routedConfidence = Number(
          ans.route_preset.confidence ?? ans.route_preset.probability ?? 0,
        );
        uncertainSplit = routedConfidence < 0.75;
        const probs = ans.route_preset.probabilities || {};
        topCandidates = Object.entries(probs)
          .sort((x, y) => Number(y[1]) - Number(x[1]))
          .slice(0, 2)
          .map(([preset, probability]) => ({
            preset,
            probability: Number(probability),
          }));
      }

      const confOf = (a) => Number(a?.confidence ?? a?.probability ?? 0);
      if (
        ans.silhouette_value?.choice &&
        ans.silhouette_value.choice !== "unchanged" &&
        confOf(ans.silhouette_value) >= 0.45
      ) {
        garment.silhouette = ans.silhouette_value.choice;
        garment.silhouetteConfirmed = true;
        intentPatch.silhouette = ans.silhouette_value.choice;
        intentPatch.silhouetteConfirmed = true;
      }
      if (
        ans.fabric_value?.choice &&
        ans.fabric_value.choice !== "unchanged" &&
        confOf(ans.fabric_value) >= 0.45
      ) {
        garment.fabric = ans.fabric_value.choice;
        garment.fabricConfirmed = true;
        intentPatch.fabric = ans.fabric_value.choice;
        intentPatch.fabricConfirmed = true;
      }
      if (
        ans.closure_value?.choice &&
        ans.closure_value.choice !== "unchanged" &&
        confOf(ans.closure_value) >= 0.45
      ) {
        garment.closure = ans.closure_value.choice;
        garment.closureConfirmed = true;
        intentPatch.closure = ans.closure_value.choice;
        intentPatch.closureConfirmed = true;
      }
      if (
        ans.neckline_value?.choice &&
        ans.neckline_value.choice !== "unchanged" &&
        confOf(ans.neckline_value) >= 0.45
      ) {
        garment.neckline = ans.neckline_value.choice;
        garment.trimConfirmed = true;
        intentPatch.neckline = ans.neckline_value.choice;
        intentPatch.trimConfirmed = true;
      }
      if (
        ans.finish_value?.choice &&
        ans.finish_value.choice !== "unchanged" &&
        confOf(ans.finish_value) >= 0.45
      ) {
        garment.edgeFinish = ans.finish_value.choice;
        garment.trimConfirmed = true;
        intentPatch.edgeFinish = ans.finish_value.choice;
        intentPatch.trimConfirmed = true;
      }
      if (
        ans.size_value?.choice &&
        ans.size_value.choice !== "unchanged" &&
        confOf(ans.size_value) >= 0.45
      ) {
        garment.sizeBase = ans.size_value.choice;
        garment.patternConfirmed = true;
        intentPatch.sizeBase = ans.size_value.choice;
        intentPatch.patternConfirmed = true;
      }
    }

    const evalState = buildEvaluationState(garment, message);
    const evalPrompt = [
      "You are Atelier Gate's multimodal garment design intake judge.",
      `Attached visual inputs: ${visionUrls.length} (${frontResolved ? "front photo" : "no front photo"}, ${backResolved ? "back photo" : "no back photo"}, ${dxfResolved ? `2D DXF pattern render (${garment.dxfName || "uploaded.dxf"})` : "no DXF render"}).`,
      "Evaluate each of the 8 verification gates strictly against the structured intake JSON below, AND answer the visual perception predicates by inspecting the attached garment reference photo(s) and/or 2D DXF pattern.",
      `Structured intake state:\n${JSON.stringify(evalState, null, 2)}`,
    ].join("\n\n");

    const shouldScoreOptionHints =
      body.includeOptionHints !== false &&
      Boolean(frontResolved || backResolved);

    const [evalResult, optionHintsResult] = await Promise.all([
      callLunaDecisions({
        promptText: evalPrompt,
        imageDataUrls: visionUrls,
        questions: buildEvaluationDecisionQuestions(),
        apiKey,
      }),
      shouldScoreOptionHints
        ? evaluateOptionHintsWithLuna({
            frontResolved,
            backResolved,
            apiKey,
          }).catch(() => ({ optionHints: {}, costUsd: 0, latencyMs: 0 }))
        : Promise.resolve({ optionHints: undefined, costUsd: 0, latencyMs: 0 }),
    ]);
    totalCostUsd += evalResult.costUsd + Number(optionHintsResult.costUsd || 0);

    const a = evalResult.answers;
    const probOf = (ans) => Number(ans?.probability ?? ans?.noul ?? 0);
    const gates = {
      views: probOf(a.gate_views),
      color: probOf(a.gate_color),
      fabric: probOf(a.gate_fabric),
      trim: probOf(a.gate_trim),
      sleeve: probOf(a.gate_sleeve),
      silhouette: probOf(a.gate_silhouette),
      closure: probOf(a.gate_closure),
      pattern: probOf(a.gate_pattern),
    };

    const overallReadyProb = probOf(a.overall_ready);
    const scoreRaw = Number(a.clarity_score?.score ?? 0);
    const nextElement = a.next_element?.choice || "view_pair";
    const nextElementConfidence = Number(
      a.next_element?.confidence ?? a.next_element?.probability ?? 0,
    );
    const nextElementProbs = a.next_element?.probabilities || {};

    const gateRoutingState = evaluateGateRoutingTransition(
      createInitialGateRoutingState(),
      {
        hasInput: Boolean(garment.frontImage || garment.dxfName || visionUrls.length > 0),
        gates,
        hasMessage: message.length > 0,
        routedPreset,
        routedConfidence,
        nextElement,
      },
    );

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
      overallReady: overallReadyProb,
      clarityScore: scoreRaw,
      nextElement: gateRoutingState.nextElement,
      nextElementConfidence,
      nextElementProbs,
      routedPreset: gateRoutingState.routedPreset,
      routedConfidence: gateRoutingState.routedConfidence,
      uncertainSplit: gateRoutingState.uncertainSplit,
      gateRoutingPhase: gateRoutingState.phase,
      topCandidates,
      intentPatch,
      intentMeta,
      optionHints: optionHintsResult.optionHints,
      optionHintsLatencyMs: optionHintsResult.latencyMs || 0,
      timestamp: Date.now(),
    });
  } catch (error) {
    return reply(500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
