import { Readable } from "node:stream";

export const PIXEL_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQioAAAAASUVORK5CYII=";
export const PNG_URL = "data:image/png;base64," + PIXEL_PNG;
export const PASSING_GATES = { views: 0.99, color: 0.99, fabric: 0.99, trim: 0.99, sleeve: 0.99, silhouette: 0.99, closure: 0.99, pattern: 0.99 };
export const CONFIRMED_GARMENT = {
  id: "fixture-garment", title: "Fixture Garment", viewsConfirmed: true,
  baseColorHex: "#182154", colorConfirmed: true, fabric: "jersey", fabricConfirmed: true,
  neckline: "crew", edgeFinish: "clean_faced", trimConfirmed: true,
  sleeveStyle: "cap_sleeve", armholeEase: 0, sleeveConfirmed: true,
  silhouette: "skimming", silhouetteConfirmed: true, closure: "pull_on", closureConfirmed: true,
  sizeBase: "M / US 10", patternConfirmed: true,
  frontImage: "/samples/01/front.jpg", backImage: "/samples/01/back.jpg",
};

export function clearLiveConfig() {
  for (const key of [
    "AI_GATEWAY_API_KEY", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY",
    "PI_CODEX_OAUTH_JSON", "PI_CODEX_ACCESS_TOKEN", "PI_CODEX_REFRESH_TOKEN", "PI_CODEX_ACCOUNT_ID", "PI_CODEX_EXPIRES",
    "ATELIER_GATE_ISOLATED", "ATELIER_MCP_ALLOWED_ORIGINS", "VERCEL_ENV",
  ]) delete process.env[key];
  globalThis.fetch = () => { throw new Error("Unexpected network call in an offline test"); };
}

export async function call(handler, { method = "POST", body, raw, url = "/", query, headers = {}, context } = {}) {
  const request = Readable.from(raw === undefined ? [] : [Buffer.from(raw)]);
  Object.assign(request, {
    method,
    url,
    query,
    headers: { host: "atelier-gate.vercel.app", "content-type": "application/json", "x-atelier-dev": "1", ...headers },
  });
  if (body !== undefined) request.body = body;
  const response = {
    code: 200,
    body: undefined,
    headers: {},
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    status(code) { this.code = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { return this.json(value); },
    end() { return this; },
  };
  await handler(request, response, context);
  return response;
}
