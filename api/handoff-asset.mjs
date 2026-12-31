import { inflateRawSync } from "node:zlib";
import { INTENT_VIEW_CSP } from "../server/intent-handoff.mjs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { TMP_HANDOFFS_DIR, setCors } from "../server/core.mjs";
import { GALLERY_CSP } from "../server/handoff.mjs";
import { readHandoffAssetFromStore } from "../server/handoffStore.mjs";

const rolePages = new Set(["designer.html","sample-maker.html"]);

// The persistent store holds the whole pack. Only read our own fixed-name pages
// from buildZipBuffer archives, without extracting any filesystem paths.
export function readRolePage(zip, asset) {
  if (!rolePages.has(asset) || !Buffer.isBuffer(zip)) return null;
  let pos = 0;
  while (pos + 30 <= zip.length && zip.readUInt32LE(pos) === 0x04034b50) {
    const nameEnd = pos + 30 + zip.readUInt16LE(pos + 26);
    const start = nameEnd + zip.readUInt16LE(pos + 28);
    const end = start + zip.readUInt32LE(pos + 18);
    if (end > zip.length) return null;
    if (zip.toString("utf8",pos+30,nameEnd) === asset) {
      if (zip.readUInt16LE(pos+8) !== 8) return null;
      try { return inflateRawSync(zip.subarray(start,end), {maxOutputLength:64*1024*1024}); }
      catch { return null; }
    }
    pos = end;
  }
  return null;
}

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
  const { packId, asset: requested } = parsePackAndAsset(req);
  const asset = requested === "gallery.html" ? "gallery" : requested;

  if (!/^[a-zA-Z0-9_-]+$/.test(packId)) {
    return res.status(400).send("Invalid handoff pack id");
  }
  const rolePage = rolePages.has(asset);
  if (!rolePage && asset !== "download.zip" && asset !== "gallery") {
    return res.status(404).send("Handoff asset not found");
  }

  const filename = rolePage ? asset : asset === "download.zip" ? "handoff.zip" : "gallery.html";
  const packDir = join(TMP_HANDOFFS_DIR, packId);
  let buf = null;
  try {
    buf = await readFile(join(packDir, filename));
  } catch {
    buf = rolePage
      ? readRolePage(await readHandoffAssetFromStore(packId, "download.zip"), asset)
      : await readHandoffAssetFromStore(packId, asset);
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
  res.setHeader("Content-Security-Policy", rolePage ? INTENT_VIEW_CSP : GALLERY_CSP);
  return res.status(200).send(buf);
}
