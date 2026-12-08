---
name: verify-tla
description: Verify Atelier Gate TLA+ formal specifications, runtime state-machine conformance, bilingual i18n parity, and telemetry invariants (tla/*.tla, src/lib/machines/*.ts, server/machines/*.mjs, scripts/verify*.mjs).
---

# Verify: `tla/` & State-Machine / Contract Verifiers

Run all commands from `deploy/app/` with Node 22+ and Java 21 + `tla2tools.jar` (auto-discovered from `~/.cache/atelier-eve/tla/` or `TLA_JAVA_BIN` / `TLA2TOOLS_JAR`).

## Runnable checks by change area

| Area changed | Command | What it proves |
|---|---|---|
| `tla/*.tla`, `tla/*.cfg` | `node scripts/verify_tla.mjs` | Runs TLC exhaustive model checking across all `.tla` specifications (`AtelierGateSystem`, `CanvasPointerMachine`, `DetailBatchMachine`, `EvaluationMachine`, `GarmentGateRoutingMachine`, `HandoffPackMachine`, `OAuthCredentialMachine`, `PinboardMachine`, `VisualApprovalMachine`, `WorkspaceChromeMachine`) and asserts zero invariant or deadlock violations |
| `src/lib/machines/*.ts`, `server/machines/*.mjs`, `src/lib/detailBatchPlan.ts`, `src/lib/optionHints.ts` | `node scripts/verify_machines.mjs` | Verifies runtime state-machine transition conformance and invariant assertions across all 10 machines |
| `src/lib/i18n/**`, `site/i18n/**`, `site/**/*.html`, `server/core.mjs`, `server/handoff.mjs` | `node scripts/verify-i18n.mjs` | Verifies EN/zh-CN dictionary key & placeholder parity, HTML `data-i18n` coverage, zero hardcoded CJK leakage in React UI, and built `dist/` i18n checks |
| `server/telemetry.mjs`, `site/telemetry.js`, `api/telemetry/*.mjs`, `supabase/migrations/001_telemetry.sql` | `node --test scripts/verify-telemetry.mjs` | Verifies SQL migration parity, PII/media sanitization, funnel metric invariants, preview/bot filtering, and `?dev=1` identity claim behavior |

## Probes (`🔍`) to include

- Confirm TLC reports `Model checking completed. No error has been found.` for every `.tla` file in `tla/` and cleans up temporary `tlc-*` metadir folders.
- Whenever a state machine, i18n copy, or telemetry rule changes runtime behavior, ALSO drive the affected live HTTP/browser surface via `api/.agents/skills/verify/SKILL.md` and/or `site/.agents/skills/verify/SKILL.md` — never substitute model-checking or contract scripts alone for runtime observation.

## Evidence & boundaries

- `verify_tla.mjs` and `verify_machines.mjs` prove state-space invariants and transition conformance; they do not exercise HTTP routing, Vite bundling, or browser DOM rendering.
- Edit this file only when a documented verifier command fails, moves, or misses a newly added specification suite.
