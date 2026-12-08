import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  APPROVAL_PRESETS,
  LEGACY_FOCUS_TO_PRESET,
  TMP_GENERATED_DIR,
  buildApprovalPrompt,
  callCodexImageGeneration,
  readJsonBody,
  resolvePiCodexOAuth,
  resolveRequestLocale,
  resolveSampleImageDataUrl,
  setCors,
} from "../server/core.mjs";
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
  let presetId;
  const reply = async (status, payload) => {
    await recordServerTelemetry({
      ...identity,
      eventName: status === 200 ? "approval_image_generated" : "approval_image_failed",
      presetId: projectId,
      projectId,
      latencyMs: Math.round(performance.now() - started),
      properties: { statusCode: status, approvalPreset: presetId },
    });
    return res.status(status).json(payload);
  };

  try {
    const body = await readJsonBody(req);
    const locale = resolveRequestLocale(req, body, "zh-CN");
    const garment = body.garment || {};
    projectId = garment.id;
    const rawPreset =
      typeof body.presetId === "string"
        ? body.presetId
        : typeof body.focusPart === "string"
          ? LEGACY_FOCUS_TO_PRESET[body.focusPart] || body.focusPart
          : "final_signoff";
    presetId = Object.hasOwn(APPROVAL_PRESETS, rawPreset) ? rawPreset : "final_signoff";
    let codexAuth = await resolvePiCodexOAuth();
    if (!codexAuth?.access) {
      return reply(503, {
        error:
          locale === "en"
            ? "Pi Agent openai-codex OAuth credential unavailable in Vercel environment (PI_CODEX_OAUTH_JSON)."
            : "云端环境未配置 Pi Agent openai-codex OAuth 凭证（PI_CODEX_OAUTH_JSON）。",
      });
    }
    const revisionNote =
      typeof body.revisionNote === "string" ? body.revisionNote.trim() : "";

    const referenceDataUrls = [];
    if (
      typeof body.referenceImageDataUrl === "string" &&
      body.referenceImageDataUrl.startsWith("data:image/")
    ) {
      referenceDataUrls.push(body.referenceImageDataUrl);
    } else {
      const frontDataUrl = await resolveSampleImageDataUrl(garment.frontImage);
      const backDataUrl = await resolveSampleImageDataUrl(garment.backImage);
      const isBackMacro = presetId === "back_closure_macro";
      if (isBackMacro && backDataUrl) {
        referenceDataUrls.push(backDataUrl);
        if (frontDataUrl) referenceDataUrls.push(frontDataUrl);
      } else {
        if (frontDataUrl) referenceDataUrls.push(frontDataUrl);
        if (
          backDataUrl &&
          (presetId === "final_signoff" || presetId === "style3d_target")
        ) {
          referenceDataUrls.push(backDataUrl);
        }
      }
    }

    const { group, storyCode, focusLabel, prompt, summary } =
      buildApprovalPrompt(garment, presetId, revisionNote, locale);

    let generated;
    try {
      generated = await callCodexImageGeneration({
        codexAuth,
        prompt,
        referenceDataUrls,
      });
    } catch (firstErr) {
      if (firstErr?.statusCode === 401 && codexAuth.refresh) {
        codexAuth = await resolvePiCodexOAuth({ forceRefresh: true });
        if (!codexAuth?.access) throw firstErr;
        generated = await callCodexImageGeneration({
          codexAuth,
          prompt,
          referenceDataUrls,
        });
      } else {
        throw firstErr;
      }
    }

    const sha256 = createHash("sha256").update(generated.buffer).digest("hex");
    const shortHash = sha256.slice(0, 10);
    const createdAt = Date.now();
    const safeId = `${createdAt}-${presetId}-${shortHash}`;
    const filename = `${safeId}${generated.ext}`;

    await mkdir(TMP_GENERATED_DIR, { recursive: true }).catch(() => {});
    await writeFile(join(TMP_GENERATED_DIR, filename), generated.buffer).catch(
      () => {},
    );

    const dataUrl = `data:${generated.mime};base64,${generated.b64}`;

    return reply(200, {
      id: safeId,
      locale,
      group,
      presetId,
      storyCode,
      focusLabel,
      imageUrl: dataUrl,
      mime: generated.mime,
      bytes: generated.buffer.length,
      model: generated.model,
      authSource: "pi-openai-codex-oauth",
      size: generated.size,
      sha256,
      latencyMs: generated.latencyMs,
      revisedPrompt: generated.revisedPrompt,
      promptSummary: summary,
      status: "pending",
      revisionNote,
      createdAt,
    });
  } catch (error) {
    return reply(500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
