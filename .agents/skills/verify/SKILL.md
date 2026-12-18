---
name: verify
description: Verify that a code change actually does what it's supposed to by exercising it end-to-end and observing behavior — drive the affected flow, not just tests or typecheck. Probes root and nested module verify skills along the touched subtree, and bootstraps or updates a nested verify skill when missing or stale.
license: MIT
---

# Verify a running app

**Verification is runtime observation.** Build or launch the changed service/app/CLI, drive it to where the changed code executes, and capture what you see. That capture is your evidence. Nothing else is.

**Don't substitute tests or typechecks.** Running unit tests or `tsc --noEmit` proves CI passes, not that the change works at the real boundary. List supplementary build, lint, TLA+, or unit test results separately if run at all.

**Don't import-and-call.** Calling an internal helper in a scratch script is a unit test you wrote. Follow the caller to the real surface: loopback HTTP API endpoints, built `dist/` marketing site & `/app` SPA in a real browser, or CLI command.

**`atelier-gate` (`deploy/app`) runtime boundaries:**
- Never read, print, grep, or commit `.env.local` or secret/credential values (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `AI_GATEWAY_API_KEY`, `PI_CODEX_OAUTH_JSON`).
- Never delete historical Supabase telemetry rows. Always pass `-H "X-Atelier-Dev: 1"` (or `Cookie: ag_dev=1`, or `?dev=1` in browsers) on verification requests; local loopback verifiers must unset Supabase and paid-gateway env vars so isolated runs make zero production DB writes and zero paid LLM calls.
- Never expose `/funnel` on the public frontend; public requests to `/api/telemetry/funnel` without a developer claim must return HTTP `404`.
- Never use computer-use tools or steal user focus; use loopback HTTP sockets, headless Playwright/Chromium, or CLI harnesses.
- Keep developer verification skills in `.agents/skills/` and `<module>/.agents/skills/verify/`.

## Find the change

Establish the full diff range in git (a change may span multiple commits or uncommitted edits):

```bash
git log --oneline @{u}..              # count commits (if upstream set)
git diff @{u}.. --stat                # full range, not HEAD~1
git diff origin/HEAD... --stat        # no upstream: committed vs base
git diff HEAD --stat                  # uncommitted: working tree vs HEAD
```

State the commit count or working-tree scope. **The diff is ground truth; any description is a claim about it.** Read both. If they disagree, that is a finding.

## Surface

The surface is where a user — human or programmatic — meets the change:

| Change reaches | Surface | You |
|---|---|---|
| Vercel serverless API & backend (`api/**`, `server/**`, `supabase/**`) | loopback HTTP server mounting real `api/*.mjs` handlers | launch the loopback API harness on an ephemeral port (`127.0.0.1:0`), send real HTTP requests (`GET /api/health`, `POST /api/evaluate`, `POST /api/export-handoff-pack`, `GET /api/handoff/<id>/*`, `POST /api/telemetry/ingest`, `GET /api/telemetry/funnel`), capture status codes, headers, and bodies, and clean up `/tmp/atelier-handoffs/<id>` |
| Local Studio + Streamable HTTP / Stdio MCP (`api/mcp.mjs`, `mcp/server.mjs`, `server/local-studio.mjs`, `DESIGN.md`) | real loopback full-stack studio (`--port 0 --isolated`) + real stdio MCP pipe | run `node api/.agents/skills/verify/scripts/mcp_local_live.mjs` (`npm run verify:mcp`), verify `GET /health` (`tools: 5`, `mcp_endpoint: "/mcp"`), `dist/` `/` & `/app` SPA, public `/funnel` `404`, `POST /mcp` & `POST /api/mcp` JSON-RPC (`initialize`, `tools/list`, `tools/call` for `atelier_gate_evaluate` & `atelier_gate_list_presets`), stdio `node mcp/server.mjs` roundtrip, and off-happy-path probes (`GET /mcp` `405`, bad JSON `-32700`, unknown tool `-32602`, static traversal `404`) |
| Marketing site & `/app` React SPA (`site/**`, `src/**`, `index.html`, `vite.config.ts`, `vercel.json`, `scripts/assemble-site.mjs`, `public/samples/**`) | built `dist/` loopback HTTP + headless Chromium | run `pnpm build`, serve `dist/` on an ephemeral loopback port honoring `vercel.json` cleanUrls and `/app/*` rewrites, verify HTTP routes, assets, `/funnel` `404`, and headless Chromium DOM/locale/`?dev=1` behavior, then tear down temporary processes |
| State machines, TLA+ specs & contracts (`tla/**`, `src/lib/machines/**`, `server/machines/**`, `scripts/verify*.mjs`) | TLC model checker + conformance CLI + live surface | run `verify_tla.mjs`, `verify_machines.mjs`, `verify-i18n.mjs`, `verify-telemetry.mjs`, AND drive the affected API/UI surface whenever runtime behavior changed |

