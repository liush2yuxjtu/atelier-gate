import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { TMP_HANDOFFS_DIR, setCors } from "../server/core.mjs";
import { GALLERY_CSP } from "../server/handoff.mjs";
import { readHandoffAssetFromStore } from "../server/handoffStore.mjs";

function parsePackAndAsset(req) {
  const query = req.query || {};
  if (typeof query.packId === "string" && query.packId.length > 0) {
    return {
      packId: query.packId,
      asset:
        typeof query.asset === "string" && query.asset.length > 0
          ? query.asset
          : "gallery",
    };
  }
  const slug = Array.isArray(query.slug)
    ? query.slug
    : typeof query.slug === "string"
      ? query.slug.split("/")
      : [];
  return {
    packId: slug[0] || "",
    asset: slug[1] || "gallery",
  };
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    return res.status(405).send("Method not allowed");
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  const { packId, asset } = parsePackAndAsset(req);

  if (!/^[a-zA-Z0-9_-]+$/.test(packId)) {
    return res.status(400).send("Invalid handoff pack id");
  }
  if (asset !== "download.zip" && asset !== "gallery") {
    return res.status(404).send("Handoff asset not found");
  }

  const filename = asset === "download.zip" ? "handoff.zip" : "gallery.html";
  const packDir = join(TMP_HANDOFFS_DIR, packId);
  let buf = null;
  try {
    buf = await readFile(join(packDir, filename));
  } catch {
    buf = await readHandoffAssetFromStore(packId, asset);
  }

  if (!buf) {
    return res.status(404).send("Handoff pack expired or not found");
  }

  if (asset === "download.zip") {
    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${packId}-handoff-pack.zip"`,
    );
    return res.status(200).send(buf);
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", GALLERY_CSP);
  return res.status(200).send(buf);
}
