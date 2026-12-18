---
name: verify-api
description: Verify Atelier Gate Vercel serverless API endpoints, backend modules, and telemetry SQL parity (api/*.mjs, api/telemetry/*.mjs, api/handoff/[...slug].mjs, server/*.mjs, supabase/migrations/001_telemetry.sql) by mounting the real handlers on an isolated loopback HTTP server and driving real HTTP requests and adversarial probes.
---

# Verify: `api/` & `server/` (Serverless API, Handoff Pack & Telemetry Guardrails)

Run all commands from `deploy/app/` with Node 22+ (`node -v`). Local verification scripts unset `SUPABASE_*`, `POSTGRES_*`, `AI_GATEWAY_API_KEY`, and `PI_CODEX_OAUTH_JSON` before importing handlers so isolated runs make zero production database writes and zero paid upstream API calls. Never read, print, or commit `.env.local`.

## Runnable checks by change area

| Area changed | Command | What it proves |
|---|---|---|
| `api/*.mjs`, `api/telemetry/*.mjs`, `api/handoff/[...slug].mjs`, `server/core.mjs`, `server/oauthStore.mjs`, `server/handoff.mjs`, `server/telemetry.mjs`, `supabase/migrations/001_telemetry.sql`, `supabase/migrations/002_oauth_credentials.sql` | `node api/.agents/skills/verify/scripts/api_live.mjs` | Mounts the real Vercel serverless handlers on an ephemeral `127.0.0.1:0` HTTP server, verifies `GET /api/health` (`200`, `ok: true`, `runtime: "vercel-serverless"`, `codexPersistenceMode`, `codexOAuthPhase`), `POST /api/evaluate` deterministic fallback (`200`, 8 gates + `gateRoutingPhase`) + `405` on `GET`, `POST /api/export-handoff-pack` → `GET /api/handoff/<packId>/gallery` (`200` HTML) + `GET /api/handoff/<packId>/download.zip` (`200` valid `PK\x03\x04` ZIP) + temp pack cleanup, `POST /api/telemetry/ingest` guards (`405`/`415`/`400`/`413`/preview-host `X-Atelier-Traffic: filtered`/HeadlessChrome filtered/developer-tagged request), `GET /api/telemetry/funnel` (`404` for public browser without dev claim, `200` with `meta.storageMode: "unconfigured"` when `X-Atelier-Dev: 1` is set offline, `405` on `POST`), `supabase/migrations/001_telemetry.sql` parity with `TELEMETRY_SCHEMA_SQL`, `supabase/migrations/002_oauth_credentials.sql` parity with `OAUTH_SCHEMA_SQL`, and clean HTTP server teardown |
| Telemetry sanitization, funnel math & client helper contract | `node --test scripts/verify-telemetry.mjs` | Exercises `TELEMETRY_SCHEMA_SQL` parity, PII/media sanitization, preview/bot filtering, dev-claim propagation, and early S1 flush behavior |
| Approval macro prompts and closure routing | `npm run verify:machines` plus live `POST /api/generate-approval-image` | The conformance checks cover front/side/back/pull-on routing and macro-only composition. The live renderer supplies the actual JPEGs for visual inspection. |
| Local Studio + Streamable HTTP / Stdio MCP (`api/mcp.mjs`, `mcp/server.mjs`, `server/local-studio.mjs`) | `node api/.agents/skills/verify/scripts/mcp_local_live.mjs` (`npm run verify:mcp`) | Spawns `server/local-studio.mjs --host 127.0.0.1 --port 0 --isolated` and `mcp/server.mjs`, verifies `/health` (`tools: 5`), `dist/` `/` & `/app` SPA, `/funnel` `404`, `POST /mcp` & `POST /api/mcp` (`initialize`, `tools/list`, `tools/call`), stdio MCP roundtrip, and error/traversal probes (`405`, `-32700`, `-32602`, `404`). |

## Live approval macro check

1. Use a full portrait reference so the macro crop is tested through the image-generation model. Send `X-Atelier-Dev: 1` on each request.
2. For a front-button garment, send front and back references with `neckline_strap_edit` and `front_closure_macro`. Check the front collar and placket crops. For `back_closure_macro`, use a garment with a known back fastening.
3. Read back the returned preset, `specRole: "zoom_in"`, and decoded image dimensions. Inspect each image for a magnified garment detail, visible fabric or stitches, and the absence of a recognizable pose or head. Verify that the full plate is visible in the square batch card.

## Probes (`🔍`) to include

- `GET /api/handoff/..%2Fetc/gallery` → must return `400` (`Invalid handoff pack id`).
- `GET /api/handoff/nonexistent_pack_999/gallery` → must return `404`.
- `POST /api/telemetry/ingest` with `Content-Type: text/xml` → `415`; invalid JSON → `400`; `> 64 KB` body → `413`.
- `POST /api/telemetry/ingest` with `Host: preview-branch.vercel.app` or `User-Agent: ... HeadlessChrome/142.0 ...` → `200`, `accepted: 0`, header `X-Atelier-Traffic: filtered`.
- `GET /api/telemetry/funnel?range=7d&traffic=external` with `Host: atelier-gate.vercel.app` and public Chrome UA (no `X-Atelier-Dev` / `ag_dev=1`) → `404`; with `-H "X-Atelier-Dev: 1"` → passes auth gate (`200` with `meta.storageMode: "unconfigured"` in offline mode, `200` with `meta.supabaseConnected: true` on live production).

## Evidence & boundaries

- Isolated loopback verification proves HTTP routing, method/body/content-type guards, deterministic evaluation fallback, ZIP/HTML handoff pack generation, path-traversal blocking, telemetry filtering, and SQL schema parity — never infer live Luna Decisions, live Codex image generation, or live Supabase connectivity from offline fallback runs.
- Any live production probe against `https://atelier-gate.vercel.app` or `https://atelier.inkwellnote.com` MUST include `-H "X-Atelier-Dev: 1"` (or `Cookie: ag_dev=1`) and MUST NEVER delete historical telemetry rows.
- Edit this file or `api/.agents/skills/verify/scripts/api_live.mjs` only when a documented check fails, moves, or misses a newly added API surface.
