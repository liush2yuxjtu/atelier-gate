---
name: verify-site
description: Verify the built Atelier Gate marketing site and /app React workbench (site/**, src/**, dist/, vercel.json, vite.config.ts, scripts/assemble-site.mjs) by serving dist/ over loopback HTTP with Vercel cleanUrls/rewrites and driving real HTTP + headless Chromium checks.
---

# Verify: `site/` & `src/` (Marketing Site & `/app` Workbench SPA)

Run all commands from `deploy/app/` with Node 22+ and `pnpm`. After any edit under `site/`, `src/`, `index.html`, `vite.config.ts`, `vercel.json`, or `scripts/assemble-site.mjs`, run `pnpm build` first so `dist/` reflects the candidate build.

## Runnable checks by change area

| Area changed | Command | What it proves |
|---|---|---|
| `site/**`, `src/**`, `index.html`, `vite.config.ts`, `vercel.json`, `scripts/assemble-site.mjs`, `public/samples/**` | `pnpm build && node site/.agents/skills/verify/scripts/site_app_live.mjs` | Assembles unified `dist/`, serves it over an ephemeral `127.0.0.1:0` HTTP server honoring `vercel.json` `cleanUrls` and `/app/*` rewrites, verifies `GET /`, `/changelog`, `/compare`, `/blog`, `/app`, `/app/deep-link-probe`, `/llms.txt`, `/robots.txt`, `/sitemap.xml`, `/telemetry.js`, `/styles.css`, built `/app/assets/*` bundles, `/samples/04/front.jpg` valid image magic bytes, zero Google Fonts CDN links, `GET /funnel` `404`, traversal guard, and runs a headless Chromium Playwright pass verifying zero `pageerror`, language toggle switching, React `#root` render on `/app?dev=1`, and `?dev=1` developer-claim persistence (`localStorage["ag_dev_claim"] === "1"` + `ag_dev=1` cookie + URL strip) |
| Bilingual copy, HTML i18n keys & CJK leakage | `node scripts/verify-i18n.mjs` | Verifies EN/zh-CN key parity across React workbench + static marketing site + server handoff strings + built `dist/` pages |

## Probes (`🔍`) to include

- `GET /app` and `GET /app/` → both must return `200` directly. Leave `trailingSlash` unset in `vercel.json` so Vercel does not redirect either form.
- `GET /.agents/skills/verify/SKILL.md` and `GET /.agents/` → both must return `404` directly. Keep developer skills out of `dist/`.
- `GET /funnel` and `GET /funnel/index.html` → must return `404` (public `/funnel` stays excluded from `dist/`).
- `GET /../package.json` → must return `403` or `404` (path traversal blocked).
- `POST /` → must return `405`.
- Headless Chromium on `http://127.0.0.1:<port>/app?dev=1` → zero uncaught `pageerror`, `#root` renders non-empty UI, `?dev=1` is stripped from `window.location.search`, `localStorage["ag_dev_claim"] === "1"`, `document.cookie` contains `ag_dev=1`, default single-thread flow renders zero `[data-bg-threads-pill="true"]`, switching projects mid-generation keeps Project A alive in the background (`backgroundRunningCount === 1`), `[data-fork-direction="true"]` forks an independent parallel direction (`siblingDirectionCount === 2`), and returning via the quiet pill restores Project A's completed `pending_review` state with `hasUnreadCompletion === false`.
- Headless Chromium on `http://127.0.0.1:<port>/` → clicking `[data-lang-toggle="true"]` flips `<html lang>` between `en` and `zh-CN` without `pageerror`.
- Multi-resolution responsive sweep across `375×812`, `540×860`, `768×1024`, `1024×768`, `1280×720`, `1440×900`, `1920×1080` → zero header horizontal overflow or wrapping, zero bottom-dock vs zoom-control collision, and zero uncaught `pageerror`.

After a Vercel routing change, verify the production alias with GET requests that do not follow redirects. The expected codes are `404`, `404`, `200`, and `200` in this order.

```bash
for route in '/.agents/skills/verify/SKILL.md' '/.agents/' '/app/' '/api/health'; do
  curl --connect-timeout 5 --max-time 15 -sS -o /dev/null \
    -w '%{http_code} %{url_effective}\n' -H 'X-Atelier-Dev: 1' \
    "https://atelier-gate.vercel.app${route}"
done
```

## Evidence & boundaries

- Local `dist/` loopback + headless Chromium verification proves routing, bundle loading, DOM rendering, i18n toggle, and `?dev=1` developer-claim persistence — for layout/visual sign-off on UI polish changes, capture matched BEFORE/AFTER PNGs and build D2 via `node .verify/before-after.mjs`.
- Pass `--no-browser` on the MacBook Air. Run Chromium only on Boat when you need browser evidence. Check that the build excludes dotfiles and private directories before serving `dist/`.
- Edit this file or `site/.agents/skills/verify/scripts/site_app_live.mjs` only when a documented check fails, moves, or misses a newly added frontend surface.

## Canvas Node Zero-Scroll, Zero-Cards-on-Cards, T2 Topology & Minimal-Text Budget

Run this gate after changes to canvas node copy, layout, media, controls, or wires. Use Boat with Python Playwright and Chromium. Run from the Atelier Gate root.

```bash
node scripts/verify-design-system.mjs
pnpm build
python3 site/.agents/skills/verify/scripts/canvas_scroll_and_surface_live.py /tmp/atelier-gate-canvas
```

Add `--before /path/to/previous/dist/app` for matched desktop and split-pane screenshots. Use `--dist /path/to/dist` for a separate candidate build. The verifier serves the build on loopback with an ephemeral port by default. It uses fresh browser storage for each viewport. It opens `/app?lang=zh-CN` for desktop, split pane and mobile. It opens `/app?lang=en` for the second `1440×900` desktop pass.

| Check | Pass condition |
| --- | --- |
| Node geometry | At `1440×900`, `520×900`, and `390×844`, every rendered node and its media wrapper fit their content within 2 px in both axes. Only satellite catalog lists with `[data-scroll-list="true"]` may scroll vertically. Visible controls stay within the node bounds, excluding intentional external chrome. |
| Visual surfaces | Each of the seven visual nodes gives at least 75% of its media area to the hero visual. Rounded boxes with a distinct fill, border, or shadow count toward a nesting depth limit of 1 when their area reaches `120 × 60` CSS px² and their radius reaches 6 px. |
| Bilingual Minimal-Text Budget | Each visual node has `1–32` visible characters in `zh-CN` and `1–52` in `en`. Count `innerText` with whitespace removed. Include `.fc-node-head` and `.fc-media`. Exclude `.sr-only`, hidden content and `.fc-context-bar` positioned outside the node. |
| Developer artifacts | Reject `SPU`, `ERP`, `WASM`, `kPa`, `⌘K`, `DAG`, `API`, `JSON`, `Luna`, `JEV`, `sloper`, and `preset` in visible copy on every visual node and satellite. |
| Default T2 graph | Photo fans out directly to Views, Fabric, Volume, and Details. Those four nodes and Photo converge in Try-On. Try-On feeds Send. No sequential branch edges appear. |
| Toolbar | The free add-node button opens and closes its palette on desktop. The sequential stepper stays absent. |
| Control satellites | Click the Fabric, Volume, Views, and Try-On control triggers on the `zh-CN` desktop. Require four visible satellites with live wires to their visual parents. Check their scroll and control geometry. Each visible `input[placeholder]` may use at most `18` characters after trimming. |

Read the geometry, wire and text results in `report.json`. Each node includes `visibleCharCount` and `visibleText`. Check `desktop-1440.png`, `desktop-1440-en.png`, `split-520.png`, `mobile-390.png`, and `controls-spawned-1440.png`. Check `before-desktop-1440.png` and `before-split-520.png` when you supplied a baseline. Require exit code `0` for the candidate gate.

## Responsive SVG and focused nodes

On Boat run `python3 site/.agents/skills/verify/scripts/responsive_nodes_live.py /tmp/atelier-responsive --catalog`. Add `--before /path/to/previous/dist` for matching captures at 591 × 899. The baseline path includes the samples directory.

With the catalog switch, check all eight sample drawings and all 68 styles at their starting value and both endpoints. Read `responsive.json` and inspect each focused capture. Require 12 reachable nodes and 20 connections after opening the four controls and the craft catalog. Check the center of each control connection against the rendered panel height. The original front drawing and the adjusted 93 cm silhouette must stay transparent and uncropped even when locked. Check the 50.9% view and the switch back from local 3D. Inspect the mobile viewport after input focus. The test isolates network calls and does not establish hosted try-on results. For the bundled technical-flat control, select the isolated sample 10 approved detail in Views and Send, require transparent framing, bounded drawings, unique SVG IDs, visible and accessible inferred-side provenance, and working navigation on the delivery detail slot. This fixture reuses the repository plate and never calls a paid model.

## Legacy single road and same-stage options

This existing harness assumes a sequential stepper and six main links. Use it for pre-T2 builds.

Use a built checkout on Boat with Node 22+, Python Playwright, Chromium and CJK fonts.
Run from the project root. Supply the previous build's `dist/app` directory for matched captures.
Omit `--before` for a routine check.

```bash
python3 site/.agents/skills/verify/scripts/flora_options_live.py /tmp/atelier-gate-flora --before /path/to/previous/dist/app
```

The verifier starts an isolated Local Studio on loopback. Each sample uses its own browser storage.
Read `checks.json` and the process result. Check all seven stages and the six main links.
Click or drag the plus button. Cancel a drag and drop on another stage. Neither action should add a node.
Compare, adopt, remove and undo. Inspect the original coordinates on return to the canvas.
Check camera, keys, touch, sample switching, immediate reload, three back images and five fabrics.
Confirm that a saved try-on or delivery restores its five inputs while retaining newer edits.
Check the explicit local review marker on the restored look and verify that the ZIP stays a draft.
Run `--only resilience` for 27 view choices, storage failure, blocked popups and ZIP download recovery.
Inspect both languages and themes across the seven viewport sizes. Compare the initial view,
single mannequin and plus action in the matching before/after captures.

Generation responses use sample images to exercise independent requests, cancellation and failure.
This check makes no paid generation calls. It downloads real draft ZIPs and opens the real gallery
from the isolated API. Compare image bytes, digests, stock or material reference, measurements,
crafts and local checks against the adopted choices. The fit model gives a parametric preview.
This check does not establish native CLO simulation or designer sign-off.

Use `?view=classic` for the existing project, stock reader and unified act checks below.
The default `/app` opens the seven-stage canvas.

## Local 3D elastic cuff

On the built app open `/app/?view=classic&dev=1&lang=zh-CN&preset=clo-sya0942`. Select 面料拼料 → 专注读 → 局部 3D → 皮筋袖口. Keep the default camera and fabric. Wait for the four thumbnails. Evaluate the contents of `scripts/local3d_cuff_live.js` in this tab. The probe checks the gathered silhouette in the main canvas and every thumbnail. Select 1.8× and press minus once. Repeat the probe at 1.7×. Leave the sample unlocked. This is a visual regression check. Verify the solver separately before reporting hardware acceleration.

## Stock, construction and measurements

Run the Chromium commands on Boat from a checkout with the candidate `dist/`. The workbench verifier intercepts evaluation requests with fixture hints. The browser still fetches the real compiled stock index and uses the real reader and workspace.

```bash
node site/.agents/skills/verify/scripts/site_app_live.mjs
python3 site/.agents/skills/verify/scripts/stock_shirt_live.py dist /tmp/atelier-gate-candidate
python3 site/.agents/skills/verify/scripts/unified_acts_live.py dist /tmp/atelier-gate-unified
```

Read the stock index as JSON over HTTP. Check the unique selectable cards and the 15 material presets. Query the reader by color card, SPU, name and fiber. Confirm the elastic filter, risk labels, the selected block and the empty result for a service charge. Exercise wind, gravity and hand tug in the built-in illustration.

Read an 88% hint before clicking any choice. Check that both ends of the confidence range fold. Reveal the folded choices and choose a construction. Read the refreshed hints and the construction, volume, cuff and interlining in the next evaluation request.

Check M chest bands including `90.5`. Apply a T-shirt suggestion and compare the other seven points. Change the base size to L and check that it has no M classification. Read back the locked source and the eight points from the evaluation request. Switch to shirt. Compare the automatic chest value after a fabric change and the retained manual armhole value. Check that `20.5` fits on the 390 px reader and highlights its guide. Block a fabric change that would violate a locked shirt's chest minimum.

Exercise Mac trackpad pan vs. pinch zoom on the 2D canvas (`data-nav-mode="trackpad"`): confirm vertical (`deltaX === 0`) and diagonal two-finger swipes pan without altering `data-canvas-scale`, `ctrlKey` pinch zooms smoothly, immediate post-pinch trailing drift is absorbed, and the `data-nav-mode-toggle` switches cleanly between `trackpad` and `mouse`. Confirm both 3D Lite Viewer canvases (cloth physics & Mia garment) isolate two-finger pan and pinch zoom from the outer 2D canvas. On `390 px` mobile viewports, confirm visible mobile zoom controls (`data-mobile-zoom-controls="true"`), visible `工艺卡` trigger, 2-finger touch pinch-zoom on the 2D canvas, and `>= 16 px` font-size on mobile search/POM inputs to prevent iOS Safari focus auto-zoom.

Capture light and dark screenshots at 1280 and 390 px. Compare the candidate screenshots with the same preset and reader in the previous build. The production run reads the deployed app and stock index with the developer header. It uses the same evaluation fixture to avoid provider calls.

```bash
python3 site/.agents/skills/verify/scripts/stock_shirt_live.py dist /tmp/atelier-gate-production --origin https://atelier-gate.vercel.app
```

Regenerate the stock index from an audited v2 snapshot when the source changes. The compiler reports the number of input rows, in-stock rows, excluded service charges and material presets. The build ships the projected index in `dist/app/data/`.

```bash
node scripts/compile-stock-catalog.mjs /path/to/fabric_library_4392_v2.json
pnpm build
```

## Pattern atlas

On Boat run `python3 site/.agents/skills/verify/scripts/atlas_live.py dist proof --before old` with a previous build under old. Read back the matched captures and app.json. Exercise the Simon collar stand, a failing sleeve reading, its correction, removal, reload and a pocket tag. Resize a pocket study and reopen it after reload. Check incomplete, failing and corrected needle records. Compare the pocket and needle views with the previous build. Require zero page errors and failed responses. Run the stock reader on the same build.
