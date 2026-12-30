# Atelier Gate · Design System Constitution (`DESIGN.md`)

**North Star**: `Big Visuals · Few Words · No Developer Artifacts · Clean UX` — a luxury editorial spatial studio for garment specification, textile drape comparison, and pre-drafting approval.

> **Inheritance**: This Design System operationalizes the immutable parent constitutions (`Big Visuals · Few Words · No Developer Artifacts · Remove Unnecessary Buttons` and Decision-Boosted UX `D1 · D2 · D3 · D4 · D6 · D7 · D8`) for `/app` and all Atelier Gate components. It preserves our free-form Infinite Canvas heritage while enforcing strict Mobbin-benchmarked readability (`>= 13px`) and anti-ugly gates.

---

## 1. The Four Non-Negotiable Visual Laws

1. **Big Visuals (`>= 75%` Viewport Ownership)**
   - Garment photography, 3D physical drapes, pixel-locked Mia studio portraits, and 2D vector pattern drafts are the undisputed hero.
   - Frame full-length 3D subjects generously at **`82–92%`** of the stage height on load — never a small figure boxed inside thick gray borders.
   - In single-locked textile comparison (`locked` mode), the visual stage owns **`>= 72%`** of the horizontal width; the right editorial rail stays calm at `24–28%`.
   - Fit the active workspace within `100dvh` with seamless warm studio backdrops separated by crisp `1px` hairlines.
2. **Few Words (Every Pixel Earns Its Keep)**
   - Replace subtitles, onboarding blurbs, explanatory paragraphs, and chip walls with visual affordances: full-bleed imagery, authentic fabric swatch dots, minimal monochrome bars, and direct manipulation.
   - Keep capsule controls to `1–2` words (`Front / Back / 45° Side / Fit / Pressure`, `Side-by-side / Single`).
   - Limit gallery captions to **2 quiet lines** (textile name + subtle hem/drape measurement).
3. **No Developer Artifacts (Zero Engineering Leaks on Designer Surfaces)**
   - Never display internal ERP/inventory codes (`SPU`, `ERP`, inverted `4-3-2-1` database legends), physics/protocol terms (`WASM`, `kPa`, `SMV`, `MCP`, `WebMCP`, `SSE`, `API`, `JSON`), sandbox/run IDs (`bx_*`, `as_*`), or model names (`Luna`, `JEV`, `Gemini-Decision`) on designer-facing views.
   - Any factory or catalog verification drawer must remain strictly collapsed by default behind a quiet disclosure link (`Catalog check` / `色卡弹力核查`), never shouting red/amber warning badges on load.
4. **Clean UX, Single-Capsule Hygiene & Canvas-Node-Only Law**
   - **NO NEW WINDOW in this; just new node is allowed.** Never open browser popups (`window.open`), floating overlay popovers, slide-out drawers, `<dialog>` modals, or portal lightboxes on the infinite canvas. Clicking any detail pin, opening the 463-craft library, launching a 2D pattern check, or branching a silhouette dial MUST spawn or focus a real connected Canvas Node with a live bezier wire.
   - **At most ONE frosted floating capsule per hero stage.** Never stack top warning pills, side bars, and bottom toolbars over the same visual.
   - Keep top-bar chrome to a single `48px` bar (`<= 3–4` quiet actions) with guaranteed clearance so canvas nodes never bleed behind top-bar controls.
   - Progressive disclosure by default: show contextual controls only when relevant state exists.

---

## 2. Infinite Canvas DNA (Preserved Heritage + Mobbin Principles)

Atelier Gate keeps its **free-form Infinite Canvas** — incremental refinement over rewrite — grounded in Mobbin (`FLORA`, `Gumloop`, `Krea`, `Figma`, `tldraw`, `Heptabase`, `Linear`) spatial typography standards:

| Pattern | Rule | Target Spec |
|---|---|---|
| **Readable Zoom Floor** | Never shrink an active canvas into unreadable stamps on card open. | Default `100%` (`1.0x`), Fit-All floor `>= 0.72`, single-card focus `0.92–1.08` |
| **Counter-Scaled Chrome** | Keep card titles & quick actions legible during macro overview. | `scale(clamp(1, 1 / zoom, 1.85))` |
| **Semantic Zoom (LOD)** | Suppress micro-annotations below macro threshold to eliminate visual noise. | `zoom < 0.65` enters `data-zoom-lod="macro"` |
| **1:1 Focus Reader Side-Sheet** | Inspect & edit any specification card at true `1:1` scale (`F` key). | `transform: none`, `17–20px` body copy |
| **CJK-First Readability Floor** | Prevent `PingFang SC` / `Microsoft YaHei` stroke clogging. | Hard floor **`>= 13px`**, body `17px`, line-height `>= 1.5` |

