---
name: run-atelier-gate
description: Build, run, smoke-test, and drive Atelier Gate locally (full-stack /app React workbench, marketing site, /api/* endpoints, Streamable HTTP /mcp, CLI, and live Codex OAuth approval-image generation). Use when asked to run, start, restart, stop, check, smoke-test, or screenshot atelier-gate.
---

Atelier Gate is a full-stack garment pre-sample specification workbench (`/app` React 19 SPA, marketing site `/`, serverless-compatible `/api/*`, Streamable HTTP + stdio `/mcp`, and the `atelier-gate` CLI backed by `check-garment`). Drive it programmatically via `.agents/skills/run-atelier-gate/driver.mjs` (never run blocking `npm start` in an agent shell).

All paths below are relative to `/Users/liushiyu/.t3/projects/atelier-gate/` (the symlinked `.claude/skills/run-atelier-gate/driver.mjs` resolves to the same repo root automatically).

## Prerequisites

- **Node.js 22+** (verified on `v26.13.1`) and `npm` / `pnpm`.
- **`lsof`** (standard on macOS / Ubuntu) for exact-port lifecycle management.
- **Optional for local 3D CLI sweeps (`atelier-gate sweep`)**: `check-garment` on `PATH` (verified at `~/.local/bin/check-garment`, `0.6.0` with `metal`, `native`, `wasm`, `cpu` 5 mm backends).
- **For live `Generate Back` / `Generate A/B` image generation (`/api/generate-approval-image`)**: a fresh `openai-codex` OAuth token from one of:
  1. `PI_CODEX_OAUTH_JSON` env var, or
  2. macOS Keychain (`atelier-gate-pi-codex-oauth` / `production`, synced via `node scripts/sync-codex-oauth.mjs`), or
  3. Read-only local Pi Agent (`~/.pi/agent/auth.json`) or Codex CLI (`~/.codex/auth.json`) session (auto-hydrated by `server/localOAuth.mjs` with `refresh` stripped so local runs never rotate shared refresh tokens).

## Setup & Build

Install dependencies once after cloning, then build the unified `dist/` (`/` marketing site + `/app` SPA + `/samples/*` + `dist/app/data/*` stock JSON and 5 mm WASM):

```bash
pnpm install
npm run build
```

`driver.mjs start` checks `dist/index.html` and `dist/app/index.html` and runs `npm run build` automatically if missing (or pass `--rebuild` after editing `src/`, `site/`, or `scripts/assemble-site.mjs`).

## Run (agent path)

Start Local Studio in the background (full-stack `dist/` + `/api/*` + `/mcp`, live local OAuth hydration, automatic macOS `scutil --proxy` + `NODE_USE_ENV_PROXY=1` setup, readiness-polled via `/health`):

```bash
node .agents/skills/run-atelier-gate/driver.mjs start --port 8912
```

Verify the running app over real HTTP + MCP + WASM + draft ZIP handoff (tags developer traffic with `X-Atelier-Dev: 1`, cleans up its temp handoff pack):

```bash
node .agents/skills/run-atelier-gate/driver.mjs smoke --port 8912
```

Add `--live-image` to also execute one real `POST /api/generate-approval-image` (`missing_back`) against live Codex OAuth and save the rendered raster to `/tmp/atelier-gate-live-back.jpg`:

```bash
node .agents/skills/run-atelier-gate/driver.mjs smoke --port 8912 --live-image
```

Check status, inspect logs, run the CLI (`doctor`, `presets`, `inspect`, `sweep`, `lock`, `gate-check`, `handoff`), or stop cleanly:

```bash
node .agents/skills/run-atelier-gate/driver.mjs status --port 8912
node .agents/skills/run-atelier-gate/driver.mjs logs --port 8912 --lines 40
node .agents/skills/run-atelier-gate/driver.mjs cli -- doctor --json
node .agents/skills/run-atelier-gate/driver.mjs stop --port 8912
```

### Driver commands

| Command | What it does |
|---|---|
| `start [--port 8912] [--isolated] [--mode studio\|dev] [--rebuild] [--keep-env-proxy]` | Frees target port, optionally rebuilds `dist/`, launches detached server with macOS system proxy + `NODE_USE_ENV_PROXY=1`, polls `/health`, prints URLs + OAuth metadata. |
| `status [--port 8912]` | Checks listening PID on the exact port and reads back live `/health` + `oauthSource`. |
| `smoke [--port 8912] [--live-image]` | Drives 11 live checks (`/health`, `/`, `/app`, `/app/smoke-probe`, `/funnel` 404, `company-stock-v2.json` 3,082 entries, `cloth_xpbd_5mm.wasm`, `mia_avatar_lite.bin`, `POST /api/evaluate`, `POST /mcp`, draft handoff ZIP) plus optional live Codex image generation (`--live-image`). |
| `stop [--port 8912]` | Terminates only the listener on `--port` (SIGTERM then SIGKILL fallback) and removes `/tmp/atelier-gate-<port>.pid`. |
| `logs [--port 8912] [--lines 50]` | Tails `/tmp/atelier-gate-<port>.log`. |
| `cli -- <args...>` | Runs `node bin/atelier-gate.mjs <args...>` from repo root. |

### Mode choices

- **Live local studio (default)**: `driver.mjs start --port 8912` — serves `/app`, `/`, `/mcp`, `/health` with local read-only Codex OAuth hydration (`oauthSource: "pi-agent-readonly"` or `"keychain"`). Open `http://127.0.0.1:8912/app` (use `?mock=1` for zero-wait mocked image plates).
- **Isolated offline studio (CI / zero upstream calls)**: `driver.mjs start --port 8912 --isolated` — sets `ATELIER_GATE_ISOLATED=1`, unsets OAuth/gateway/Supabase/Postgres env vars; `/api/generate-approval-image` returns HTTP `503` by design.
- **Vite HMR dev mode**: `driver.mjs start --port 8912 --mode dev` — starts API on `8912` and Vite HMR on `http://127.0.0.1:5178/app/` proxying `/api`.

### Artifacts & logs

- Server log -> `/tmp/atelier-gate-<port>.log`
- Server PID -> `/tmp/atelier-gate-<port>.pid`
- Live image smoke artifact -> `/tmp/atelier-gate-live-back.jpg`
- Generated approval cache -> `/tmp/atelier-generated/`

### Browser verification path

- In **T3 Code**: open `http://127.0.0.1:8912/app` via `preview_open` (`target: { kind: "environment-port", port: 8912, path: "/app" }`) and inspect with `preview_snapshot(save: true, includeImage: true)`.
- On a **Boat VM** (headless Chromium; do not run local Playwright browser loops on the fanless MacBook Air): run `node site/.agents/skills/verify/scripts/site_app_live.mjs`.

## Run (human path)

```bash
npm start            # -> Full-stack built dist/ + API + MCP on http://127.0.0.1:8901/app (Ctrl-C to stop)
npm run dev          # -> API + Vite HMR on http://127.0.0.1:5178/app/ (Ctrl-C to stop)
```

## Test

```bash
npm test && npm run typecheck && npm run verify:i18n && npm run verify:mcp
```

Expected: `64` passing Node tests (`0` fail), clean `tsc --noEmit`, all 10 `verify:i18n` suites passing, and `ALL_MCP_LOCAL_LIVE_CHECKS_PASSED`. Run `npm run verify:shift-left` for the full offline gate including `verify:machines`, `verify:tla`, and `build`.

## Gotchas

- **`--isolated` breaks "Generate Back" / "Generate A/B" by design** — `ATELIER_GATE_ISOLATED=1` forces `resolvePiCodexOAuth()` to return `null`, causing HTTP `503` on `/api/generate-approval-image`. Use `--isolated` only for offline tests; omit it for interactive runs.
- **Agent-shell proxy mismatch breaks upstream Codex calls** — Node 26 `fetch()` needs `NODE_USE_ENV_PROXY=1`, and some agent shells inject `HTTPS_PROXY=http://127.0.0.1:17881` which disconnects TLS to `chatgpt.com`. `driver.mjs start` reads `scutil --proxy` on macOS (e.g. `127.0.0.1:7877`) and exports `NODE_USE_ENV_PROXY=1` automatically. Pass `--keep-env-proxy` to opt out.
- **Do not rotate shared refresh tokens** — Vercel production manages its own rotated refresh token in Postgres, and local Pi Agent / Codex CLI own `~/.pi/agent/auth.json` and `~/.codex/auth.json`. `server/localOAuth.mjs` strips `refresh: ""` when reading Pi/Codex files so local Studio uses the valid access token without invalidating either family.
- **Sample `public/samples/04/front.jpg` is WebP bytes** — `server/images.mjs` validates raster magic bytes (`identifyRasterImage`), so tagging those bytes as `data:image/jpeg;base64,...` returns HTTP `400` (`No garment images available to package.`). Sniff magic bytes (`RIFF....WEBP` -> `image/webp`) when building data URLs.
- **Stock catalog schema** — `dist/app/data/company-stock-v2.json` is an object `{ format, entries }` (3,082 entries), not a top-level array.
- **Never `pkill -f node`** — other Studio instances (e.g. legacy port `8901`) or T3 Code processes may be running. Always target the exact port via `driver.mjs stop --port <port>`.
- **Never read, print, or commit secrets** — never inspect `.env.local` or print raw `PI_CODEX_OAUTH_JSON` tokens; inspect only `/health` metadata (`codexImageGenConfigured`, `codexOAuthPhase`, `codexTokenExpiresAt`).

## Troubleshooting

- **`Pi Agent openai-codex OAuth credential unavailable in Vercel environment (PI_CODEX_OAUTH_JSON)` (or `unavailable in --isolated mode`)**: Server was started with `--isolated` or before `server/localOAuth.mjs` existed. Restart via `node .agents/skills/run-atelier-gate/driver.mjs start --port 8912` and check `/health` shows `"codexImageGenConfigured": true, "codexOAuthPhase": "valid"`.
- **`fetch failed` / `Client network socket disconnected before secure TLS connection was established` on image generation**: Inherited a dead proxy or omitted `NODE_USE_ENV_PROXY=1`. Restart via `driver.mjs start --port 8912` so it binds the active macOS system proxy (`scutil --proxy`).
- **`HTTP 400: No garment images available to package.` on `/api/export-handoff-pack`**: Image data URL MIME header did not match true raster magic bytes (for example WebP bytes labeled `image/jpeg`). Use magic-byte MIME detection.
- **Stale backend after `git pull` / commit**: Long-running `local-studio.mjs` serves updated static files from `dist/` but keeps older `api/*.mjs` and `server/*.mjs` in Node memory. Run `driver.mjs start --port 8912 --rebuild` to reload both backend and `dist/`.
