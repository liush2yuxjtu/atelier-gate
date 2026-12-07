import {
  CODEX_IMAGE_MODEL,
  PROVIDER_MODELS,
  SERVER_STATE_MACHINES,
  getOAuthMachinePhase,
  resolveGatewayKey,
  resolvePiCodexOAuth,
  setCors,
} from "../server/core.mjs";
import { isTelemetryConfigured } from "../server/telemetry.mjs";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  const key = resolveGatewayKey();
  const codexAuth = await resolvePiCodexOAuth();
  return res.status(200).json({
    ok: true,
    runtime: "vercel-serverless",
    telemetryConfigured: isTelemetryConfigured(),
    gatewayConfigured: Boolean(key),
    codexImageGenConfigured: Boolean(codexAuth?.access),
    codexAuthSource: codexAuth?.access ? "pi-openai-codex-oauth" : null,
    codexOAuthPhase: getOAuthMachinePhase(),
    codexModel: CODEX_IMAGE_MODEL,
    providers: PROVIDER_MODELS,
    stateMachines: SERVER_STATE_MACHINES,
  });
}