---

## 3. Source Palette & Studio Surfaces

Single source of truth synced between `src/index.css`, `design-system/tokens.json`, and `src/styles/design-system-tokens.css`:

| Role | Token | Value | Usage |
|---|---|---|---|
| Canvas Ground | `--bg-canvas` | `#f5f4f0` | Infinite canvas warm alabaster base |
| Spatial Grid Dot | `--bg-dot` | `#d6d3c9` | Subtle spatial orientation dots |
| Studio Backdrop | `--ds-studio-gradient` | `linear-gradient(180deg, #f6f4ef 0%, #f1eee7 56%, #eae6de 100%)` | Seamless editorial garment stage |
| Elevated Paper | `--surface` | `#ffffff` | Cards, drafting sheets, quiet rails |
| Subtle Alabaster | `--surface-subtle` | `#efede6` | Muted tracks, quiet hover states |
| Editorial Ink | `--ds-ink-editorial` | `#171614` | Active rings, primary headings, dark ink CTA |
| Primary Ink | `--ink` | `#111214` | High-contrast text |
| Muted Warm Stone | `--ds-ink-muted` | `#5c5b57` | Secondary captions & quiet metrics |
| Structural Hairline | `--ds-hairline` | `rgba(23, 22, 20, 0.08)` | 1px studio dividers & subtle card edges |
| Gate Vermilion CTA | `--accent` | `#d9381e` | Single primary action highlight (used sparingly) |
| Pass Seal Green | `--pass` | `#0f7b4f` | Quiet pass dot only (never thick card borders) |
| Rework Amber | `--warn` | `#b4690e` | Quiet attention note only |
| D1 Confidence Hint | `--hint` | `#2563eb` | Non-selecting `D1` probability fill (`rgba(37,99,235,0.12)`) |
| Frosted Capsule | `--ds-glass-bg` | `rgba(255, 255, 255, 0.84)` + `blur(16px)` | Single floating stage controller |

---

## 4. Typography Scale & Hard Floor (`>= 13px`)

- **Font Stacks**: Local system CJK-first editorial stack (`-apple-system, BlinkMacSystemFont, "SF Pro Display/Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif`). Zero external font CDNs.
- **Scale**:
  - `--ds-text-display`: `1.5rem` (`24px`, `700`, `-0.025em`, `1.2`)
  - `--text-heading` / `--ds-text-heading`: `1.375rem` (`22px`, `700`, `-0.025em`, `1.24`)
  - `--text-body` / `--ds-text-body`: `1.0625rem` (`17px`, `400`, `1.54`)
  - `--ds-text-ui`: `0.875rem` (`14px`, `550`, `1.4`)
  - `--ds-text-caption`: `0.8125rem` (`13px`, `500`, `1.4`) — **ABSOLUTE MINIMUM FLOOR**
- **Numeric Rhythm**: Always apply `font-variant-numeric: tabular-nums` to all garment dimensions (`cm`, `%`).

---

## 5. Core Component Grammar

### A. Editorial Fabric Compare Stage (`DesignerFabricCompare.tsx` + `fabric-compare-redesign.css`)
- **Single-Locked Studio (`locked`)**: Left `>= 72%` seamless alabaster studio framing Mia at `84–92%` height with `0.00 px` instant garment swap; right `24–28%` quiet editorial rail containing:
  1. Fabric title + calm 1-line textile description
  2. Four plain-language stretch feel pills (`Rigid / Slight / Medium / High` · `无弹 / 微弹 / 中弹 / 高弹`)
  3. Quiet 5-fabric tactile swatch strip (true garment color dots, active ink ring)
  4. Subtle monochrome hem-sweep comparison bar + hem drop readout
  5. ONE primary CTA button (`Apply stretch tier`) + one quiet collapsed disclosure link (`Catalog check`)