**Internal function? Not a surface.** Follow the caller to one of the rows above.

**No runtime surface at all** (docs-only, comments, types with no emit, tests-only) → report **SKIP — no runtime surface: (reason).**

## Get a handle (nested skills)

**Probe nested skill directories first — even if you already know how to build and run.** Each module keeps its verifiers and supporting docs in `<touched-dir>/.agents/skills/verify/`.

Probe the repo root and every directory level touched by the diff:

```bash
ls .agents/skills/                                  # repo root
ls <touched-dir>/.agents/skills/                    # each dir level the diff names
ls <touched-dir>/.claude/skills/ 2>/dev/null        # fallback if Claude-layout skills exist
```

Current nested verify skills in this repo:
- `api/.agents/skills/verify/SKILL.md` — serverless API (`health`, `evaluate`, `export-handoff-pack`, `handoff/[...slug]`, `telemetry/ingest`, `telemetry/funnel`), Streamable HTTP & Stdio MCP (`api/mcp.mjs`, `mcp/server.mjs`, `server/local-studio.mjs`), `server/*.mjs`, and `supabase/migrations/001_telemetry.sql` parity (`node api/.agents/skills/verify/scripts/api_live.mjs` & `node api/.agents/skills/verify/scripts/mcp_local_live.mjs`)
- `site/.agents/skills/verify/SKILL.md` — built `dist/` marketing site (`/`, `/changelog`, `/compare`, `/blog`), `/app` SPA, `/samples/*`, public `/funnel` `404` guard, zero Google Fonts CDN check, and headless Chromium DOM/locale/`?dev=1` runtime checks (`node site/.agents/skills/verify/scripts/site_app_live.mjs`)
- `tla/.agents/skills/verify/SKILL.md` — TLA+ exhaustive model checking (`verify_tla.mjs`), runtime state-machine conformance (`verify_machines.mjs`), bilingual i18n parity (`verify-i18n.mjs`), and telemetry contract checks (`verify-telemetry.mjs`)

Resolution order for each touched subtree:
1. **Nested `verify/SKILL.md`** in the touched subtree → read and follow it. If a documented command is stale for reasons unrelated to the diff, do not FAIL the code change for verifier rot; fix or note the stale step.
2. **Neither** → cold start from `AGENTS.md`, `package.json`, or `vercel.json` (timebox ~15 min).
   - Stuck → report **BLOCKED** with the exact failure point.
   - Got through → **persist what you learned**: create `<touched-dir>/.agents/skills/verify/SKILL.md` (or update the root skill for cross-cutting root files) capturing the exact commands that worked, the flows worth driving, fixture vs live boundaries, and gotchas.

**Self-maintenance rule:** When a nested `verify/SKILL.md` already exists, **edit it only when it steered you wrong** — a documented command failed, a script/path moved, or a newly added behavior has no coverage there. Do not rewrite or reorganize existing content for style, and do not make noisy per-session edits on routine passes.

## Drive it

Exercise the smallest representative path that makes the changed code run end-to-end through the real interface:
- Changed `api/**` or `server/**`? Launch the real loopback HTTP handler harness (`node api/.agents/skills/verify/scripts/api_live.mjs`), send real HTTP requests over TCP, inspect status codes, headers, JSON/HTML/ZIP payloads, and verify temp file cleanup.
- Changed `site/**`, `src/**`, `vercel.json`, or `vite.config.ts`? Build with `pnpm build`, launch the built `dist/` loopback HTTP + headless Chromium verifier (`node site/.agents/skills/verify/scripts/site_app_live.mjs`), and verify rendered pages, `/app` mount, language toggle, `?dev=1` claim, and zero console `pageerror`.
- Changed `tla/**`, `src/lib/machines/**`, `server/machines/**`, or i18n/telemetry modules? Run the `tla/` verifier commands AND drive the corresponding HTTP/browser surface.

**Read your plan back before running.** If every step is build, lint, or unit tests, add a check at the real surface.

**Destructive or paid paths:** Isolate disposable state (`mktemp -d`, ephemeral loopback port `0`, unset `SUPABASE_*` / `POSTGRES_*` / `AI_GATEWAY_API_KEY` / `PI_CODEX_OAUTH_JSON` in offline harnesses). Stop only processes you started and clean up temporary handoff packs or scratch directories. When probing live production (`https://atelier-gate.vercel.app` or `https://atelier.inkwellnote.com`), always tag requests with `-H "X-Atelier-Dev: 1"` or `Cookie: ag_dev=1`.

