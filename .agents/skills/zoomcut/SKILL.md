---
name: zoomcut
description: "Record and cut polished, flicker-free Screen Studio style product demo, feature walkthrough, and user-journey MP4 videos from live web apps or raw captures, with subpixel cubic zoom-in/out camera framing, locked CFR anti-flicker rendering, cursor effects, clean cuts, and mathematical f(t) playback control. Make sure to use this skill whenever the user wants to record a product or feature video, capture a user-flow walkthrough or verification reel, add zoom-in/out framing, trim or speed-ramp a raw UI recording, or drive playback with f(t) (including 录视频、产品演示视频、操作录屏、剪辑录屏) — even if they only ask to 'record a video' without naming Screen Studio, zoom, f(t), or Playwright. Do not use for interactive HTML/React demos, static screenshots, AI text-to-video generation, general media transcoding, or E2E tests without a video deliverable."
metadata:
  short-description: Screen Studio zoom-in/out & f(t) video cutter
---

# ZoomCut — Screen Studio `f(t)` Video Recorder

Turn a requested `[CONTENT]` target into a verified, Screen Studio style MP4 video driven by a real user history, mathematical `f(t)` playback control, smooth zoom-in/out camera curves, and clean raw-video cutting.

Use [scripts/studio_ft_engine.py](./scripts/studio_ft_engine.py) for the reusable Playwright pointer helpers, `FTController`, raw-video cutting, anti-flicker subpixel cubic `perspective` rendering, automated `check-flicker` verification, filmstrip extraction, and `f(t)` + `z(t)` SVG plotting. Read [references/authoring-guide.md](./references/authoring-guide.md) when authoring a new recorder script or JSON cut plan.

## 1. Preflight & Hygiene

1. Check dependencies first without launching a browser:
   ```bash
   python3 .agents/skills/zoomcut/scripts/studio_ft_engine.py check-env
   ```
   Confirm `ffmpeg`, `ffprobe`, `perspective_ok`, and `playwright_ok` are ready.
2. **Thermal & remote-sandbox hygiene**: on fanless laptops (such as MacBook Air), offload heavy Playwright headless recording and FFmpeg rendering to a remote **Boat VM** sandbox (`boat new` / `boat files` / `boat exec`) instead of running local headless Chrome + FFmpeg encoding.
3. Confirm the live target URL (`APP_URL`, e.g., a running local dev server or explicitly requested staging/production URL). Never fabricate UI states or mock outcomes unless the user explicitly asks for a fixture.
4. Follow project telemetry & security rules:
   - Never read, print, or commit `.env.local` or secret values.
   - When targeting `https://atelier-gate.vercel.app`, claim developer identity (`?dev=1`, `Cookie: ag_dev=1`, or `-H "X-Atelier-Dev: 1"`) so verification captures do not pollute external funnel metrics.

## 2. Design the User History (`B1..Bn`)

Structure `[CONTENT]` as a coherent 3–6 beat real-user journey rather than disconnected feature clicks:

- **B1 — Context & Entry**: establish the starting screen cleanly with zero loading spinners or tour popovers.
- **B2..B(n-1) — Core Decisions & Actions**: perform real clicks, comparisons, uploads, or state transitions that visibly change the product state.
- **Bn — Payoff & Proof**: reveal the resulting artifact, handoff, summary, or verified final state at full context (`zoom = 1.00`) long enough to read clearly.

Inspect real DOM selectors, accessible names, and layout coordinates before scripting. Keep UI copy clean and assert zero leaked internal/developer tokens when the product surface is customer-facing.

## 3. Control Play with `f(t)`

Use a mathematical progress and health function `f(t)` in `[0, 1]` to govern both recording progression and final playback pacing:

```text
f(t) = H(t) * sum(w_i * m_i(t))
```

- **Health gate `H(t)`**: `1.0` only while `console.error == 0`, `pageerror == 0`, horizontal overflow `scrollWidth - innerWidth <= 0`, and all content-specific invariants hold; otherwise `0.0`.
- **Milestone weights `w_i`**: assign positive weights across the user-history milestones `m_i(t) in [0, 1]` via `FTController(weights)`.
- **State-gated play**: advance between beats only after verifying actual DOM/network readiness (`wait_for_selector`, `wait_for_function`, `expect_response`, `expect_download`), then sample `ft.sample(phase, milestones, health_ok)` so `f(t)` rises monotonically across the journey.
- **Playback & camera coupling**: drive each beat's cut window `(raw_start, raw_end)`, playback speed `speed`, and Screen Studio camera curve `C(t) = (z(t), fx(t), fy(t))` directly from beat transitions and real `norm_center(locator)` coordinates:
  - Establishing / payoff beats: `z = 1.00`, centered `(0.50, 0.50)`, `speed = 1.0`.
  - Action / comparison beats: smooth C2 cosine ease-in to `z = 1.35..1.55` on the active element (`make_focus_kfs(...)`), hold through interaction, ease back out at beat completion.
  - Routine waits / scrolling: compress cleanly with `speed = 1.25..2.0` or cut dead idle spans completely.

