# Atelier Gate (`deploy/app`) · Agent Guidelines

## Production Target
- Vercel project: `atelier-gate` (`https://atelier-gate.vercel.app`).
- Unified build: `pnpm build` runs `tsc -b && vite build && node scripts/assemble-site.mjs` to assemble marketing pages, `/app`, and `/samples` into `dist/` (do not expose `/funnel` on the public frontend).
- Local development: `npm run dev -- --isolated` starts the API on an available loopback port and points Vite at that port. Set `ATELIER_GATE_API_PORT` when you need a fixed API port.

## Security Rules
- Never read, print, grep, or commit `.env.local` or any secret/credential values.
- Reference environment variables by name only (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `AI_GATEWAY_API_KEY`, `PI_CODEX_OAUTH_JSON`, `TELEMETRY_ADMIN_TOKEN`).

## Telemetry Filtering & Developer Identity Claim
Follow these rules whenever visiting, testing, or auditing traffic for `atelier-gate`:

1. **Preserve Historical Data**: Never delete historical Supabase telemetry rows to clean traffic reports. Filter by `traffic_class` / developer identity claims instead.
2. **Claim Developer Identity in Browsers**:
   - Visit `https://atelier-gate.vercel.app/?dev=1` (or `?ag_dev=1`) on any page.
   - This persists `localStorage["ag_dev_claim"] = "1"` and first-party cookie `ag_dev=1` across marketing pages and `/app`, and strips `?dev=1` from the URL bar.
   - Visit `?dev=0` to clear the manual claim.
3. **Tag Developer & Agent CLI Requests**:
   - Pass `-H "X-Atelier-Dev: 1"` (or `Cookie: ag_dev=1`) on all verification requests to `/api/telemetry/ingest`, `/api/evaluate`, `/api/generate-approval-image`, `/api/export-handoff-pack`, and `/api/telemetry/funnel`.
   - Local hosts (`localhost`, `127.0.0.1`, `*.local`) and developer user agents (`T3CodeBeta`, `Electron/`, `curl/`, `Python-urllib/`, `node`) are auto-classified as `traffic_class = "developer"`.
4. **Preview Hosts & Automated Crawlers Are Filtered**:
   - Both client (`site/telemetry.js`) and server (`server/telemetry.mjs`, `api/telemetry/ingest.mjs`) suppress telemetry from Vercel preview hosts (`*.vercel.app` other than `atelier-gate.vercel.app` or `VERCEL_ENV=preview`) and automated/headless browsers (`HeadlessChrome`, `navigator.webdriver`, `vercel-favicon`, known crawlers).
   - Server ingest returns HTTP `200` with `accepted: 0`, `filterReason`, and response header `X-Atelier-Traffic: filtered` without writing to Supabase.
5. **Checking Traffic & Funnel Metrics**:
   - **Developer-Only Funnel API**: `/funnel` is intentionally removed from the public frontend. Query `GET /api/telemetry/funnel?range=7d&traffic=external` with `Authorization: Bearer` using `TELEMETRY_ADMIN_TOKEN`. Add `X-Atelier-Dev: 1` to tag verification traffic. Unauthenticated requests receive HTTP `404`. The default is `traffic=external`. The endpoint also accepts `developer` and `all`. Inspect `meta.trafficCounts` for external vs developer session and event totals. Any `visitor_id` with a developer-claimed event propagates `developer` across all sessions for that visitor in the query window.
   - **Vercel Edge Metrics (`vercel metrics`)**: Scope external traffic reports to `requestHostname == "atelier-gate.vercel.app"` and exclude Vercel build crawlers (`HeadlessChrome/*`, `vercel-favicon/1.0`) plus developer tools (`T3CodeBeta*`, `curl/*`, `Python-urllib/*`, `node`) and local developer proxy egress IPs.

## Telemetry Verification
- Run `node --test scripts/verify-telemetry.mjs` after any telemetry change.
- Keep `supabase/migrations/001_telemetry.sql` byte-for-byte identical to `TELEMETRY_SCHEMA_SQL` in `server/telemetry.mjs`.

## Runtime Verification (`$verify`)
- **Run `$verify` against the real surface**: Do not substitute typechecks or isolated unit tests for runtime observation. Follow `.agents/skills/verify/SKILL.md` and the touched module's `<module>/.agents/skills/verify/SKILL.md` + `scripts/` (`api/`, `site/`, `tla/`).
- **Update verify skills on new runtime behavior**: Whenever you add a feature or change runtime behavior, run `$verify` end-to-end and update the relevant `verify/SKILL.md` and `<touched-dir>/.agents/skills/verify/scripts/` verifier script if needed so the new behavior has runtime verification coverage.
- **D2 visual/text comparison**: Generate matched BEFORE/AFTER HTML reviews via `node .verify/before-after.mjs <manifest.json> <output.html>`.
