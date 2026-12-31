import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import {
  APPROVAL_PRESETS,
  TMP_HANDOFFS_DIR,
  readJsonBody,
  resolveLocalImageBuffer,
  resolveRequestLocale,
  setCors,
} from "../server/core.mjs";
import { identifyRasterImage, readBundledTechnicalFlat, resolveReferenceImages } from "../server/images.mjs";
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
import { buildDesignIntentArtifacts, buildIntentBrief, recomputeDesignIntent } from "../server/intent-handoff.mjs";
import { saveHandoffPackToStore } from "../server/handoffStore.mjs";
import { recordServerTelemetry, requestTelemetryIdentity } from "../server/telemetry.mjs";

const DELIVERY_SLOT_ORDER = ["front", "back", "fabric", "tryon", "detail"];
const TRYON_ARTIFACT_PREFIX = "/api/tryon-artifact?";

function verifyDeliverySlots(rawLedger, graphLineage) {
  if (rawLedger === undefined) return null;
  const liveNodeIds = graphLineage ? new Set(graphLineage.liveNodeIds) : null;
  return new Map(DELIVERY_SLOT_ORDER.map((slotId) => {
    const raw = rawLedger.find((entry) => entry?.slotId === slotId);
    const sourceIds = Array.isArray(raw?.sourceNodeIds) ? raw.sourceNodeIds : [];
    const sourceNodeIds = [...new Set(sourceIds.filter((id) =>
      typeof id === "string" && id.length > 0 && (!liveNodeIds || liveNodeIds.has(id))
    ))];
    const wired = sourceNodeIds.length > 0 && raw?.wired !== false;
    return [slotId, { slotId, sourceNodeIds, wired, assetUrl: raw?.assetUrl }];
  }));
}

async function readDeliveryRaster(root, relativePath) {
  try {
    const directory = await realpath(root);
    const path = join(directory, relativePath);
    if (!path.startsWith(directory + sep) || await realpath(path) !== path || !(await stat(path)).isFile()) {
      return null;
    }
    const buffer = await readFile(path);
    const image = identifyRasterImage(buffer);
    return image ? { buffer, ...image } : null;
  } catch {
    return null;
  }
}

async function resolveFabricImage(source) {
  const image = await resolveLocalImageBuffer(source);
  if (image || typeof source !== "string") return image;
  const asset = /^\/?(?:app\/)?data\/fabric-compare\/((?:[\w-]+\/)*[\w-]+\.(?:png|jpe?g|webp))$/.exec(source);
  const selection = /^([\w-]+\/(?:front|back|side|fit|pressure))$/.exec(source);
  let relativePath;
  if (asset?.[0] === source) relativePath = asset[1];
  else if (selection?.[0] === source) relativePath = `${selection[1]}.webp`;
  else return null;
  return await readDeliveryRaster("dist/app/data/fabric-compare", relativePath) ??
    await readDeliveryRaster("public/data/fabric-compare", relativePath);
}

async function resolveTryOnImage(source) {
  const image = await resolveLocalImageBuffer(source);
  if (image || process.env.VERCEL === "1" || typeof source !== "string" ||
      !source.startsWith(TRYON_ARTIFACT_PREFIX)) return image;
  const query = new URLSearchParams(source.slice(TRYON_ARTIFACT_PREFIX.length));
  const id = query.get("id") ?? "";
  const file = query.get("file") ?? "";
  const safeId = /^[\w-]{4,64}$/.exec(id);
  const safeFile = /^[\w-]+(?:\.[\w-]+)*\.(?:png|jpe?g|webp)$/.exec(file);
  if (safeId?.[0] !== id || safeFile?.[0] !== file) return null;
  return readDeliveryRaster("/tmp/atelier-tryon-jobs", join(id, file));
}

