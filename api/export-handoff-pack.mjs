import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TMP_HANDOFFS_DIR,
  readJsonBody,
  resolveLocalImageBuffer,
  resolveRequestLocale,
  setCors,
} from "../server/core.mjs";
import {
  buildOfflineGalleryHtml,
  buildWorkerBriefMarkdown,
  buildZeroContextSpecs,
  buildZipBuffer,
  sha256Hex,
} from "../server/handoff.mjs";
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

    const pushImage = async (source, role, label, baseFilename) => {
      const resolved = await resolveLocalImageBuffer(source);
      if (!resolved) return false;
      const hash = sha256Hex(resolved.buffer);
      if (seenHashes.has(hash)) return false;
      seenHashes.add(hash);
      const path = `images/${baseFilename}${resolved.ext}`;
      imageEntries.push({
        path,
        role,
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
      isEn ? "Front Reference" : "正面参考图（Front Reference）",
      "01_reference_front",
    );
    await pushImage(
      body.backImageDataUrl || garment.backImage,
      "back_reference",
      isEn ? "Back Reference" : "背面参考图（Back Reference）",
      "02_reference_back",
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

    let artIdx = 4;
    for (const art of galleryList) {
      if (!art?.imageUrl) continue;
      const tag = String(art.storyCode || "VISUAL").replace(/[^a-zA-Z0-9_-]/g, "");
      const statusTag = isEn
        ? art.status === "approved"
          ? "Approved"
          : "Pending Preview"
        : art.status === "approved"
          ? "人工已签核"
          : "待签核预览";
      const added = await pushImage(
        art.imageUrl,
        art.status === "approved"
          ? "approved_key_part_visual"
          : "generated_visual_preview",
        isEn
          ? `${art.storyCode || ""} ${art.focusLabel || "Key-Part Render"} (${statusTag})`.trim()
          : `${art.storyCode || ""} ${art.focusLabel || "关键部件效果图"}（${statusTag}）`.trim(),
        `${String(artIdx).padStart(2, "0")}_visual_${tag}`,
      );
      if (added) artIdx++;
    }

    if (imageEntries.length === 0) {
      return reply(400, {
        error: isEn
          ? "No garment images available to package."
          : "暂无可打包的成衣参考图。",
      });
    }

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

    const manifest = {
      schema: "ZeroContextGarmentHandoff/1.0",
      locale,
      packId,
      createdAt: new Date(createdAt).toISOString(),
      garmentTitle: garment.title || "Untitled Garment",
      humanApproved: Boolean(garment.humanApproved),
      verifiedBy: evaluation
        ? {
            model: evaluation.model,
            endpoint: evaluation.endpoint || "v1/decisions",
            visionAttachedCount: evaluation.visionAttachedCount ?? 0,
            overallReady: evaluation.overallReady ?? 0,
            gates: evaluation.gates || {},
            visualSignals: evaluation.visualSignals || null,
          }
        : null,
      plainLanguageSpecs: Object.fromEntries(buildZeroContextSpecs(garment, locale)),
      images: imageEntries.map(({ buffer: _b, ...rest }) => rest),
    };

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

    const zipEntries = [
      ...imageEntries.map((img) => ({ name: img.path, data: img.buffer })),
      { name: "WORKER_BRIEF.md", data: Buffer.from(workerBriefMd, "utf8") },
      {
        name: "manifest.json",
        data: Buffer.from(JSON.stringify(manifest, null, 2), "utf8"),
      },
      { name: "gallery.html", data: Buffer.from(zipGalleryHtml, "utf8") },
    ];
    const zipBuffer = buildZipBuffer(zipEntries);

    const packDir = join(TMP_HANDOFFS_DIR, packId);
    await mkdir(packDir, { recursive: true });
    await Promise.all([
      writeFile(join(packDir, "handoff.zip"), zipBuffer),
      writeFile(join(packDir, "gallery.html"), liveGalleryHtml, "utf8"),
      writeFile(
        join(packDir, "manifest.json"),
        JSON.stringify(manifest, null, 2),
        "utf8",
      ),
      writeFile(join(packDir, "WORKER_BRIEF.md"), workerBriefMd, "utf8"),
    ]);

    return reply(200, {
      packId,
      locale,
      garmentTitle: garment.title || "Untitled Garment",
      imageCount: imageEntries.length,
      zipUrl: `/api/handoff/${packId}/download.zip`,
      galleryUrl: `/api/handoff/${packId}/gallery`,
      manifestUrl: `/api/handoff/${packId}/manifest.json`,
      zipBytes: zipBuffer.length,
      zipBase64: zipBuffer.length <= 3_500_000 ? zipBuffer.toString("base64") : undefined,
      galleryHtml: zipGalleryHtml.length <= 3_500_000 ? zipGalleryHtml : undefined,
      files: imageEntries.map(({ buffer: _b, mime: _m, ...rest }) => rest),
      createdAt,
    });
  } catch (error) {
    return reply(500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