## Push on it

Confirming the happy path is only the first half. Probe *around* the change at the same surface:
- **Serverless API & handoff** → wrong HTTP method (`405`), invalid `packId` path traversal (`../etc` → `400`), unknown `packId` (`404`), malformed JSON (`400`), missing `AI_GATEWAY_API_KEY` deterministic fallback (`200` with 8 gates).
- **Telemetry & developer isolation** → non-JSON `Content-Type` (`415`), oversized batch `> 64 KB` (`413`), Vercel preview host (`200`, `accepted: 0`, `X-Atelier-Traffic: filtered`), `HeadlessChrome` UA (`200`, `accepted: 0`, `X-Atelier-Traffic: filtered`), public `GET /api/telemetry/funnel` without dev claim (`404`), developer `GET /api/telemetry/funnel` with `X-Atelier-Dev: 1` (`200`; `meta.storageMode: "unconfigured"` offline or `meta.supabaseConnected: true` with DB), `001_telemetry.sql` byte-for-byte parity with `TELEMETRY_SCHEMA_SQL`.
- **Static site & `/app` SPA** → `GET /funnel` and `GET /funnel/index.html` (`404`), `/app/unknown-subroute` SPA rewrite (`200`), path traversal `/../package.json` (`403`/`404`), zero Google Fonts CDN URLs in built HTML/CSS, headless Chromium `pageerror == 0`, `?dev=1` strips query param and writes `localStorage["ag_dev_claim"] = "1"` + `ag_dev=1` cookie.
- **Adjacent regressions** → anything that made you pause while driving the happy path.

Include at least one `🔍` probe off the happy path. Even when a probe holds cleanly, record it so the reviewer sees what was checked.

## Capture

Save raw terminal transcripts, HTTP status/header/body readbacks, SHA-256 digests, and screenshots. Captured output is evidence; memory is not.

- State which services were live and which were isolated local fixtures; never substitute deterministic fallback pass for live Luna Decisions / Codex image generation / Supabase production verdict.
- For visual/UI changes requiring human review, capture matched **BEFORE** and **AFTER** screenshots at the same viewport, input, and checkpoint.

## Developer closeout (D1 / D2)

For feature and behavior changes requiring formal handoff, deliver both files when requested:
- **D1 (`acceptance.md`)**: record baseline and candidate revisions, expected vs observed results, environment, verdicts, raw diagnostics, and exact rerun commands.
- **D2 (`before-after.html`)**: generate with `node .verify/before-after.mjs /path/to/comparison.json /path/to/before-after.html` (supports `"surface": "visual"` PNG pairs and `"surface": "text"` UTF-8 output pairs).

## Report

Report inline in your final message:

```markdown
## Verification: <one-line what changed>

**Verdict:** PASS | FAIL | BLOCKED | SKIP | Awaiting human review

**Scope & skills used:** <touched subtree(s) and nested verify skill(s) used or updated>

**Claim:** <expected behavior from request/diff; note any mismatch>

**Environment:** <local isolated loopback vs live production/gateway; revisions compared>

### Steps

1. ✅/❌/⚠️/🔍 <action on the running app> → <observed output/state>
   <inline excerpt or linked evidence path>

### Findings

- ⚠️ <issues or friction worth interrupting the reviewer for>
- 🔍 <probes that held cleanly>
```

**Verdicts:**
- **PASS** — You ran the real app/server/CLI, the change worked at its surface, and all required checks in scope passed (zero open P0/P1 defects).
- **FAIL** — It did not work, broke an adjacent flow, left a P0/P1 security/protocol/data-integrity defect, or claim and diff materially disagree. No partial pass; when in doubt, **FAIL**.
- **Awaiting human review** — All automated runtime checks passed and matched **BEFORE / AFTER** captures + transcripts are ready for human visual sign-off.
- **BLOCKED** — Could not reach an observable state (broken startup, missing dependency, unavailable live credential when live mode is required). Never report BLOCKED before probing all nested skills along the touched subtree.
- **SKIP** — No runtime surface exists (docs-only, types-only, tests-only). One line explaining why.

Don't silently fix the implementation while verifying it unless the task explicitly asks you to fix and re-verify (when fixing and re-verifying, run a fresh verification pass after fixes before claiming `PASS`).

See [SOURCES.md](SOURCES.md) for upstream references (Anthropic's `/verify`, Superpowers `verification-before-completion`, and `boat-cloandstyle3d/.agents/skills/verify/`).
