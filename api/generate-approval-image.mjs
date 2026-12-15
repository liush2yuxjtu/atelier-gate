import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  APPROVAL_PRESETS,
  LEGACY_FOCUS_TO_PRESET,
  TMP_GENERATED_DIR,
  buildApprovalCandidateDirectives,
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
    const candidateCount =
      Number(body.candidateCount) === 2 ? 2 : 1;

    const referenceDataUrls = [];
    const frontDataUrl =
      typeof body.frontImageDataUrl === "string" &&
      body.frontImageDataUrl.startsWith("data:image/")
        ? body.frontImageDataUrl
        : await resolveSampleImageDataUrl(garment.frontImage);
    const backDataUrl =
      typeof body.backImageDataUrl === "string" &&
      body.backImageDataUrl.startsWith("data:image/")
        ? body.backImageDataUrl
        : await resolveSampleImageDataUrl(garment.backImage);
    const legacyRefDataUrl =
      typeof body.referenceImageDataUrl === "string" &&
      body.referenceImageDataUrl.startsWith("data:image/")
        ? body.referenceImageDataUrl
        : null;

    const isBackMacro =
      presetId === "back_closure_macro" || presetId === "back_neck_hairup_zoom";
    const wantsBothViews =
      presetId === "final_signoff" ||
      presetId === "style3d_target" ||
      presetId === "untucked_hem_angle" ||
      presetId === "fabric_silhouette" ||
      presetId === "length_slit" ||
      presetId === "sleeve_proportion" ||
      presetId === "size_base_fit" ||
      presetId === "external_review_sheet";

    const pushUniqueRef = (url) => {
      if (url && !referenceDataUrls.includes(url)) {
        referenceDataUrls.push(url);
      }
    };

    if (isBackMacro) {
      pushUniqueRef(backDataUrl || legacyRefDataUrl);
      pushUniqueRef(frontDataUrl);
    } else if (presetId === "missing_back") {
      pushUniqueRef(frontDataUrl || legacyRefDataUrl);
    } else if (wantsBothViews) {
      pushUniqueRef(frontDataUrl || legacyRefDataUrl);
      pushUniqueRef(backDataUrl);
    } else {
      pushUniqueRef(frontDataUrl || legacyRefDataUrl);
      if (referenceDataUrls.length === 0) {
        pushUniqueRef(backDataUrl);
      }
    }

    const runOneGeneration = async (prompt) => {
      try {
        return await callCodexImageGeneration({
          codexAuth,
          prompt,
          referenceDataUrls,
        });
      } catch (firstErr) {
        if (firstErr?.statusCode === 401 && codexAuth.refresh) {
          codexAuth = await resolvePiCodexOAuth({
            forceRefresh: true,
            rejectedAccess: codexAuth.access,
          });
          if (!codexAuth?.access) throw firstErr;
          return await callCodexImageGeneration({
            codexAuth,
            prompt,
            referenceDataUrls,
          });
        }
        throw firstErr;
      }
    };

    const customDirectives = Array.isArray(body.variantDirectives)
      ? body.variantDirectives.slice(0, 2)
      : null;
    const directives =
      candidateCount === 2
        ? customDirectives && customDirectives.length === 2
          ? customDirectives
          : buildApprovalCandidateDirectives(presetId)
        : [null];

    await mkdir(TMP_GENERATED_DIR, { recursive: true }).catch(() => {});

    const candidates = await Promise.all(
      directives.map(async (variant, idx) => {
        const mergedNote = variant?.directive
          ? revisionNote
            ? `${variant.directive} Additional designer note: ${revisionNote}`
            : variant.directive
          : revisionNote;
        const { group, specRole, storyCode, focusLabel, prompt, summary } =
          buildApprovalPrompt(garment, presetId, mergedNote, locale);
        const generated = await runOneGeneration(prompt);
        const sha256 = createHash("sha256")
          .update(generated.buffer)
          .digest("hex");
        const shortHash = sha256.slice(0, 10);
        const createdAt = Date.now() + idx;
        const suffix = variant?.variantLabel
          ? `-${String(variant.variantLabel).toLowerCase()}`
          : "";
        const safeId = `${createdAt}-${presetId}${suffix}-${shortHash}`;
        const filename = `${safeId}${generated.ext}`;

        await writeFile(join(TMP_GENERATED_DIR, filename), generated.buffer).catch(
          () => {},
        );

        const presetMeta = APPROVAL_PRESETS[presetId] || APPROVAL_PRESETS.final_signoff;
        const customSlotTitle =
          typeof body.slotTitle === "string" && body.slotTitle.trim()
            ? body.slotTitle.trim()
            : undefined;
        const customSlotTitleEn =
          typeof body.slotTitleEn === "string" && body.slotTitleEn.trim()
            ? body.slotTitleEn.trim()
            : undefined;
        const dataUrl = `data:${generated.mime};base64,${generated.b64}`;
        return {
          id: safeId,
          locale,
          group,
          specRole,
          presetId,
          storyCode,
          focusLabel,
          variantLabel: variant?.variantLabel || undefined,
          optionTitle:
            variant?.optionTitle || customSlotTitle || presetMeta.label || undefined,
          optionTitleEn:
            variant?.optionTitleEn ||
            customSlotTitleEn ||
            presetMeta.labelEn ||
            undefined,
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
        };
      }),
    );

    const primary = candidates[0];
    return reply(200, {
      ...primary,
      candidates,
    });
  } catch (error) {
    return reply(500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