## 4. Record Raw Footage (Playwright)

1. Launch Chromium at `1440x900` (`record_video_dir` pointing to a scratch directory so the raw `.webm` stays untouched as ground truth).
2. Inject `CURSOR_HALO_INIT_SCRIPT` via `page.add_init_script(...)` to show the Screen Studio cursor halo and click ripple.
3. Navigate, wait for `networkidle` and target selectors, dismiss any onboarding tour, and allow initial paint to settle **before** calling `ft.mark_story_start()` and recording `b1_start = ft.now_raw()`.
4. Use `smooth_move(page, cursor, center_of(locator))` for natural cubic-eased pointer trajectories between actions.
5. Capture `wall_close = ft.now_raw()` immediately before `ctx.close()` so the cutter can compensate for Playwright's WebM startup delay (`pts_drift = max(0, wall_close - raw_dur)`).

## 5. Cut Raw Video & Render Screen Studio Output

Pass the raw `.webm`, `wall_close`, `ft.cut_segments`, `ft.samples`, and boolean `predicates` to `process_recording(...)` (or run `python3 scripts/studio_ft_engine.py render --plan cut_plan.json`).

The engine performs three deterministic passes:

1. **Raw cutting & timeline alignment**: subtracts `pts_drift`, trims each beat cleanly (`trim`, `setpts=(PTS-STARTPTS)/speed`, constant `30fps`), concatenates `cut-raw-30fps.mp4`, measures exact `ffprobe` segment durations, and remaps both camera keyframes and `f(t)` samples to exact cut-timeline timestamps (`t_cut`).
2. **Anti-flicker Screen Studio framing & subpixel zoom**: stabilizes micro-drifts across steady focus holds (`stabilize_camera_keyframes`), compiles piecewise C2 cosine-eased floating-point corner curves `(xL, yT, xR, yB)` for FFmpeg `perspective` (`interpolation=cubic:eval=frame:sense=source`) in `rgba` (avoiding `zoompan`'s integer pixel truncation and 4:2:0 chroma shimmer), locks every input stream (`backdrop`, `cut-raw`, `mask`, `pill`) to identical `-framerate {fps}` and `settb=1/{fps},setpts=N` with `-fps_mode cfr` (preventing 5 Hz 25fps-vs-30fps duplicate/drop stutter), scales cleanly via Lanczos to `1344x840`, masks an `18px` rounded bezel over a soft-shadowed studio backdrop (`warm_editorial` or `dark_studio`), adds a synced bottom progress bar, and encodes `libx264` (`crf 18`, `yuv420p`, `+faststart`).
3. **Verification artifacts & automated anti-flicker gate**: runs `verify_anti_flicker(...)` automatically on motion and hold windows (adding `anti_flicker` metrics and `anti_flicker_gate` to predicates), then outputs `<stem>.mp4`, `<stem>-poster.jpg`, 6-frame `<stem>-filmstrip.png`, dual-axis `<stem>-ft-curve.svg` (`f(t)` + `z(t)`), and `<stem>-ft-trace.json`.

## 6. Verify Before Delivering

Verify all five layers before reporting completion:

1. **Mathematical gate**: `all_passed == true`, `f_t_final >= 0.99`, `health == 1.0` on every sample, and `console_errors` / `fatal_errors` empty.
2. **Anti-flicker gate**: confirm `anti_flicker.passed == true`, `anti_flicker.cfr_ok == true`, `anti_flicker.stutter_drops == 0`, and `anti_flicker.hold_shimmer_jolts == 0` in `<stem>-ft-trace.json` (or run `python3 .agents/skills/zoomcut/scripts/studio_ft_engine.py check-flicker <stem>.mp4 --trace <stem>-ft-trace.json`).
3. **Cut & codec gate**: check `<stem>-ft-trace.json` for positive `cut_saved_s` (dead startup/gaps trimmed), `codec == "h264"`, `pix_fmt == "yuv420p"`, and expected dimensions/duration.
4. **Visual frame gate**: open and inspect `<stem>-filmstrip.png` and `<stem>-ft-curve.svg`. Verify the first frame is clean (no splash/blank load), zoomed regions stay centered and legible without clipping active controls, and the payoff beat is clear.
5. **Delivery scope**: keep outputs in the requested artifact or output directory by default. Copy into repo video folders (`videos/`, `deploy/app/site/videos/`, `deploy/app/site/posters/`) or deploy only when explicitly requested.
