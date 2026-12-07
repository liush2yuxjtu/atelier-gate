import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { TMP_HANDOFFS_DIR, setCors } from "../../server/core.mjs";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  const slug = Array.isArray(req.query.slug)
    ? req.query.slug
    : typeof req.query.slug === "string"
      ? req.query.slug.split("/")
      : [];
  const packId = slug[0] || "";
  const asset = slug[1] || "gallery";

  if (!/^[a-zA-Z0-9_-]+$/.test(packId)) {
    return res.status(400).send("Invalid handoff pack id");
  }
  const packDir = join(TMP_HANDOFFS_DIR, packId);
  try {
    if (asset === "download.zip") {
      const buf = await readFile(join(packDir, "handoff.zip"));
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${packId}-handoff-pack.zip"`,
      );
      return res.status(200).send(buf);
    }
    if (asset === "manifest.json") {
      const buf = await readFile(join(packDir, "manifest.json"));
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(200).send(buf);
    }
    if (asset === "gallery") {
      const buf = await readFile(join(packDir, "gallery.html"));
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(200).send(buf);
    }
    return res.status(404).send("Handoff asset not found");
  } catch {
    return res.status(404).send("Handoff pack expired or not found");
  }
}
