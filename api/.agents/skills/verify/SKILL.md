---
name: verify-api
description: Verify Atelier Gate Vercel serverless API endpoints, backend modules, and telemetry SQL parity (api/*.mjs, api/telemetry/*.mjs, api/handoff/[...slug].mjs, server/*.mjs, supabase/migrations/001_telemetry.sql) by mounting the real handlers on an isolated loopback HTTP server and driving real HTTP requests and adversarial probes.
---

# Verify: `api/` & `server/` (Serverless API, Handoff Pack & Telemetry Guardrails)

Run all commands from `deploy/app/` with Node 22+ (`node -v`). Local verification scripts unset `SUPABASE_*`, `POSTGRES_*`, `AI_GATEWAY_API_KEY`, and `PI_CODEX_OAUTH_JSON` before importing handlers so isolated runs make zero production database writes and zero paid upstream API calls. Never read, print, or commit `.env.local`.

## Runnable checks by change area

| Area changed | Command | What it proves |
|---|---|---|
| `api/*.mjs`, `api/telemetry/*.mjs`, `api/handoff/[...slug].mjs`, `server/core.mjs`, `server/oauthStore.mjs`, `server/handoff.mjs`, `server/telemetry.mjs`, `supabase/migrations/001_telemetry.sql`, `supabase/migrations/002_oauth_credentials.sql` | `node api/.agents/skills/verify/scripts/api_live.mjs` | Mounts the real Vercel serverless handlers on an ephemeral `127.0.0.1:0` HTTP server, verifies `GET /api/health` (`200`, `ok: true`, `runtime: "vercel-serverless"`, `codexPersistenceMode`, `codexOAuthPhase`), `POST /api/evaluate` deterministic fallback (`200`, 8 gates + `gateRoutingPhase`) + `405` on `GET`, `POST /api/export-handoff-pack` → `GET /api/handoff/<packId>/gallery` (`200` HTML) + `GET /api/handoff/<packId>/download.zip` (`200` valid `PK\x03\x04` ZIP) + temp pack cleanup, `POST /api/telemetry/ingest` guards (`405`/`415`/`400`/`413`/preview-host `X-Atelier-Traffic: filtered`/HeadlessChrome filtered/developer-tagged request), `GET /api/telemetry/funnel` (`404` for any request without a valid bearer token, `200` with `meta.storageMode: "unconfigured"` with a fixture bearer token offline, `405` on `POST`), `supabase/migrations/001_telemetry.sql` parity with `TELEMETRY_SCHEMA_SQL`, `supabase/migrations/002_oauth_credentials.sql` parity with `OAUTH_SCHEMA_SQL`, and clean HTTP server teardown |
| Telemetry sanitization, funnel math & client helper contract | `node --test scripts/verify-telemetry.mjs` | Exercises `TELEMETRY_SCHEMA_SQL` parity, PII/media sanitization, preview/bot filtering, dev-claim propagation, and early S1 flush behavior |
| Approval macro prompts and closure routing | `npm run verify:machines` plus live `POST /api/generate-approval-image` | The conformance checks cover front/side/back/pull-on routing and macro-only composition. The live renderer supplies the actual JPEGs for visual inspection. |
| Local Studio + Streamable HTTP / Stdio MCP (`api/mcp.mjs`, `mcp/server.mjs`, `server/local-studio.mjs`) | `node api/.agents/skills/verify/scripts/mcp_local_live.mjs` (`npm run verify:mcp`) | Spawns `server/local-studio.mjs --host 127.0.0.1 --port 0 --isolated` and `mcp/server.mjs --isolated`, verifies `/health` (`tools: 7`), `dist/` `/` & `/app` SPA, loads the 5 mm WASM asset and checks a sample elastic cuff solve in Node, `/funnel` `404`, `POST /mcp` & `POST /api/mcp` (`initialize`, `tools/list`, `tools/call`), stdio MCP roundtrip, and error/traversal probes (`405`, `-32700`, `-32602`, `404`). |

## Live approval macro check

1. Use a full portrait reference so the macro crop is tested through the image-generation model. Send `X-Atelier-Dev: 1` on each request.
2. For a front-button garment, send front and back references with `neckline_strap_edit` and `front_closure_macro`. Check the front collar and placket crops. For `back_closure_macro`, use a garment with a known back fastening.
3. Read back the returned preset, `specRole: "zoom_in"`, and decoded image dimensions. Inspect each image for a magnified garment detail, visible fabric or stitches, and the absence of a recognizable pose or head. Verify that the full plate is visible in the square batch card.

## Probes (`🔍`) to include

- `GET /api/handoff/..%2Fetc/gallery` → must return `400` (`Invalid handoff pack id`).
- `GET /api/handoff/nonexistent_pack_999/gallery` → must return `404`.
- `POST /api/telemetry/ingest` with `Content-Type: text/xml` → `415`; invalid JSON → `400`; `> 64 KB` body → `413`.
- `POST /api/telemetry/ingest` with `Host: preview-branch.vercel.app` or `User-Agent: ... HeadlessChrome/142.0 ...` → `200`, `accepted: 0`, header `X-Atelier-Traffic: filtered`.
- `GET /api/telemetry/funnel?range=7d&traffic=external` requires a bearer token matching `TELEMETRY_ADMIN_TOKEN`. Unauthorized requests return `404`. The endpoint omits the CORS allow-origin header. The loopback verifier configures a synthetic token and checks `200` with `meta.storageMode: "unconfigured"`.
- Handoff export requires all eight gates and confirmed distinct references for `mode: "final"`. Explicit `mode: "draft"` exports the reference pack. Check the gallery CSP and `nosniff` headers on readback.
- HTTP MCP rejects origins outside its allowlist before dispatch. Stdio MCP reports invalid scalar requests with JSON-RPC `-32600`. `npm test` checks both before the loopback pass.

## Evidence & boundaries

- Isolated loopback verification proves HTTP routing, method/body/content-type guards, deterministic evaluation fallback, ZIP/HTML handoff pack generation, path-traversal blocking, telemetry filtering, and SQL schema parity — never infer live Luna Decisions, live Codex image generation, or live Supabase connectivity from offline fallback runs.
- Any live production probe against `https://atelier-gate.vercel.app` or `https://atelier.inkwellnote.com` MUST include `-H "X-Atelier-Dev: 1"` (or `Cookie: ag_dev=1`) and MUST NEVER delete historical telemetry rows.
- Edit this file or `api/.agents/skills/verify/scripts/api_live.mjs` only when a documented check fails, moves, or misses a newly added API surface.

## Garment specification v2

The API verifier also sends a comparison reference without a stock code. Check that its draft
brief names the material and stretch range, leaves the swatch pending and omits the previous code.
The same reference must return HTTP 409 for final export even with a passing evaluation.

Run the isolated API verifier to exercise a partial and a complete composition with the same sample. Check that incomplete topology lowers the fabric gate. Check that unlocked measurements lower the pattern gate. Send the incomplete spec with the complete spec's evaluation and confirm that final export returns `409`. Read the final response's `garmentSpec` and check that the worker brief includes the selected construction and `20.5 cm`. The legacy request and image-only ZIP probes still run.

The company stock brief check reads the actual item and color card numbers for the modal fabric. It also checks the stretch confirmation warning.

Read the locked T-shirt measurements from the final handoff. Compare the eight approved points and the M chest classification to the brief. Send a shirt 0.01 cm under the non-stretch minimum. Check that it leaves the pattern gate below the passing threshold.

## Pattern references

Use a local check-garment 0.9+ installation. Require 80 entries from `atlas --kind sample --json`. Verify that `K11-10` retains the test diameter in mm, the unresolved alarm count and the recalculated verdict in the isolated HTTP handoff. Verify `node bin/atelier-gate.mjs atlas --axis V5 --json` returns 67 entries. Inspect `atlas --fs simon --piece collar --json` for an actual draft. Run `node --test .agents/skills/verify/scripts/atlas.test.mjs` for worker brief and gallery escaping, units and separation from approval state. Keep atlas drafting local. The hosted MCP exposes no general file exporter.
