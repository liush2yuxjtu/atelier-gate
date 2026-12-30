#!/usr/bin/env node
/**
 * Live loopback runtime verifier for Atelier Gate built marketing site + /app SPA (deploy/app/dist/).
 *
 * Serves dist/ on an ephemeral 127.0.0.1:0 loopback port honoring vercel.json cleanUrls
 * and /app/* SPA rewrites, verifies HTTP routes, assets, security/funnel boundaries, and
 * executes a headless Chromium Playwright smoke check (unless --no-browser is passed).
 */

import http from "node:http";
import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, "../../../../..");
const DIST_DIR = join(APP_ROOT, "dist");
const NO_BROWSER = process.argv.includes("--no-browser");
const vercelConfig = JSON.parse(await readFile(join(APP_ROOT, "vercel.json"), "utf8"));

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
};

function check(name, cond, detail = "") {
  if (!cond) {
    throw new Error(`FAIL [${name}] ${detail}`.trim());
  }
  console.log(`PASS [${name}] ${detail}`.trim());
}

function resolveSafeFile(baseDir, relPath) {
  if (relPath.includes("\0")) return null;
  const cleaned = relPath.replace(/^\/+/, "");
  const root = resolve(baseDir);
  const target = resolve(root, cleaned);
  if (target !== root && !target.startsWith(root + sep)) return null;
  return target;
}

async function isFile(filePath) {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

function createDistServer() {
  let genSeq = 0;
  let activeGen = 0;
  let maxConcurrentGen = 0;

  const server = http.createServer(async (req, res) => {
    const method = req.method || "GET";
    const rawPath = (req.url || "/").split("?")[0];

    // Offline loopback stubs for /app SPA interactive multi-thread checks (zero paid calls)
    if (method === "POST" && (rawPath === "/api/evaluate" || rawPath === "/api/generate-approval-image")) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      let body = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {
        body = {};
      }
      if (rawPath === "/api/evaluate") {
        const payload = JSON.stringify({
          provider: "luna-decisions",
          gates: {
            views: 0.9,
            color: 0.9,
            fabric: 0.4,
            trim: 0.9,
            sleeve: 0.9,
            silhouette: 0.9,
            closure: 0.9,
            pattern: 0.9,
          },
          nextElement: "fabric_drape",
          confidence: 0.9,
          label: "Fabric Drape",
          reasoning: "Offline loopback verification stub",
          optionHints: {},
        });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(payload);
        return;
      }

      const idx = ++genSeq;
      activeGen += 1;
      if (activeGen > maxConcurrentGen) maxConcurrentGen = activeGen;
      const delayMs = idx === 1 ? 1800 : 900;
      await new Promise((r) => setTimeout(r, delayMs));
      activeGen -= 1;

      const presetId = body.presetId || "final_signoff";
      const garmentId = body?.garment?.id || `g-${idx}`;
      const artifact = {
        id: `stub-${garmentId}-${idx}`,
        presetId,
        group: "final_handoff",
        specRole: "different_angle",
        storyCode: "US-17",
        focusLabel: `Stub ${garmentId}`,
        promptSummary: "Offline loopback render stub",
        imageUrl: TINY_PNG_DATA_URL,
        mime: "image/png",
        bytes: 68,
        model: "gpt-6-luna",
        size: "1024x1536",
        createdAt: 1797300000000 + idx,
        latencyMs: delayMs,
        status: "pending",
      };
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ candidates: [artifact], ...artifact }));
      return;
    }

    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    if (rawPath.includes("..") || rawPath.toLowerCase().includes("%2e%2e")) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(rawPath);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
      return;
    }

    // Replicate vercel.json rewrites + cleanUrls on dist/.
    let candidate = null;
    if (pathname === "/app" || pathname === "/app/") {
      candidate = resolveSafeFile(DIST_DIR, "app/index.html");
    } else if (
      pathname.startsWith("/app/") &&
      !pathname.startsWith("/app/assets/") &&
      !pathname.startsWith("/app/data/") &&
      !pathname.startsWith("/app/samples/")
    ) {
      candidate = resolveSafeFile(DIST_DIR, "app/index.html");
    } else {
      const direct = resolveSafeFile(DIST_DIR, pathname === "/" ? "index.html" : pathname);
      if (direct && (await isFile(direct))) {
        candidate = direct;
      } else {
        const cleanHtml = resolveSafeFile(DIST_DIR, `${pathname.replace(/\/+$/, "")}.html`);
        const dirIndex = resolveSafeFile(DIST_DIR, `${pathname.replace(/\/+$/, "")}/index.html`);
        if (cleanHtml && (await isFile(cleanHtml))) {
          candidate = cleanHtml;
        } else if (dirIndex && (await isFile(dirIndex))) {
          candidate = dirIndex;
        }
      }
    }

    if (!candidate || !(await isFile(candidate))) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const data = await readFile(candidate);
    const mime = MIME_TYPES[extname(candidate).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": mime,
      "Content-Length": String(data.length),
      "Cache-Control": "no-cache",
    });
    if (method === "HEAD") res.end();
    else res.end(data);
  });
  server.getStats = () => ({ genSeq, maxConcurrentGen });
  return server;
}

