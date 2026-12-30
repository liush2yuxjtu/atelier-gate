import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  APPROVAL_PRESETS,
  TMP_HANDOFFS_DIR,
  readJsonBody,
  resolveLocalImageBuffer,
  resolveRequestLocale,
  setCors,
} from "../server/core.mjs";
import { readBundledTechnicalFlat, resolveReferenceImages } from "../server/images.mjs";
import { hasLockedV2Measurements, hasReadyV2Fabric } from "../shared/garment-spec.mjs";
import { verifyGraphLineagePayload } from "../shared/graph-lineage.mjs";
import { buildPatternWorkOrder } from "../shared/module01-clarifier.mjs";
import { areAllGatesPassed } from "../server/machines/gateRoutingMachine.mjs";
import {
  buildOfflineGalleryHtml,
  buildWorkerBriefMarkdown,
  buildZipBuffer,
  localCheckZoneLabel,
  readLocalCheckPng,
  sha256Hex,
} from "../server/handoff.mjs";
import { saveHandoffPackToStore } from "../server/handoffStore.mjs";
import { recordServerTelemetry, requestTelemetryIdentity } from "../server/telemetry.mjs";

export default async function handler(req, res, { allowLocalPaths = false } = {}) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const started = performance.now();
  const identity = requestTelemetryIdentity(req);
  let projectId;
  const reply = async (status, payload) => {
    await recordServerTelemetry({
      ...identity,
      eventName: status === 200 ? "handoff_pack_exported" : "handoff_export_failed",
      presetId: projectId,
      projectId,
      latencyMs: Math.round(performance.now() - started),
      properties: { statusCode: status },
    });
    return res.status(status).json(payload);
  };

  try {
    const body = await readJsonBody(req);
    const locale = resolveRequestLocale(req, body, "zh-CN");
    const isEn = locale === "en";
    if (!body?.garment || typeof body.garment !== "object" || Array.isArray(body.garment)) {
      return reply(400, { error: "Expected a garment object" });
    }
    if (body.mode !== undefined && body.mode !== "draft" && body.mode !== "final") {
      return reply(400, { error: "Unknown handoff mode" });
    }
    const draft = body.mode === "draft";
    const garment = { ...body.garment, humanApproved: !draft && body.garment.humanApproved === true };
    projectId = garment.id;
    const lineageCheck = verifyGraphLineagePayload(body.graphLineage);
    if (lineageCheck.provided && !lineageCheck.valid) {
      return reply(409, {
        error: isEn
          ? "Export requires at least one valid input photo wired to the image-set."
          : "导出前需要将至少一张有效输入图连接到图集。",
        graphLineage: lineageCheck.lineage,
      });
    }
    const { lineage: graphLineage } = lineageCheck;
    const evaluation = body.evaluation || null;
    if (!draft && (!garment.humanApproved || !areAllGatesPassed(evaluation?.gates))) {
      return reply(409, {
        error: isEn ? "Final handoff requires designer approval and all eight gates." : "定稿交付需要设计师确认并通过全部八道门。",
      });
    }
    if (!draft && garment.garmentSpec !== undefined &&
      (!hasReadyV2Fabric(garment.garmentSpec) || !hasLockedV2Measurements(garment.garmentSpec))) {
      return reply(409, {
        error: isEn ? "Confirm the fabric, complete the structure and lock the measurements." : "请确认面料与结构并锁定尺寸。",
      });
    }
    const { front, back } = await resolveReferenceImages(body, garment);
    if (!draft && (!front || !back || garment.viewsConfirmed !== true)) {
      return reply(409, {
        error: isEn ? "Final handoff requires two distinct confirmed reference views." : "定稿交付需要两张不同的已确认正背参考图。",
      });
    }
    const createdAt = Date.now();
    const safeSlug =
      String(garment.id || "garment")
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 32) || "garment";

    const imageEntries = [];
    const seenHashes = new Set();

    const pushImage = (resolved, role, label, baseFilename, specRole = "reference") => {
      if (!resolved) return false;
      const hash = sha256Hex(resolved.buffer);
      if (seenHashes.has(hash)) return false;
      seenHashes.add(hash);
      const path = `images/${baseFilename}${resolved.ext}`;
      imageEntries.push({
        path,
        role,
        specRole,
        label,
        mime: resolved.mime,
        trustedTechnicalFlat: resolved.trustedTechnicalFlat,
        bytes: resolved.buffer.length,
        sha256: hash,
        buffer: resolved.buffer,
      });
      return true;
    };

    pushImage(
      front,
      "front_reference",
      isEn ? "Front Reference" : "正面设计图",
      "01_reference_front",
      "reference",
    );
    pushImage(
      back,
      "back_reference",
      isEn ? "Back Reference" : "背面设计图",
      "02_reference_back",
      "reference",
    );
    if (body.dxfImageDataUrl || garment.technicalSvg) {
      const technicalFlat = await resolveLocalImageBuffer(body.dxfImageDataUrl || garment.technicalSvg);
      pushImage(
        technicalFlat ?? await readBundledTechnicalFlat(garment.technicalSvg),
        "technical_flat",
        body.dxfImageDataUrl
          ? isEn
            ? `Uploaded DXF 2D Pattern (${garment.dxfName || "pattern.dxf"})`
            : `上传 DXF 2D 纸样渲染（${garment.dxfName || "pattern.dxf"}）`
          : isEn
            ? "Technical Flat / 2D Pattern Reference"
            : "款式线稿 / 2D 裁片参考（Technical Flat）",
        "03_technical_flat",
        "reference",
      );
    }

    const galleryByPreset = new Map();
    const rawGallery = Array.isArray(garment.approvalGallery)
      ? garment.approvalGallery
      : [];
    for (const art of [...rawGallery, garment.approvalArtifact]) {
      if (!art?.imageUrl || (art.status !== "approved" && !(draft && art.status === "pending"))) continue;
      const key = art.presetId || art.storyCode || art.id || "image-" + galleryByPreset.size;
      if (art.status === "approved" || !galleryByPreset.has(key)) galleryByPreset.set(key, art);
    }
    const galleryList = Array.from(galleryByPreset.values());

    let zoomIdx = 1;
    let angleIdx = 1;
    for (const art of galleryList) {
      if (!art?.imageUrl) continue;
      const presetMeta = Object.hasOwn(APPROVAL_PRESETS, art.presetId) ? APPROVAL_PRESETS[art.presetId] : null;
      const specRole =
        (["zoom_in", "different_angle"].includes(art.specRole) ? art.specRole : null) ||
        presetMeta?.specRole ||
        (art.group === "part_macro" ? "zoom_in" : "different_angle");
      const tag = String(art.storyCode || "SPEC").replace(/[^a-zA-Z0-9_-]/g, "");
      const variantSuffix = art.variantLabel
        ? `_${String(art.variantLabel).replace(/[^a-zA-Z0-9_-]/g, "")}`
        : "";
      const rolePrefix = isEn
        ? specRole === "zoom_in"
          ? "Zoom-In Detail"
          : "Different Angle"
        : specRole === "zoom_in"
          ? "局部放大特写"
          : "不同视角 / 去遮挡";
      const optionTitle = isEn
        ? art.optionTitleEn || art.focusLabel || presetMeta?.labelEn || "Selected Render"
        : art.optionTitle || art.focusLabel || presetMeta?.label || "选定效果图";
      const statusTag = isEn
        ? art.status === "approved"
          ? "Chosen by Designer"
          : "Candidate Preview"
        : art.status === "approved"
          ? "设计师已选定"
          : "待选候选图";
      const baseFilename =
        specRole === "zoom_in"
          ? `zoom_${String(zoomIdx).padStart(2, "0")}_${tag}${variantSuffix}`
          : `angle_${String(angleIdx).padStart(2, "0")}_${tag}${variantSuffix}`;
      const added = pushImage(
        await resolveLocalImageBuffer(art.imageUrl),
        specRole === "zoom_in" ? "spec_zoom_in" : "spec_different_angle",
        `${rolePrefix} · ${optionTitle} (${statusTag})`,
        baseFilename,
        specRole,
      );
      if (added) {
        if (specRole === "zoom_in") zoomIdx++;
        else angleIdx++;
      }
    }

    const localChecks = garment.garmentSpec?.localChecks;
    for (const [idx, check] of (Array.isArray(localChecks) ? localChecks : []).entries()) {
      if (!check || typeof check !== "object" || Array.isArray(check)) continue;
      const inline = typeof check.receiptImageDataUrl === "string" && check.receiptImageDataUrl.startsWith("data:image/png;")
        ? await resolveLocalImageBuffer(check.receiptImageDataUrl)
        : null;
      const receipt = inline ?? (allowLocalPaths && await readLocalCheckPng(check.receiptPath));
      if (!receipt) continue;

      const sha256 = sha256Hex(receipt.buffer);
      const zoneLabel = localCheckZoneLabel(check.zone, isEn);
      if (check.receiptSha256 && String(check.receiptSha256).toLowerCase() !== sha256) {
        return reply(409, { error: isEn
          ? `Local 3D receipt SHA-256 mismatch for ${zoneLabel}.`
          : `${zoneLabel}的局部 3D 回执 SHA-256 不匹配。` });
      }
      const safeZone = String(check.zone ?? "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48) || "zone";
      imageEntries.push({
        path: `images/local_check_${idx}_${safeZone}.png`,
        role: "local_check",
        specRole: "local_check",
        localCheckIndex: idx,
        label: zoneLabel,
        mime: receipt.mime,
        bytes: receipt.buffer.length,
        sha256,
        buffer: receipt.buffer,
      });
    }

    if (imageEntries.length === 0) {
      return reply(400, {
        error: isEn
          ? "No garment images available to package."
          : "暂无可打包的成衣参考图。",
      });
    }

    const zoomInCount = imageEntries.filter((img) => img.specRole === "zoom_in").length;
    const differentAngleCount = imageEntries.filter(
      (img) => img.specRole === "different_angle",
    ).length;

    const packId = [safeSlug, createdAt, randomUUID()].join("-");

    const workOrder = buildPatternWorkOrder(garment, {
      gates: evaluation?.gates,
      hasFront: Boolean(front),
      hasBack: Boolean(back),
      locale,
    });

    const workerBriefMd = buildWorkerBriefMarkdown({
      packId,
      garment,
      imageEntries,
      evaluation,
      workOrder,
      createdAt,
      locale,
    });

    const zipGalleryHtml = buildOfflineGalleryHtml({
      packId,
      garment,
      imageEntries,
      workerBriefMd,
      evaluation,
      zipDownloadHref: null,
      createdAt,
      locale,
    });
    const liveGalleryHtml = buildOfflineGalleryHtml({
      packId,
      garment,
      imageEntries,
      workerBriefMd,
      evaluation,
      zipDownloadHref: `/api/handoff/${packId}/download.zip`,
      createdAt,
      locale,
    });

    // The image set includes receipt PNGs. The gallery and brief carry their verification details.
    const zipEntries = [
      ...imageEntries.map((img) => ({ name: img.path, data: img.buffer })),
      { name: "gallery.html", data: Buffer.from(zipGalleryHtml, "utf8") },
      { name: "WORKER_BRIEF.md", data: Buffer.from(workerBriefMd, "utf8") },
    ];
    const files = imageEntries.map(({ buffer: _b, mime: _m, trustedTechnicalFlat: _t, ...rest }) => rest);
    const handoffFormat = "design_spec_image_set";
    const mode = draft ? "draft" : "final";
    if (graphLineage) {
      const manifest = { packId, handoffFormat, mode, files, createdAt, graphLineage };
      zipEntries.push({
        name: "manifest.json",
        data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8"),
      });
    }
    const zipBuffer = buildZipBuffer(zipEntries);

    await mkdir(TMP_HANDOFFS_DIR, { recursive: true });
    const pendingDir = await mkdtemp(join(TMP_HANDOFFS_DIR, ".pending-"));
    try {
      await writeFile(join(pendingDir, "handoff.zip"), zipBuffer);
      await writeFile(join(pendingDir, "gallery.html"), liveGalleryHtml, "utf8");
      await writeFile(join(pendingDir, "WORKER_BRIEF.md"), workerBriefMd, "utf8");
      await rename(pendingDir, join(TMP_HANDOFFS_DIR, packId));
    } catch (error) {
      await rm(pendingDir, { recursive: true, force: true });
      throw error;
    }
    const persisted = await saveHandoffPackToStore({ packId, zipBuffer, galleryHtml: liveGalleryHtml });

    const inlineCapBytes = persisted ? 2_200_000 : 3_500_000;
    const includeInline = zipBuffer.length + zipGalleryHtml.length <= inlineCapBytes;

    return reply(200, {
      packId,
      locale,
      garmentSpec: garment.garmentSpec?.schemaVersion === 2 ? garment.garmentSpec : undefined,
      garmentTitle: garment.title || "Untitled Garment",
      handoffFormat,
      mode,
      imageCount: imageEntries.length,
      zoomInCount,
      differentAngleCount,
      zipUrl: `/api/handoff/${packId}/download.zip`,
      galleryUrl: `/api/handoff/${packId}/gallery`,
      zipBytes: zipBuffer.length,
      zipBase64: includeInline ? zipBuffer.toString("base64") : undefined,
      galleryHtml: includeInline ? zipGalleryHtml : undefined,
      workOrder,
      persisted,
      files,
      createdAt,
      ...(graphLineage ? { graphLineage } : {}),
    });
  } catch (error) {
    return reply(500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
