import { createHash, timingSafeEqual } from "node:crypto";
import { queryFunnelDashboard } from "../../server/telemetry.mjs";

function isAuthorized(req) {
  const expected = process.env.TELEMETRY_ADMIN_TOKEN?.trim();
  const { host, authorization } = req.headers ?? {};
  if (!expected || typeof host !== "string" || !host.trim() || typeof authorization !== "string") return false;
  const provided = /^Bearer ([^\s]+)$/i.exec(authorization)?.[1];
  if (!provided) return false;
  const digest = (token) => createHash("sha256").update(token).digest();
  return timingSafeEqual(digest(provided), digest(expected));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (!isAuthorized(req)) {
    return res.status(404).json({ error: "Not found" });
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const { searchParams } = new URL(req.url ?? "/", "http://localhost");
    const range = req.query?.range ?? searchParams.get("range") ?? undefined;
    const preset = req.query?.preset ?? searchParams.get("preset") ?? undefined;
    const traffic = req.query?.traffic ?? searchParams.get("traffic") ?? undefined;
    return res.status(200).json(await queryFunnelDashboard({ range, preset, traffic }));
  } catch {
    return res.status(503).json({ error: "Telemetry storage unavailable" });
  }
}