function sendHttp({ port, method = "GET", path }) {
  return new Promise((resolvePromise, rejectPromise) => {
    const req = http.request(
      { host: "127.0.0.1", port, method, path, headers: { "X-Atelier-Dev": "1" }, timeout: 10_000 },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const raw = Buffer.concat(chunks);
          resolvePromise({
            status: res.statusCode,
            headers: res.headers,
            raw,
            text: raw.toString("utf8"),
          });
        });
      },
    );
    req.on("error", rejectPromise);
    req.on("timeout", () => req.destroy(new Error(`Timeout on ${method} ${path}`)));
    req.end();
  });
}

async function runBrowserCheck(port) {
  const pyCode = `
import json, sys
from playwright.sync_api import sync_playwright

port = int(sys.argv[1])
base = f"http://127.0.0.1:{port}"
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, extra_http_headers={"X-Atelier-Dev": "1"})
    page = ctx.new_page()
    page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))

    # 1. Marketing home + language toggle
    resp = page.goto(f"{base}/", wait_until="domcontentloaded", timeout=20000)
    assert resp and resp.status == 200, f"home status={resp.status if resp else None}"
    initial_lang = page.locator("html").get_attribute("lang") or ""
    toggle = page.locator('[data-lang-toggle="true"]').first
    toggle.wait_for(state="visible", timeout=10000)
    toggle.click()
    page.wait_for_timeout(200)
    toggled_lang = page.locator("html").get_attribute("lang") or ""
    assert toggled_lang != initial_lang, f"lang did not toggle: {initial_lang} -> {toggled_lang}"
    # Switch back to English before /app checks so P0-1 & P0-3 English guards execute in en locale
    toggle.click()
    page.wait_for_timeout(150)

    # 2. /app?dev=1 React SPA mount + dev claim persistence & URL strip + flow-first multi-thread check
    resp_app = page.goto(f"{base}/app?dev=1", wait_until="networkidle", timeout=25000)
    assert resp_app and resp_app.status == 200, f"app status={resp_app.status if resp_app else None}"
    page.wait_for_function("() => (document.getElementById('root')?.innerText || '').trim().length > 20", timeout=15000)
    page.wait_for_function("() => !window.location.search.includes('dev=1')", timeout=10000)
    dev_claim = page.evaluate("() => window.localStorage.getItem('ag_dev_claim')")
    cookies = page.evaluate("() => document.cookie")
    root_len = page.evaluate("() => (document.getElementById('root')?.innerText || '').trim().length")
    assert dev_claim == "1", f"expected ag_dev_claim=1, got {dev_claim!r}"
    assert "ag_dev=1" in cookies, f"expected ag_dev=1 cookie, got {cookies!r}"

    # The designer canvas is the default. Keep the classic workspace's regression
    # checks on its own route so both surfaces are exercised.
    page.locator(".fc-shell:not([inert])").wait_for()
    assert page.locator("[data-road-step]").count() == 7
    assert page.locator("[data-road-link]").count() == 6
    page.locator("[data-node-id=views] [data-add-option]").click()
    assert page.locator("[data-step=views]").count() == 2
    assert page.locator("[data-on-road=true]").count() == 7
    assert page.locator("[data-road-link]").count() == 6
    page.goto(f"{base}/app?view=classic&dev=1&lang=en", wait_until="networkidle", timeout=25000)
    # 3. Classic flow: zero background multi-thread pill on initial single-thread load
    initial_bg_pill_count = page.locator('[data-bg-threads-pill="true"]').count()
    assert initial_bg_pill_count == 0, f"expected 0 bg pills in default flow, got {initial_bg_pill_count}"
    # P0-3 regression check: draped-maxi collapsed scope pill must show Dress (not Top Only)
    page.get_by_role("button", name="Cards", exact=True).or_(
        page.get_by_role("button", name="Open preset cards menu", exact=True)
    ).first.click()
    page.get_by_role("complementary").get_by_role("button", name="Front & Back", exact=True).click()
    page.wait_for_timeout(150)
    settings_pill_text = page.locator('[data-views-action="edit_settings"]').first.inner_text()
    assert "Dress" in settings_pill_text and "Top Only" not in settings_pill_text, (
        f"P0-3 regression: draped-maxi scope pill showed wrong scope: {settings_pill_text!r}"
    )

    def trigger_single_gen():
        page.locator('button[aria-label*="细节"], button[aria-label*="detail image"]').first.click()
        page.wait_for_timeout(120)
        approval_node = page.locator('[data-canvas-node="true"]').filter(
            has=page.locator("h3", has_text="Detail Visual Sign-Off").or_(page.locator("h3", has_text="细节视觉定稿"))
        ).first
        # Keep the optional settings folded. The batch button can precede
        # the single-view action when a preset already has a back photo.
        gen_btn = approval_node.get_by_role("button", name="Generate A/B")
        gen_btn.wait_for(state="visible", timeout=5000)
        gen_btn.press("Enter")

    # 4. Trigger generation on Project A (draped-maxi), immediately switch to Project B while A is in-flight
    trigger_single_gen()
    page.wait_for_function(
        "() => window.__ATELIER_MACHINES__?.snapshot()?.visualApproval?.phase === 'generating'",
        timeout=5000,
    )

    sample_select = page.locator("header select").first
    sample_select.select_option("ivory-corset")
    page.wait_for_function(
        "() => window.__ATELIER_MACHINES__?.snapshot()?.threads?.activeThreadId === 'ivory-corset'",
        timeout=5000,
    )
    bg_running_after_switch = page.evaluate(
        "() => window.__ATELIER_MACHINES__.snapshot().threads.backgroundRunningCount"
    )
    bg_pill_visible = page.locator('[data-bg-threads-pill="true"]').is_visible()
    assert bg_running_after_switch == 1, f"expected 1 background running thread, got {bg_running_after_switch}"
    assert bg_pill_visible, "expected quiet background activity pill to appear when another thread is generating"

    # 5. Start a second CONCURRENT generation on Project B (ivory-corset) while Project A is still generating
    trigger_single_gen()
    page.wait_for_function(
        "() => { const s = window.__ATELIER_MACHINES__?.snapshot(); return s?.visualApproval?.phase === 'generating' || s?.detailBatch?.phase === 'generating'; }",
        timeout=5000,
    )

    # 6. Fork a parallel direction on ivory-corset while BOTH draped-maxi and ivory-corset run in background
    page.locator('[data-fork-direction="true"]').click()
    page.wait_for_function(
        "() => window.__ATELIER_MACHINES__?.snapshot()?.threads?.activeThreadId?.startsWith('ivory-corset__dir-b-')",
        timeout=5000,
    )
    # P0-1 regression check: forked direction in English mode must never leak raw Chinese sample title
    forked_card_title = page.evaluate("""() => {
        const h = document.querySelector('[data-canvas-node="true"] h3, [data-canvas-node="true"] h2');
        return (h?.innerText || '').trim();
    }""")
    assert not any("\\u4e00" <= ch <= "\\u9fff" for ch in forked_card_title), (
        f"P0-1 regression: CJK leaked in forked English card title: {forked_card_title!r}"
    )
    sibling_count = page.evaluate(
        "() => window.__ATELIER_MACHINES__.snapshot().threads.siblingDirectionCount"
    )
    assert sibling_count == 2, f"expected 2 sibling directions after fork, got {sibling_count}"

    # 7. Wait for BOTH background renders to finish silently and mark unread completions
    page.wait_for_function(
        "() => { const b = window.__ATELIER_MACHINES__?.snapshot()?.threads?.byId; const dDone = b?.['draped-maxi']?.approvalPhase === 'pending_review' || b?.['draped-maxi']?.batchPhase === 'pending_review'; const iDone = b?.['ivory-corset']?.approvalPhase === 'pending_review' || b?.['ivory-corset']?.batchPhase === 'pending_review'; return Boolean(dDone && iDone); }",
        timeout=12000,
    )
    draped_unread = page.evaluate(
        "() => window.__ATELIER_MACHINES__.snapshot().threads.byId['draped-maxi'].hasUnreadCompletion"
    )
    assert draped_unread is True, f"expected draped-maxi hasUnreadCompletion=True, got {draped_unread}"

    # 8. Jump back to draped-maxi via the quiet pill popover and verify result is preserved & unread cleared
    page.locator('[data-bg-threads-pill="true"]').click()
    page.locator('[data-bg-threads-popover="true"] button').first.click()
    page.wait_for_function(
        "() => window.__ATELIER_MACHINES__?.snapshot()?.threads?.activeThreadId === 'draped-maxi'",
        timeout=5000,
    )
    restored_snap = page.evaluate("() => window.__ATELIER_MACHINES__.snapshot()")
    assert restored_snap["visualApproval"]["phase"] == "pending_review", "expected restored pending_review on draped-maxi"
    assert restored_snap["threads"]["byId"]["draped-maxi"]["hasUnreadCompletion"] is False, "expected unread cleared on return"
    # 9. Multi-resolution responsive geometry sweep (zero header overflow/wrap, zero bottom dock collision)
    responsive_issues = []
    for rw, rh in [(375, 812), (540, 860), (768, 1024), (1024, 768), (1280, 720), (1440, 900), (1920, 1080)]:
        page.set_viewport_size({"width": rw, "height": rh})
        page.wait_for_timeout(120)
        v_issues = page.evaluate("""() => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const out = [];
            const header = document.querySelector('header');
            if (header) {
                const kids = Array.from(header.children).map(el => el.getBoundingClientRect());
                if (kids.length >= 2) {
                    if (kids[0].right > kids[1].left - 4 && Math.abs(kids[0].top - kids[1].top) < 30) {
                        out.push('header_overlap');
                    }
                    if (kids[1].right > vw + 1) out.push('header_right_overflow');
                    if (kids[1].height > 58) out.push('header_right_wrapped');
                }
                for (const ctrl of header.querySelectorAll('button, select')) {
                    const r = ctrl.getBoundingClientRect();
                    if (r.width === 0 || r.height === 0) continue;
                    if (r.right > vw + 1) out.push('ctrl_clip:' + (ctrl.innerText || '').trim());
                    if (r.height > 46) out.push('ctrl_wrap:' + (ctrl.innerText || '').trim());
                }
            }
            const bottomUis = Array.from(document.querySelectorAll('[data-canvas-ui="true"]'))
                .filter(el => el.tagName !== 'HEADER')
                .map(el => el.getBoundingClientRect())
                .filter(r => r.width > 0 && r.height > 0 && r.bottom > vh * 0.5);
            for (let i = 0; i < bottomUis.length; i++) {
                for (let j = i + 1; j < bottomUis.length; j++) {
                    const ox = Math.min(bottomUis[i].right, bottomUis[j].right) - Math.max(bottomUis[i].left, bottomUis[j].left);
                    const oy = Math.min(bottomUis[i].bottom, bottomUis[j].bottom) - Math.max(bottomUis[i].top, bottomUis[j].top);
                    if (ox > 4 && oy > 4) out.push('bottom_ui_collision');
                }
            }
            return out;
        }""")
        if v_issues:
            responsive_issues.append(f"{rw}x{rh}:{','.join(v_issues)}")
    assert not responsive_issues, f"responsive layout regressions: {responsive_issues}"
    assert not errors, f"uncaught pageerrors: {errors}"

    print(json.dumps({
        "initialLang": initial_lang,
        "toggledLang": toggled_lang,
        "appRootTextLen": root_len,
        "devClaim": dev_claim,
        "hasDevCookie": "ag_dev=1" in cookies,
        "initialBgPillCount": initial_bg_pill_count,
        "bgRunningAfterSwitch": bg_running_after_switch,
        "siblingCountAfterFork": sibling_count,
        "drapedBackgroundUnread": draped_unread,
        "restoredApprovalPhase": restored_snap["visualApproval"]["phase"],
        "responsiveViewportsChecked": 7,
        "responsiveIssues": len(responsive_issues),
        "pageErrors": len(errors),
    }))
    browser.close()
`;

  const proc = await new Promise((resolvePromise, rejectPromise) => {
    const child = spawn("python3", ["-c", pyCode, String(port)], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      rejectPromise(new Error("Headless Chromium check timed out after 60s"));
    }, 60_000);
    child.stdout.on("data", (d) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolvePromise({ status: code, stdout, stderr });
    });
  });
  if (proc.status !== 0) {
    throw new Error(
      `Headless Chromium check failed (rc=${proc.status}):\n${proc.stdout || ""}\n${proc.stderr || ""}`.trim(),
    );
  }
  const summary = JSON.parse(proc.stdout.trim().split("\n").pop() || "{}");
  check(
    "chromium_dom_locale_dev_claim",
    summary.devClaim === "1" && summary.hasDevCookie === true && summary.pageErrors === 0 && summary.appRootTextLen > 20,
    `lang=${summary.initialLang}->${summary.toggledLang} rootTextLen=${summary.appRootTextLen} pageErrors=${summary.pageErrors}`,
  );
  check(
    "chromium_flow_first_multithread",
    summary.initialBgPillCount === 0 &&
      summary.bgRunningAfterSwitch === 1 &&
      summary.siblingCountAfterFork === 2 &&
      summary.drapedBackgroundUnread === true &&
      summary.restoredApprovalPhase === "pending_review",
    `initialBgPill=${summary.initialBgPillCount} bgRunning=${summary.bgRunningAfterSwitch} siblings=${summary.siblingCountAfterFork} unread=${summary.drapedBackgroundUnread} restored=${summary.restoredApprovalPhase}`,
  );
  check(
    "chromium_responsive_7_viewports",
    summary.responsiveViewportsChecked === 7 && summary.responsiveIssues === 0,
    `viewports=${summary.responsiveViewportsChecked} issues=${summary.responsiveIssues}`,
  );
}