- **5-Cloth Runway Strip (`grid`)**: Seamless 5-column horizontal gallery divided strictly by `1px` hairlines (`rgba(23, 22, 20, 0.08)`), full-height Mia portraits (`84–90%` card height), subtle `#171614` active selection ring, and a 2-line caption (fabric name + muted sweep/drop note). Clicking any column promotes it directly into single-locked studio view.
- **Single Frosted Bottom Capsule**: `Front / Back / 45° Side / Fit / Pressure` + divider + `Side-by-side / Single`.

### B. Tactile Swatch Cards (`FabricSwatchCard`)
- Prefer real fabric texture or true garment-tone swatches over generic gray dot placeholders.
- Display at most 2 quiet designer lines (textile name + handfeel/drape summary); keep GSM, cuttable width, and mill codes in on-demand hover/detail disclosure.

### C. Parametric Dial Cards (`ParametricDialCard`)
- Preserve the crisp technical-drafting beauty of warm-paper vector linework + vermilion dashed delta preview + single smooth slider + 4 quick anchors.

---

## 6. Anti-Ugly Bans (Enforced Automatically)

The following anti-patterns are permanently banned and checked by `scripts/verify-design-system.mjs`:

- **BANNED · Loud Diagnostic Card Borders**: Never wrap comparison cards in thick colored borders (`2px solid #0f766e` or `2px solid #dc2626`) or stick bright green/red `Widest / Narrowest` flag stickers over garments.
- **BANNED · Top Floating Alert/Hint Pills**: Never float bright green (`Locked Avatar · 0 px`) or red (`13.5 cm span · Drag`) pill strips above garment imagery.
- **BANNED · Garish Floor Lines**: Never draw pink or red dashed horizontal lines cutting across the avatar's feet.
- **BANNED · Sub-13px Micro-Typography**: Zero `< 13px` (`10px`, `11px`, `11.5px`, `12px`, `< 0.8125rem`) hardcoded font sizes in redesigned CSS or components.
- **BANNED · Engineering/ERP Copy Leaks**: Zero visible `SPU`, `ERP`, `WASM`, or `kPa` text in designer-facing JSX.
- **BANNED · Multi-Capsule Clutter**: Never render more than one frosted floating control capsule on the same hero stage.
- **BANNED · Popup Windows, Floating Overlays & Modals (`NO NEW WINDOW — just new node is allowed`)**: Never pop open floating inspector windows, `<dialog>` modals, `createPortal` spotlight overlays, slide-out drawers, or `window.open` browser windows from canvas nodes. Spawn or focus a connected Canvas Node instead.

---

## 7. Decision-Boosted UX Contract (`D1 · D2 · D3 · D4 · D6 · D7 · D8`)

- **Hint, never auto-select (`D1` / `D2`)**: Render confidence with proportional interior fill and bare `%` (`91%`), suppress `0%` and `100%` extremes symmetrically, and keep explicit user selection visually distinct (`#171614` solid ink).
- **Predict without clutter (`D3` / `D4`)**: Combine Top-3 suggestions and manual options in one `+` menu; keep result surfaces to one calm action card.
- **Pre-built visuals & zero wait (`D6` / `D7` / `D8`)**: Route into design-verified components, hydrate locally at `0ms`, and maintain a hard wall between Human UX and Agent/MCP surfaces.

---

## 8. Dual-Surface Entry 01 Contract

- **Human Surface**: React 19 spatial workbench at `/app` + editorial landing at `/` (`pnpm build` → `dist/`, served via `node server/local-studio.mjs --host 127.0.0.1 --port 8901`).
- **Agent / LLM Surface**:
  - Streamable HTTP MCP (`2025-11-25`): `POST /mcp` and `POST /api/mcp` (`api/mcp.mjs`).
  - Stdio MCP: `node mcp/server.mjs`.
  - Health: `GET /health` and `GET /api/health`.
- **Downstream Atelier Suite Handoffs**: `02 pattern-search (:8902)`, `03 et2clo (:8903)`, `04 design2clo-pattern (:8904)`, `06 design2clo-garment (:8906)`.

---

## 9. Verification Gate

Run before shipping any UI or styling change:

```bash
node scripts/verify-design-system.mjs
npm run typecheck
npm run verify:i18n
```

Inspect the interactive offline specimen anytime in [design-system/gallery.html](design-system/gallery.html) and raw tokens in [design-system/tokens.json](design-system/tokens.json).
