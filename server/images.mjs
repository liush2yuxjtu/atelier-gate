import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";

const dataDir = process.env.ATELIER_GATE_DATA_DIR || "/tmp";
export const TMP_GENERATED_DIR = join(dataDir, "atelier-generated");
export const TMP_HANDOFFS_DIR = join(dataDir, "atelier-handoffs");
export const TMP_CODEX_AUTH_CACHE = join(dataDir, "pi-codex-oauth-cache.json");

const PNG_MAGIC = Buffer.from("89504e470d0a1a0a", "hex");
const PNG_END = Buffer.from("0000000049454e44ae426082", "hex");

function hasPngImageData(buffer) {
  let offset = 8;
  let imageData = false;
  while (offset + 12 <= buffer.length) {
    const size = buffer.readUInt32BE(offset);
    const type = buffer.toString("latin1", offset + 4, offset + 8);
    offset += size + 12;
    if (offset > buffer.length) return false;
    if (type === "IDAT" && size > 0) imageData = true;
    if (type === "IEND") return imageData && offset === buffer.length;
  }
  return false;
}

function hasJpegScan(buffer) {
  const end = buffer.length - 2;
  let offset = 2;
  let frame = false;
  while (offset + 3 < end) {
    if (buffer[offset++] !== 0xff) return false;
    while (buffer[offset] === 0xff) offset++;
    const marker = buffer[offset++];
    if (offset + 2 > end) return false;
    const size = buffer.readUInt16BE(offset);
    if (size < 2 || offset + size > end) return false;
    if (marker === 0xda) return frame && size >= 6 && offset + size < end;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      frame = size >= 8 && buffer.readUInt16BE(offset + 3) > 0 && buffer.readUInt16BE(offset + 5) > 0;
    }
    offset += size;
  }
  return false;
}

export function identifyRasterImage(buffer) {
  if (
    buffer.length >= 45 &&
    buffer.subarray(0, 8).equals(PNG_MAGIC) &&
    buffer.readUInt32BE(8) === 13 &&
    buffer.toString("latin1", 12, 16) === "IHDR" &&
    buffer.readUInt32BE(16) > 0 &&
    buffer.readUInt32BE(20) > 0 &&
    buffer.subarray(-12).equals(PNG_END) &&
    hasPngImageData(buffer)
  ) return { mime: "image/png", ext: ".png" };
  if (
    buffer.length >= 16 &&
    buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff &&
    buffer.at(-2) === 0xff && buffer.at(-1) === 0xd9 &&
    hasJpegScan(buffer)
  ) return { mime: "image/jpeg", ext: ".jpg" };
  if (
    buffer.length >= 21 &&
    buffer.toString("latin1", 0, 4) === "RIFF" &&
    buffer.readUInt32LE(4) === buffer.length - 8 &&
    buffer.toString("latin1", 8, 12) === "WEBP" &&
    ["VP8 ", "VP8L", "VP8X"].includes(buffer.toString("latin1", 12, 16)) &&
    buffer.readUInt32LE(16) > 0 &&
    buffer.readUInt32LE(16) <= buffer.length - 20
  ) return { mime: "image/webp", ext: ".webp" };
  return null;
}

export function decodeRasterBase64(encoded) {
  if (typeof encoded !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return null;
  const buffer = Buffer.from(encoded, "base64");
  if (buffer.toString("base64") !== encoded) return null;
  const detected = identifyRasterImage(buffer);
  return detected ? { buffer, ...detected } : null;
}

export async function resolveLocalImageBuffer(source) {
  if (typeof source !== "string") return null;
  if (source.startsWith("data:")) {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(source);
    if (!match || match[0] !== source) return null;
    const image = decodeRasterBase64(match[2]);
    return image?.mime === match[1] ? image : null;
  }

  const samplePath = /^\/samples\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:png|jpg|jpeg|webp)$/.test(source);
  const generatedPath = /^\/api\/generated\/[a-zA-Z0-9._-]+\.(?:png|jpg|jpeg|webp)$/.test(source);
  if (!samplePath && !generatedPath) return null;
  const candidates = samplePath
    ? [join("public", source), join("dist", source)]
    : [join(TMP_GENERATED_DIR, basename(source))];
  for (const path of candidates) {
    const buffer = await readFile(path).catch(() => null);
    if (!buffer) continue;
    const image = identifyRasterImage(buffer);
    if (image) return { buffer, ...image };
  }
  return null;
}

function toImageDataUrl(image) {
  return image ? `data:${image.mime};base64,${image.buffer.toString("base64")}` : null;
}

export async function resolveSampleImageDataUrl(source) {
  return toImageDataUrl(await resolveLocalImageBuffer(source));
}

export async function resolveReferenceImages(body, garment) {
  const [front, back] = await Promise.all([
    resolveLocalImageBuffer(body.frontImageDataUrl || garment.frontImage),
    resolveLocalImageBuffer(body.backImageDataUrl || garment.backImage),
  ]);
  return { front, back: front && back && front.buffer.equals(back.buffer) ? null : back };
}

export async function resolveReferenceViews(body, garment) {
  const { front, back } = await resolveReferenceImages(body, garment);
  return { front: toImageDataUrl(front), back: toImageDataUrl(back) };
}

export async function readBundledTechnicalFlat(source) {
  if (typeof source !== "string" || !/^\/samples\/[a-zA-Z0-9_-]+\/technical\.svg$/.test(source)) return null;
  const buffer = await readFile(join("public", source)).catch(() => null);
  return buffer ? { buffer, mime: "image/svg+xml", ext: ".svg", trustedTechnicalFlat: true } : null;
}
