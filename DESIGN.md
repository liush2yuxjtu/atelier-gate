# Atelier Gate · Design System (`DESIGN.md`)

**North Star**: `Big Type · Few Words · Big Visuals` — spatial editorial canvas for pre-drafting garment specification approval, backed by TLA+-verified state machines and dual Human UI + MCP surfaces.

## Source Tokens (`src/index.css`)

| Role | Token | Value |
|---|---|---|
| Canvas Ground | `--bg-canvas` | `#f5f4f0` |
| Spatial Grid Dot | `--bg-dot` | `#d6d3c9` |
| Elevated Surface | `--surface` | `#ffffff` |
| Primary Ink | `--ink` | `#111214` |
| Muted Ink | `--ink-muted` | `#56585e` |
| Structural Hairline | `--border` | `#e1dfd6` |
| Gate Vermilion CTA | `--accent` | `#d9381e` |
| Pass Seal Green | `--pass` | `#0f7b4f` |
| Rework Amber | `--warn` | `#b4690e` |
| Interactive Hint Blue | `--hint` | `#2563eb` |

## Typography Scale

- `--text-heading`: `1.375rem` (`700`, `-0.025em`)
- `--text-body`: `1.0625rem` (`1.45` line-height)
- `--text-sm`: `0.9375rem`

## Dual-Surface Entry 01 Contract

- **Human Surface**: React 19 spatial workbench at `/app` + editorial landing at `/` (`pnpm build` → `dist/`, served on Vercel or locally via `node server/local-studio.mjs --host 127.0.0.1 --port 8901`).
- **Agent / LLM Surface**:
  - Streamable HTTP MCP (`2025-11-25`): `POST /mcp` and `POST /api/mcp` (`api/mcp.mjs`).
  - Stdio MCP: `node mcp/server.mjs`.
  - Standardized Health: `GET /health` and `GET /api/health`.
- **Downstream Atelier Suite Handoffs**: `02 pattern-search (:8902)`, `03 et2clo (:8903)`, `04 design2clo-pattern (:8904)`, `06 design2clo-garment (:8906)`.
