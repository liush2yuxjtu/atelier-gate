import { setCors } from "../../server/core.mjs";
import { queryFunnelDashboard } from "../../server/telemetry.mjs";

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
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
