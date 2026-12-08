# Atelier Gate · Supabase Telemetry & Funnel Specification

## Security Rule
- Never read, cat, grep, or print `.env.local` or any secret/credential values.
- Reference environment variables by name only: `process.env.SUPABASE_URL`, `process.env.SUPABASE_SERVICE_ROLE_KEY`, `process.env.POSTGRES_URL`, `process.env.POSTGRES_URL_NON_POOLING`.

## Environment & Runtime Notes
- Target project directory: `/Users/liushiyu/.t3/scratch/2026-12-07-build-an-app-with-gemini-9220c0ac/deploy/app`
- `@supabase/supabase-js` and `pg` are already installed in `deploy/app/package.json`.
- Supabase is already provisioned and linked to Vercel (`production`, `preview`, `development`).
- Runtime ingest and queries MUST work over Supabase REST API (`@supabase/supabase-js` using `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) and support `pg` fallback (`POSTGRES_URL_NON_POOLING || POSTGRES_URL`, stripping any `supa` query param and using `ssl: { rejectUnauthorized: false }`) if PostgREST schema cache is reloading.
- Include idempotent schema DDL BOTH in `deploy/app/supabase/migrations/001_telemetry.sql` AND as an inlined SQL constant inside `deploy/app/server/telemetry.mjs` for automatic cold-start bootstrap (`ensureTelemetrySchema()` + `NOTIFY pgrst, 'reload schema'`).

## 1. Database Schema (`deploy/app/supabase/migrations/001_telemetry.sql` + `deploy/app/scripts/migrate-telemetry.mjs`)

### Table `public.telemetry_sessions`
- `session_id text primary key`
- `visitor_id text not null`
- `first_seen_at timestamptz not null default now()`
- `last_seen_at timestamptz not null default now()`
- `landing_path text`
- `referrer text`
- `utm_source text`, `utm_medium text`, `utm_campaign text`
- `device_type text`, `viewport_w integer`, `viewport_h integer`, `user_agent text`
- `furthest_stage smallint not null default 0` (0..6)
- `stage_timestamps jsonb not null default '{}'::jsonb` (earliest ISO timestamp per stage `"0"`..`"6"`)
- `initial_preset_id text`, `last_preset_id text`
- `max_gates_passed smallint not null default 0`
- `reached_all_gates boolean not null default false`
- `used_custom_project boolean not null default false`
- `uploaded_asset boolean not null default false`
- `generated_approval_image boolean not null default false`
- `approved_visual boolean not null default false`
- `exported_handoff boolean not null default false`
- `eval_count integer not null default 0`
- `card_confirm_count integer not null default 0`
- `total_cost_usd numeric(12,6) not null default 0`
- `total_latency_ms bigint not null default 0`
- `traffic_class text not null default 'external'` (`external` | `developer`)
- `dev_claim boolean not null default false`

### Table `public.telemetry_events`
- `id bigserial primary key`
- `event_uid text unique`
- `occurred_at timestamptz not null default now()`
- `session_id text not null references public.telemetry_sessions(session_id) on delete cascade`
- `visitor_id text not null`
- `event_name text not null`
- `funnel_stage smallint not null` (0..6)
- `source text not null check (source in ('client', 'server'))`
- `page_path text`
- `preset_id text`, `project_id text`
- `gate_key text`, `card_kind text`
- `latency_ms integer`, `cost_usd numeric(12,6)`
- `success boolean not null default true`
- `traffic_class text not null default 'external'` (`external` | `developer`)
- `dev_claim boolean not null default false`
- `properties jsonb not null default '{}'::jsonb`

### Indexes, RLS & Views
- B-tree indexes on `(occurred_at desc)`, `(event_name, occurred_at desc)`, `(session_id, occurred_at desc)`, `(funnel_stage, occurred_at desc)`, `(gate_key, occurred_at desc)`, `(card_kind, occurred_at desc)`.
- Enable RLS on both tables; revoke `anon` and `authenticated` privileges (service_role / server endpoints only).
- Idempotent views: `public.v_funnel_summary`, `public.v_gate_pass_rates`, `public.v_card_usage`, `public.v_api_performance`.

## 2. Server Telemetry Module (`deploy/app/server/telemetry.mjs`)
Export: `ensureTelemetrySchema`, `ingestTelemetryBatch`, `recordServerTelemetry`, `queryFunnelDashboard`, `isTelemetryConfigured`, `sanitizeEvent`, `computeFunnelMetrics`.
- Allowlist of valid event names across S0..S6; cap batch to 50; strip any `data:` URLs / base64 payloads / PII / IP addresses; truncate long strings.
- Maintain accurate `telemetry_sessions` rollup on every ingest/server event (keep `GREATEST` for `furthest_stage` & `max_gates_passed`, earliest timestamp per stage in `stage_timestamps`, boolean flags, increment counters/cost/latency, dedupe `event_uid`).
- `recordServerTelemetry` is fail-open with ~2500ms timeout so core API routes never break or stall.
- On PostgREST `PGRST205` / `42P01`, call `ensureTelemetrySchema()` and cleanly fall back to `pg` for that request.
- `queryFunnelDashboard({ range = "7d", preset = "all" })` returns:
  - `meta`: `{ range, preset, since, generatedAt, supabaseConnected, storageMode, totalEvents, totalSessions, availablePresets }`
  - `kpis`: `{ uniqueSessions, uniqueVisitors, workspaceSessions, workspaceActivationRate, intakeSessions, evalSessions, allGatesSessions, allGatesRate, approvalSessions, handoffSessions, handoffConversionRate, totalEvals, avgEvalLatencyMs, p95EvalLatencyMs, totalCostUsd, apiErrorRate }`
  - `funnel`: 7 ordered stages (`S0 landing`, `S1 workspace`, `S2 intake`, `S3 evaluate`, `S4 converge`, `S5 approval`, `S6 handoff`) with `{ stage, key, label, subtitle, sessions, pctOfTotal, stepConversionPct, dropOffPct, medianSecondsFromPrev, eventCounts }`
  - `gates`: all 8 gates (`views`, `color`, `fabric`, `trim`, `sleeve`, `silhouette`, `closure`, `pattern`) with `{ gate, label, evalSamples, avgProbability, passRatePct, confirmCount }`
  - `cards`: all 13 fixed cards + `image_approval` + `ready_seal` with `{ cardKind, label, opens, confirms, confirmRatePct }`
  - `approvalBreakdown`: `{ opened, requested, generated, failed, approved, rejected, reviewSheetExported, byPreset }`
  - `apiPerformance`: array for `evaluate`, `generate_approval_image`, `export_handoff_pack` with `{ endpoint, calls, successRatePct, p50LatencyMs, p95LatencyMs, totalCostUsd }`
  - `dailyTrend`: ordered `{ date, sessions, workspaceSessions, evals, handoffExports }`
  - `recentSessions` (latest 25), `recentEvents` (latest 40).
- Guard all divisions against zero (never `NaN` or `Infinity`).

## 3. Serverless API Endpoints
- `deploy/app/api/telemetry/ingest.mjs`: POST (`application/json` & `text/plain` for `sendBeacon`), CORS (allow `X-Atelier-Session-Id, X-Atelier-Visitor-Id, X-Atelier-Dev`), filters Vercel preview hosts and automated/HeadlessChrome user agents (`200` no-op with `filterReason`), and tags developer identity claims (`X-Atelier-Dev: 1`, `ag_dev=1` cookie, `localhost`, or developer tool user agents).
- `deploy/app/api/telemetry/funnel.mjs`: GET (`?range=24h|7d|30d|all&preset=...&traffic=external|developer|all`, default `traffic=external`), `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`. Developer-only on hosted domains (`X-Atelier-Dev: 1`, `ag_dev=1` cookie, `localhost`, or developer CLI user agents); returns `404` to public browsers and crawlers.
- `deploy/app/api/health.mjs`: include `telemetryConfigured: isTelemetryConfigured()`.
- Instrument `deploy/app/api/evaluate.mjs`, `deploy/app/api/generate-approval-image.mjs`, `deploy/app/api/export-handoff-pack.mjs` to read `x-atelier-session-id` & `x-atelier-visitor-id` headers and await `recordServerTelemetry(...)` for both success and error paths.

## 4. Client Telemetry (Unified Identity Across Site + `/app`)
- Shared keys: `localStorage["ag_visitor_id"]`, `sessionStorage["ag_session_id"]`, `localStorage["ag_dev_claim"]`, and first-party cookie `ag_dev=1`.
- Developer identity claim: activate on any page via `?dev=1` (deactivate via `?dev=0`); auto-claimed on `localhost` and `T3CodeBeta`/`Electron`. Suppresses reporting entirely on Vercel preview URLs (`*.vercel.app` other than `atelier-gate.vercel.app`) and `HeadlessChrome`/`webdriver` browsers.
- Marketing site: `deploy/app/site/telemetry.js` loaded on `site/index.html`, `site/changelog/index.html`, `site/compare/index.html`, `site/blog/index.html`. Tracks `site_page_view`, `site_scroll_depth`, `site_video_play`, `site_video_progress`, `site_changelog_filter`, `site_cta_click`.
- React workspace: `deploy/app/src/lib/telemetry.ts` wired into `deploy/app/src/App.tsx` for `app_session_start`, `project_preset_select`, `project_create_new`, `project_reset_canvas`, `asset_upload_photo`, `asset_upload_dxf`, `asset_canvas_drop`, `eval_started`, `card_opened`, `card_confirmed`, `photo_pin_added`, `talk_prompt_sent`, `disambiguation_picked`, `ui_panel_toggle`, `gate_milestone_reached`, `approval_card_opened`, `approval_image_requested`, `approval_decision`, `approval_review_sheet_exported`, `handoff_export_requested`, `handoff_pack_downloaded`.
- Attach `getTelemetryHeaders()` on fetches to `/api/evaluate`, `/api/generate-approval-image`, `/api/export-handoff-pack`.

## 5. Developer-Only Funnel Access (Removed from Public Frontend)
- Public `/funnel` page (`site/funnel/index.html`, `site/funnel.js`), nav/footer `Funnel` links, funnel CSS, funnel i18n keys, and `/funnel` sitemap entry are removed so end users never see developer telemetry dashboards.
- `site/robots.txt` disallows `/funnel` and `/api/telemetry/`.
- Developers inspect conversion metrics via `GET /api/telemetry/funnel?range=7d&traffic=external` (with `-H "X-Atelier-Dev: 1"` or `Cookie: ag_dev=1`) or directly in Supabase.
