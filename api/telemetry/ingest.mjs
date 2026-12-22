import { setCors } from "../../server/core.mjs";
import { ingestTelemetryBatch, requestTelemetryIdentity } from "../../server/telemetry.mjs";

const MAX_BODY_BYTES = 64 * 1024;

async function readPayload(req) {
  if (Number(req.headers?.["content-length"]) > MAX_BODY_BYTES) throw new RangeError();
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    if (Buffer.byteLength(JSON.stringify(req.body), "utf8") > MAX_BODY_BYTES) throw new RangeError();
    return req.body;
  }
  if (typeof req.body === "string" || Buffer.isBuffer(req.body)) {
    if (Buffer.byteLength(req.body) > MAX_BODY_BYTES) throw new RangeError();
    return JSON.parse(req.body.toString());
  }
  const chunks = [];
  let size = 0;
  // Leave the request stream open on overflow so the handler can send its 413 response.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw new RangeError();
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const contentType = req.headers?.["content-type"]?.split(";", 1)[0].trim().toLowerCase();
  if (contentType && !["application/json", "text/plain"].includes(contentType)) {
    return res.status(415).json({ error: "Unsupported content type" });
  }

  let payload;
  try {
    payload = await readPayload(req);
  } catch (error) {
    if (error instanceof RangeError) return res.status(413).json({ error: "Telemetry batch too large" });
    return res.status(400).json({ error: "Invalid JSON body" });
  }
  const events = Array.isArray(payload) ? payload : payload?.events;
  if (!Array.isArray(events) || !events.length) {
    return res.status(400).json({ error: "Expected a non-empty events array" });
  }

  try {
    const identity = requestTelemetryIdentity(req);
    res.setHeader("X-Atelier-Traffic", identity.filteredReason ? "filtered" : identity.trafficClass);
    const result = await ingestTelemetryBatch(events, identity);
    if (result.filterReason) return res.status(200).json(result);
    if (!result.valid) return res.status(400).json({ error: "No valid telemetry events" });
    if (result.storageMode === "unconfigured") return res.status(503).json({ error: "Telemetry is unconfigured" });
    return res.status(200).json(result);
  } catch {
    return res.status(503).json({ error: "Telemetry storage unavailable" });
  }
}