// Ensure dist/ exists before starting server
if (!(await isFile(join(DIST_DIR, "index.html"))) || !(await isFile(join(DIST_DIR, "app/index.html")))) {
  throw new Error(`Missing built dist/ in ${DIST_DIR}. Run 'pnpm build' in deploy/app first.`);
}

check(
  "vercel_preserves_app_slash_variants",
  vercelConfig.trailingSlash === undefined,
  "Vercel must serve /app and /app/ directly",
);

const server = createDistServer();
try {
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  check("dist_loopback_server_bound", port > 0, `http://127.0.0.1:${port}`);

  // 1. Marketing pages
  for (const route of ["/", "/changelog", "/compare", "/blog"]) {
    const res = await sendHttp({ port, path: route });
    check(
      `route_${route === "/" ? "home" : route.slice(1)}_200`,
      res.status === 200 &&
        res.text.includes('data-lang-toggle="true"') &&
        !res.text.includes("fonts.googleapis.com") &&
        !res.text.includes("fonts.gstatic.com"),
      `status=${res.status} bytes=${res.raw.length}`,
    );
  }

  // 2. /app and deep-link SPA rewrite + referenced JS/CSS bundles
  const appRes = await sendHttp({ port, path: "/app" });
  check(
    "route_app_200",
    appRes.status === 200 && appRes.text.includes('<div id="root"></div>'),
    `status=${appRes.status} bytes=${appRes.raw.length}`,
  );

  const appSlashRes = await sendHttp({ port, path: "/app/" });
  check(
    "route_app_trailing_slash_200",
    appSlashRes.status === 200 && appSlashRes.text === appRes.text,
    `status=${appSlashRes.status}`,
  );

  const deepRes = await sendHttp({ port, path: "/app/deep-link-probe" });
  check(
    "route_app_deeplink_rewrite_200",
    deepRes.status === 200 && deepRes.text === appRes.text,
    `status=${deepRes.status}`,
  );

  const assetRefs = Array.from(appRes.text.matchAll(/(?:src|href)="(\/app\/assets\/[^"]+)"/g), (m) => m[1]);
  check("app_bundle_refs_present", assetRefs.length >= 2, `assets=${assetRefs.length}`);
  for (const assetPath of assetRefs) {
    const assetRes = await sendHttp({ port, path: assetPath });
    check(
      `app_asset_${assetPath.split("/").pop()}`,
      assetRes.status === 200 && assetRes.raw.length > 0,
      `status=${assetRes.status} bytes=${assetRes.raw.length}`,
    );
  }

  const atlas = await sendHttp({ port, path: "/app/data/check-garment.html?gate=1" });
  check("atlas_offline_draft", atlas.status === 200 && atlas.headers["content-type"]?.includes("text/html") &&
    atlas.text.includes("fs:simon/simon.collarStand") && atlas.text.includes("check-garment.reference.v1") &&
    atlas.text.includes('"axis":"V5"') && !/<script[^>]*\bsrc=/i.test(atlas.text));
  const stockRes = await sendHttp({ port, path: "/app/data/company-stock-v2.json" });
  check("stock_index_200_json", stockRes.status === 200 &&
    stockRes.headers["content-type"]?.includes("application/json"));
  const stock = JSON.parse(stockRes.text);
  check("stock_index_stock_and_presets", stock.format === 2 && stock.entries.length === 3082 &&
    new Set(stock.entries.map((entry) => entry.colorCard)).size === stock.entries.length &&
    new Set(stock.entries.map((entry) => entry.preset)).size === 15 &&
    !stock.entries.some(({ colorCard }) => colorCard === "S00010907" || colorCard === "S00010535"));

  // 3. Static metadata, telemetry script, styles, and sample media
  for (const staticPath of ["/telemetry.js", "/styles.css", "/llms.txt", "/robots.txt", "/sitemap.xml"]) {
    const res = await sendHttp({ port, path: staticPath });
    check(
      `static_${staticPath.slice(1)}`,
      res.status === 200 && res.raw.length > 0,
      `status=${res.status} bytes=${res.raw.length}`,
    );
  }

  const sampleRes = await sendHttp({ port, path: "/samples/04/front.jpg" });
  const b = sampleRes.raw;
  const isJpeg = b.length > 12 && b[0] === 0xff && b[1] === 0xd8;
  const isPng = b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isWebp =
    b.length > 12 &&
    b.toString("ascii", 0, 4) === "RIFF" &&
    b.toString("ascii", 8, 12) === "WEBP";
  const imageFmt = isJpeg ? "jpeg" : isPng ? "png" : isWebp ? "webp" : "unknown";
  check(
    "sample_fixture_image",
    sampleRes.status === 200 && (isJpeg || isPng || isWebp),
    `format=${imageFmt} bytes=${b.length}`,
  );

  // 4. Adversarial probes: /funnel must be 404, traversal blocked, POST -> 405
  const funnelRes = await sendHttp({ port, path: "/funnel" });
  check("probe_public_funnel_404", funnelRes.status === 404, `status=${funnelRes.status}`);

  const funnelIndexRes = await sendHttp({ port, path: "/funnel/index.html" });
  check("probe_public_funnel_index_404", funnelIndexRes.status === 404, `status=${funnelIndexRes.status}`);

  const privateSkill = await sendHttp({ port, path: "/.agents/skills/verify/SKILL.md" });
  check("probe_internal_skill_not_served", privateSkill.status === 404, `status=${privateSkill.status}`);

  const privateDir = await sendHttp({ port, path: "/.agents/" });
  check("probe_internal_skill_directory_not_served", privateDir.status === 404, `status=${privateDir.status}`);

  const presetCatalog = await sendHttp({ port, path: "/preset-ids.js" });
  check("route_preset_catalog_200", presetCatalog.status === 200 && presetCatalog.text.includes("clo-myz0571"));

  const traversalRes = await sendHttp({ port, path: "/../package.json" });
  check(
    "probe_path_traversal_blocked",
    traversalRes.status === 403 || traversalRes.status === 404,
    `status=${traversalRes.status}`,
  );

  const postRes = await sendHttp({ port, method: "POST", path: "/" });
  check("probe_post_method_405", postRes.status === 405, `status=${postRes.status}`);

  // 5. Real headless Chromium verification
  if (NO_BROWSER) {
    console.log("SKIP [chromium_dom_locale_dev_claim] --no-browser flag set");
  } else {
    await runBrowserCheck(port);
    const stats = server.getStats();
    check(
      "concurrent_http_image_gen",
      stats.genSeq >= 2 && stats.maxConcurrentGen >= 2,
      `totalGenCalls=${stats.genSeq} maxConcurrentInFlight=${stats.maxConcurrentGen}`,
    );
  }

  console.log("ALL_SITE_APP_LIVE_CHECKS_PASSED");
} finally {
  await new Promise((resolveClose) => server.close(() => resolveClose()));
}
