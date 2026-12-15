import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  APPROVAL_PRESETS,
  TMP_HANDOFFS_DIR,
  readJsonBody,
  resolveLocalImageBuffer,
  resolveRequestLocale,
  setCors,
} from "../server/core.mjs";
import {
  buildOfflineGalleryHtml,
  buildWorkerBriefMarkdown,
  buildZipBuffer,
  sha256Hex,
} from "../server/handoff.mjs";
import { saveHandoffPackToStore } from "../server/handoffStore.mjs";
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
    const garment = body.garment || {};
    projectId = garment.id;
    const evaluation = body.evaluation || null;
    const createdAt = Date.now();
    const safeSlug =
      String(garment.id || "garment")
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 32) || "garment";

    const imageEntries = [];
    const seenHashes = new Set();

    const pushImage = async (source, role, label, baseFilename, specRole = "reference") => {
      const resolved = await resolveLocalImageBuffer(source);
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
        bytes: resolved.buffer.length,
        sha256: hash,
        buffer: resolved.buffer,
      });
      return true;
    };

    await pushImage(
      body.frontImageDataUrl || garment.frontImage,
      "front_reference",
      isEn ? "Front Reference (Customer-Verified)" : "正面设计图（客户已验证）",
      "01_reference_front",
      "reference",
    );
    await pushImage(
      body.backImageDataUrl || garment.backImage,
      "back_reference",
      isEn ? "Back Reference (Customer-Verified)" : "背面设计图（客户已验证）",
      "02_reference_back",
      "reference",
    );
    if (body.dxfImageDataUrl || garment.technicalSvg) {
      await pushImage(
        body.dxfImageDataUrl || garment.technicalSvg,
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
    for (const art of rawGallery) {
      if (!art?.imageUrl || art.status === "rejected") continue;
      const key = art.presetId || art.storyCode || art.id || `idx-${galleryByPreset.size}`;
      galleryByPreset.set(key, art);
    }
    if (
      garment.approvalArtifact?.imageUrl &&
      garment.approvalArtifact.status !== "rejected"
    ) {
      const art = garment.approvalArtifact;
      const key = art.presetId || art.storyCode || art.id || "latest";
      if (art.status === "approved" || !galleryByPreset.has(key)) {
        galleryByPreset.set(key, art);
      }
    }
    const galleryList = Array.from(galleryByPreset.values());

    let zoomIdx = 1;
    let angleIdx = 1;
    for (const art of galleryList) {
      if (!art?.imageUrl) continue;
      const presetMeta = art.presetId ? APPROVAL_PRESETS[art.presetId] : null;
      const specRole =
        art.specRole ||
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
      const added = await pushImage(
        art.imageUrl,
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

    const packHash = sha256Hex(
      Buffer.from(
        `${safeSlug}-${createdAt}-${imageEntries.map((i) => i.sha256).join(",")}`,
      ),
    ).slice(0, 8);
    const packId = `${safeSlug}-${createdAt}-${packHash}`;

    const workerBriefMd = buildWorkerBriefMarkdown({
      packId,
      garment,
      imageEntries,
      evaluation,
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

    // Image-Set-Only Handoff Pack: Reference + Chosen Zoom-In + Different-Angle Images (NO JSON spec file)
    const zipEntries = [
      ...imageEntries.map((img) => ({ name: img.path, data: img.buffer })),
      { name: "gallery.html", data: Buffer.from(zipGalleryHtml, "utf8") },
      { name: "WORKER_BRIEF.md", data: Buffer.from(workerBriefMd, "utf8") },
    ];
    const zipBuffer = buildZipBuffer(zipEntries);

    const packDir = join(TMP_HANDOFFS_DIR, packId);
    await mkdir(packDir, { recursive: true });
    const [persisted] = await Promise.all([
      saveHandoffPackToStore({
        packId,
        zipBuffer,
        galleryHtml: liveGalleryHtml,
      }),
      writeFile(join(packDir, "handoff.zip"), zipBuffer),
      writeFile(join(packDir, "gallery.html"), liveGalleryHtml, "utf8"),
      writeFile(join(packDir, "WORKER_BRIEF.md"), workerBriefMd, "utf8"),
    ]);

    const inlineCapBytes = persisted ? 2_200_000 : 3_500_000;
    const includeInline = zipBuffer.length + zipGalleryHtml.length <= inlineCapBytes;

    return reply(200, {
      packId,
      locale,
      garmentTitle: garment.title || "Untitled Garment",
      handoffFormat: "design_spec_image_set",
      imageCount: imageEntries.length,
      zoomInCount,
      differentAngleCount,
      zipUrl: `/api/handoff/${packId}/download.zip`,
      galleryUrl: `/api/handoff/${packId}/gallery`,
      zipBytes: zipBuffer.length,
      zipBase64: includeInline ? zipBuffer.toString("base64") : undefined,
      galleryHtml: includeInline ? zipGalleryHtml : undefined,
      persisted,
      files: imageEntries.map(({ buffer: _b, mime: _m, ...rest }) => rest),
      createdAt,
    });
  } catch (error) {
    return reply(500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
