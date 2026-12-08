import { setCors } from "../../server/core.mjs";
import {
  isDeveloperUserAgent,
  isLocalHost,
  queryFunnelDashboard,
} from "../../server/telemetry.mjs";

function isDeveloperFunnelRequest(req) {
  const headers = req?.headers ?? {};
  const hosts = [headers["x-forwarded-host"], headers.host].filter(Boolean);
  if (!hosts.length) return true;
  const devHeader = String(headers["x-atelier-dev"] ?? "").trim().toLowerCase();
  if (devHeader === "1" || devHeader === "true") return true;
  if (typeof headers.cookie === "string" && /(?:^|;\s*)ag_dev=1(?:;|$)/.test(headers.cookie)) {
    return true;
  }
  if (hosts.some((host) => isLocalHost(host))) return true;
  const ua = typeof headers["user-agent"] === "string" ? headers["user-agent"] : "";
  return isDeveloperUserAgent(ua);
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isDeveloperFunnelRequest(req)) {
    return res.status(404).json({ error: "Not found" });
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
