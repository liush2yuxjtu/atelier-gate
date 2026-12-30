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
import { resolveReferenceViews } from "../server/images.mjs";
import { isIsolatedRuntime } from "../server/runtime.mjs";
import { recordServerTelemetry, requestTelemetryIdentity } from "../server/telemetry.mjs";

const VIEW_CONTROL_CLAUSES = Object.freeze({
  silhouette: "Preserve the exact garment silhouette and proportions.",
  color: "Preserve the exact base color and finish without color shift.",
  neckline_sleeve: "Preserve the exact neckline opening, collar, and sleeve cut.",
  fabric: "Preserve the exact fabric drape, weight, and surface sheen.",
  length: "Preserve the exact garment hem level.",
});

export function buildViewControlDirectives({ controlLocks, avoidNote } = {}) {
  const locks = Array.isArray(controlLocks)
    ? [...new Set(controlLocks.filter((lock) => typeof lock === "string" && Object.hasOwn(VIEW_CONTROL_CLAUSES, lock)))]
    : Object.keys(VIEW_CONTROL_CLAUSES);
  const note = typeof avoidNote === "string" ? avoidNote.trim().slice(0, 240).trimEnd() : "";
  const clauses = locks.map((lock) => VIEW_CONTROL_CLAUSES[lock]);
  if (note) clauses.push(`Strictly avoid: ${note}${note.endsWith(".") ? "" : "."}`);
  return { controlLocks: locks, avoidNote: note, directiveText: clauses.join(" ") };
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
    if (!body?.garment || typeof body.garment !== "object" || Array.isArray(body.garment)) {
      return reply(400, { error: "Expected a garment object" });
    }
    const garment = body.garment;
    projectId = garment.id;
    const rawPreset =
      typeof body.presetId === "string"
        ? body.presetId
        : typeof body.focusPart === "string"
          ? LEGACY_FOCUS_TO_PRESET[body.focusPart] || body.focusPart
          : "final_signoff";
    presetId = Object.hasOwn(APPROVAL_PRESETS, rawPreset) ? rawPreset : "final_signoff";
    const presetMeta = APPROVAL_PRESETS[presetId];
    let codexAuth = await resolvePiCodexOAuth();
    if (!codexAuth?.access) {
      const isolated = isIsolatedRuntime();
      const onVercel = process.env.VERCEL === "1";
      const errorMessage = onVercel
        ? locale === "en"
          ? "Pi Agent openai-codex OAuth credential unavailable in Vercel environment (PI_CODEX_OAUTH_JSON)."
          : "云端环境未配置 Pi Agent openai-codex OAuth 凭证（PI_CODEX_OAUTH_JSON）。"
        : isolated
          ? locale === "en"
            ? "Pi Agent openai-codex OAuth credential unavailable in --isolated mode (ATELIER_GATE_ISOLATED=1); restart Local Studio without --isolated."
            : "本地 Studio 当前处于 --isolated 隔离模式（ATELIER_GATE_ISOLATED=1），OAuth 凭证已禁用；请去掉 --isolated 重启。"
          : locale === "en"
            ? "Pi Agent openai-codex OAuth credential unavailable locally (set PI_CODEX_OAUTH_JSON, sign in to Pi Agent / Codex CLI, or run node scripts/sync-codex-oauth.mjs)."
            : "本地未找到可用的 Pi Agent openai-codex OAuth 凭证（请配置 PI_CODEX_OAUTH_JSON、登录 Pi Agent / Codex CLI，或运行 node scripts/sync-codex-oauth.mjs）。";
      return reply(503, { error: errorMessage });
    }
    const revisionNote =
      typeof body.revisionNote === "string" ? body.revisionNote.trim() : "";
    const requestedCount = typeof body.candidateCount === "string" ? Number(body.candidateCount) : body.candidateCount;
    const candidateCount = requestedCount === 2 || requestedCount === 4 ? requestedCount : 1;
    const { controlLocks, avoidNote, directiveText } = buildViewControlDirectives(body);

    const referenceDataUrls = [];
    const { front: frontDataUrl, back: backDataUrl } = await resolveReferenceViews(body, garment);
    const legacyRefDataUrl = await resolveSampleImageDataUrl(body.referenceImageDataUrl);
    const frontReference = frontDataUrl || legacyRefDataUrl;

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

    if (body.refAnchor === "front_back" && backDataUrl) {
      pushUniqueRef(frontReference);
      pushUniqueRef(backDataUrl);
    } else if (presetMeta.referenceView === "back") {
      pushUniqueRef(backDataUrl || legacyRefDataUrl || frontDataUrl);
    } else if (body.refAnchor === "front" || presetMeta.referenceView === "front" || presetId === "missing_back") {
      pushUniqueRef(frontReference);
    } else if (wantsBothViews) {
      pushUniqueRef(frontReference);
      pushUniqueRef(backDataUrl);
    } else {
      pushUniqueRef(frontReference);
      if (referenceDataUrls.length === 0) {
        pushUniqueRef(backDataUrl);
      }
    }
    const effectiveRefAnchor = referenceDataUrls.length === 2 ? "front_back" : "front";
    const appliedControls = { controlLocks, avoidNote, refAnchor: effectiveRefAnchor, candidateCount };

    const runOneGeneration = async (prompt, specRole) => {
      try {
        return await callCodexImageGeneration({
          codexAuth,
          prompt,
          referenceDataUrls,
          specRole,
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
            specRole,
          });
        }
        throw firstErr;
      }
    };

    let directives = [null];
    if (candidateCount === 2) {
      directives = Array.isArray(body.variantDirectives) && body.variantDirectives.length >= 2
        ? body.variantDirectives.slice(0, 2)
        : buildApprovalCandidateDirectives(presetId);
    } else if (candidateCount === 4) {
      const [first, second] = buildApprovalCandidateDirectives(presetId);
      directives = [
        { ...first, directive: `${first.directive} Center the subject at the preset camera angle.` },
        { ...second, directive: `${second.directive} Shift the camera slightly off-axis within the preset view.` },
        {
          variantLabel: "C",
          optionTitle: "稍宽构图",
          optionTitleEn: "Slightly Wider Framing",
          directive: "Leave a little more room around the same subject within the preset framing. Keep the camera angle and garment unchanged.",
        },
        {
          variantLabel: "D",
          optionTitle: "稍紧构图",
          optionTitleEn: "Slightly Tighter Framing",
          directive: "Let the same subject fill slightly more of the frame. Retain every garment boundary and detail required by the preset.",
        },
      ];
    }

    const candidates = await Promise.all(
      directives.map(async (variant, idx) => {
        const candidateNote = variant?.directive
          ? revisionNote
            ? `${variant.directive} Additional designer note: ${revisionNote}`
            : variant.directive
          : revisionNote;
        const mergedNote = [
          candidateNote,
          directiveText && "The following garment controls take priority over conflicting candidate or revision directions.",
          directiveText.replace(/\.$/, ""),
        ].filter(Boolean).join("\n");
        const { group, specRole, storyCode, focusLabel, prompt, summary } =
          buildApprovalPrompt(garment, presetId, mergedNote, locale);
        const generated = await runOneGeneration(prompt, specRole);
        const sha256 = createHash("sha256")
          .update(generated.buffer)
          .digest("hex");
        const shortHash = sha256.slice(0, 10);
        const createdAt = Date.now() + idx;
        const variantLabel = String(variant?.variantLabel ?? "")
          .toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24);
        const safeId = [createdAt, presetId, variantLabel, shortHash].filter(Boolean).join("-");

        const customSlotTitle =
          typeof body.slotTitle === "string" && body.slotTitle.trim()
            ? body.slotTitle.trim()
            : undefined;
        const customSlotTitleEn =
          typeof body.slotTitleEn === "string" && body.slotTitleEn.trim()
            ? body.slotTitleEn.trim()
            : undefined;
        const dataUrl = `data:${generated.mime};base64,${generated.b64}`;
        return { buffer: generated.buffer, ext: generated.ext, artifact: {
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
          appliedControls,
          createdAt,
        } };
      }),
    );

    await mkdir(TMP_GENERATED_DIR, { recursive: true }).catch(() => {});
    await Promise.all(candidates.map(({ buffer, ext, artifact }) =>
      writeFile(join(TMP_GENERATED_DIR, artifact.id + ext), buffer).catch(() => {}),
    ));
    const artifacts = candidates.map(({ artifact }) => artifact);
    return reply(200, { ...artifacts[0], candidates: artifacts });
  } catch (error) {
    return reply(500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