export default async function handler(
  req,
  res,
  { allowLocalPaths = false, designIntentBuilder, intentDrawingRenderer } = {},
) {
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
    if (body.deliveryLedger !== undefined && !Array.isArray(body.deliveryLedger)) {
      return reply(400, { error: "Expected deliveryLedger to be an array" });
    }
    const hasDesignIntent = body.garment.designIntent !== undefined && body.garment.designIntent !== null;
    if (hasDesignIntent && (typeof body.garment.designIntent !== "object" || Array.isArray(body.garment.designIntent))) {
      return reply(400, { error: "Expected garment.designIntent to be an object" });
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
    const deliverySlots = verifyDeliverySlots(body.deliveryLedger, graphLineage);
    const packedSlots = new Map();
    const canPackSlot = (slotId) =>
      !deliverySlots || (deliverySlots.get(slotId).wired && !packedSlots.has(slotId));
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
    const frontSource = body.frontImageDataUrl || (deliverySlots && canPackSlot("front") && deliverySlots.get("front").assetUrl) || garment.frontImage;
    const backSource = body.backImageDataUrl || (deliverySlots && canPackSlot("back") && deliverySlots.get("back").assetUrl) || garment.backImage;
    const { front, back } = await resolveReferenceImages({frontImageDataUrl:frontSource, backImageDataUrl:backSource}, garment);
    if (!draft && (!front || !back || garment.viewsConfirmed !== true)) {
      return reply(409, {
        error: isEn ? "Final handoff requires two distinct confirmed reference views." : "定稿交付需要两张不同的已确认正背参考图。",
      });
    }
    let intentReport = null;
    if (hasDesignIntent) {
      const garmentForIntent = {
        ...garment,
        frontImage: front && canPackSlot("front") ? frontSource : undefined,
        backImage: back && canPackSlot("back") ? backSource : undefined,
      };
      intentReport = await recomputeDesignIntent(garmentForIntent, locale, {
        buildDesignIntent: designIntentBuilder,
      });
      if (!draft && !intentReport.canIssueFinal) {
        return reply(409, {
          error: isEn
            ? "Final handoff requires all design intent items to be confirmed and locked."
            : "定稿交付需要确认并锁定全部设计意图缺口与尺寸项。",
          designIntent: {
            pending: intentReport.pending,
            unresolved: intentReport.unresolved,
            ready: intentReport.ready,
            locked: intentReport.locked,
            unconfirmedIds: intentReport.unconfirmedIds,
          },
        });
      }
    }
    const createdAt = Date.now();
    const safeSlug =
      String(garment.id || "garment")
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 32) || "garment";

    const imageEntries = [];
    const seenHashes = new Set();

    const pushImage = (slotId, resolved, role, label, baseFilename, specRole) => {
      if (!resolved || !canPackSlot(slotId)) return false;
      const hash = sha256Hex(resolved.buffer);
      if (!deliverySlots) {
        if (seenHashes.has(hash)) return false;
        seenHashes.add(hash);
      }
      const entry = {
        path: `images/${baseFilename}${resolved.ext}`,
        role,
        specRole,
        label,
        mime: resolved.mime,
        trustedTechnicalFlat: resolved.trustedTechnicalFlat,
        bytes: resolved.buffer.length,
        sha256: hash,
        buffer: resolved.buffer,
      };
      imageEntries.push(entry);
      if (deliverySlots) packedSlots.set(slotId, entry);
      return true;
    };

    pushImage(
      "front",
      front,
      "front_reference",
      isEn ? "Front Reference" : "正面设计图",
      "01_reference_front",
      "reference",
    );
    pushImage(
      "back",
      back,
      "back_reference",
      garment.backImageSource === "ai_generated" ? (isEn ? "Generated back design" : "背面生成方案")
        : isEn ? "Back Reference" : "背面设计图",
      "02_reference_back",
      "reference",
    );
    if (deliverySlots && canPackSlot("fabric")) {
      const fabric = await resolveFabricImage(body.slotAssets?.fabricImageUrl) ??
        await resolveFabricImage(deliverySlots.get("fabric").assetUrl);
      pushImage(
        "fabric", fabric, "fabric_drape", isEn ? "Fabric Drape" : "面料垂坠", "03_fabric_drape", "reference",
      );
    }
    const addDesignDetailSketch = async () => {
      if (!canPackSlot("detail") || !garment.technicalSvg) return;
      const detailSketch = await resolveLocalImageBuffer(garment.technicalSvg);
      pushImage(
        "detail",
        detailSketch ?? await readBundledTechnicalFlat(garment.technicalSvg),
        "design_detail",
        isEn
          ? "Garment Silhouette & Detail Sketch"
          : "款式廓形与细节参考图",
        deliverySlots ? "04_design_detail" : "03_design_detail",
        "reference",
      );
    };
    if (deliverySlots && canPackSlot("tryon")) {
      const tryon = await resolveTryOnImage(body.slotAssets?.tryonImageUrl) ??
        await resolveTryOnImage(deliverySlots.get("tryon").assetUrl);
      pushImage(
        "tryon", tryon, "tryon_look", isEn ? "Try-On Look" : "上身试穿", "05_tryon_look", "different_angle",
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
    const detailAsset = deliverySlots?.get("detail").assetUrl;
    const preferredDetail = detailAsset && galleryList.find((art) => art.imageUrl === detailAsset);
    if (preferredDetail) {
      galleryList.splice(galleryList.indexOf(preferredDetail), 1);
      galleryList.unshift(preferredDetail);
    } else {
      await addDesignDetailSketch();
    }

    let zoomIdx = 1;
    let angleIdx = 1;
    for (const art of galleryList) {
      if (!canPackSlot("detail")) break;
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
        "detail",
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
    if (preferredDetail) await addDesignDetailSketch();

    const localChecks = garment.garmentSpec?.localChecks;
    for (const [idx, check] of (Array.isArray(localChecks) ? localChecks : []).entries()) {
      if (!canPackSlot("detail")) break;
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
      const entry = {
        path: `images/local_check_${idx}_${safeZone}.png`,
        role: "local_check",
        specRole: "local_check",
        localCheckIndex: idx,
        label: zoneLabel,
        mime: receipt.mime,
        bytes: receipt.buffer.length,
        sha256,
        buffer: receipt.buffer,
      };
      imageEntries.push(entry);
      if (deliverySlots) packedSlots.set("detail", entry);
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
      hasFront: imageEntries.some((img) => img.role === "front_reference"),
      hasBack: imageEntries.some((img) => img.role === "back_reference"),
      locale,
    });

    const workerBriefMd = intentReport ? buildIntentBrief(garment,intentReport,draft) : buildWorkerBriefMarkdown({
      packId,
      garment,
      imageEntries,
      evaluation,
      workOrder,
      createdAt,
      locale,
    });

    const intentArtifacts = intentReport
      ? await buildDesignIntentArtifacts({
          packId,
          garment,
          report: intentReport,
          imageEntries,
          createdAt,
          draft,
          intentDrawing: intentDrawingRenderer,
        })
      : null;
    const intentViews = intentArtifacts
      ? { designerHref: "designer.html", sampleMakerHref: "sample-maker.html", pending:intentReport.pending }
      : null;

    const zipGalleryHtml = buildOfflineGalleryHtml({
      packId,
      garment,
      imageEntries,
      workerBriefMd,
      evaluation,
      zipDownloadHref: null,
      createdAt,
      locale,
      intentViews,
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
      intentViews,
    });

    // The image set includes receipt PNGs. The gallery and brief carry their verification details.
    const zipEntries = [
      ...imageEntries.map((img) => ({ name: img.path, data: img.buffer })),
      { name: "gallery.html", data: Buffer.from(zipGalleryHtml, "utf8") },
      { name: "WORKER_BRIEF.md", data: Buffer.from(workerBriefMd, "utf8") },
      ...(intentArtifacts
        ? [
            { name: "designer.html", data: Buffer.from(intentArtifacts.designerHtml, "utf8") },
            { name: "sample-maker.html", data: Buffer.from(intentArtifacts.sampleMakerHtml, "utf8") },
            { name: "design-intent.json", data: Buffer.from(intentArtifacts.designIntentJson, "utf8") },
          ]
        : []),
    ];
    const files = imageEntries.map(({ buffer: _b, mime: _m, trustedTechnicalFlat: _t, ...rest }) => rest);
    const handoffFormat = "design_spec_image_set";
    const handoffAudience = ["designer", "sample_maker"];
    const mode = draft ? "draft" : "final";
    const deliveryLedger = deliverySlots && [...deliverySlots.values()].map(({ slotId, sourceNodeIds, wired }) => {
      const entry = packedSlots.get(slotId);
      return {
        slotId,
        sourceNodeIds,
        wired,
        includedInZip: Boolean(entry),
        status: entry ? "ready" : wired ? "missing_asset" : "unwired",
        zipPath: entry?.path ?? null,
        sha256: entry?.sha256 ?? null,
        bytes: entry?.bytes ?? 0,
      };
    });
    const lineageFields = {
      ...(graphLineage ? { graphLineage } : {}),
      ...(deliveryLedger ? { deliveryLedger } : {}),
    };
    if (graphLineage || deliveryLedger) {
      const manifest = { packId, handoffFormat, handoffAudience, mode, files, createdAt, ...lineageFields };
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
      if (intentArtifacts) {
        await writeFile(join(pendingDir, "designer.html"), intentArtifacts.designerHtml, "utf8");
        await writeFile(join(pendingDir, "sample-maker.html"), intentArtifacts.sampleMakerHtml, "utf8");
        await writeFile(join(pendingDir, "design-intent.json"), intentArtifacts.designIntentJson, "utf8");
      }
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
      handoffAudience,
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
      ...(intentArtifacts ? { designIntent: intentArtifacts.summary } : {}),
      ...lineageFields,
    });
  } catch (error) {
    return reply(500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
