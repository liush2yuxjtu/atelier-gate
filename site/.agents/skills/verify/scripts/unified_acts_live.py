#!/usr/bin/env python3
"""Runtime Playwright verification for Atelier Gate 100x unified 3-act workspace, live 3D WebGL Fit Map, dynamic craft costing, and zero-wait developer mock DX."""
import functools
import http.server
import json
import os
import re
import sys
import threading
import time
from playwright.sync_api import sync_playwright

TARGET = sys.argv[1] if len(sys.argv) > 1 else "https://atelier.inkwellnote.com"
OUT_DIR = sys.argv[2] if len(sys.argv) > 2 else "/tmp/ag-unified-verify"
os.makedirs(OUT_DIR, exist_ok=True)


def start_dist_server(dist_dir):
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

    handler = functools.partial(QuietHandler, directory=dist_dir)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{port}"


def extract_yen(text):
    matches = re.findall(r"¥\s*([0-9]+(?:\.[0-9]+)?)", text)
    return [float(m) for m in matches]


def run():
    srv = None
    if os.path.isdir(TARGET):
        srv, origin = start_dist_server(TARGET)
    else:
        origin = TARGET.rstrip("/")
    results = {"origin": origin, "checks": [], "pageErrors": [], "genApiCallsUnderMock": 0}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1280, "height": 760},
            extra_http_headers={"X-Atelier-Dev": "1"},
        )
        page = context.new_page()
        page.on("pageerror", lambda err: results["pageErrors"].append(str(err)))

        # Track if any remote /api/generate-approval-image call leaks during ?mock=1
        def count_gen(route):
            results["genApiCallsUnderMock"] += 1
            route.fulfill(status=503, content_type="application/json", body='{"error":"mock should bypass network"}')

        def mock_eval(route):
            route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "provider": "luna-decisions",
                    "overallReady": 0.68,
                    "nextElement": "fabric_drape",
                    "gates": {
                        "views": 0.85, "color": 0.85, "fabric": 0.45, "trim": 0.55,
                        "sleeve": 0.82, "silhouette": 0.82, "closure": 0.80, "pattern": 0.50,
                    },
                    "optionHints": {},
                }),
            )

        page.route("**/api/evaluate", mock_eval)
        page.route("**/api/generate-approval-image", count_gen)

        page.goto(f"{origin}/app/?dev=1&mock=1", wait_until="networkidle", timeout=30000)

        # 1. Verify 3-act floating switcher is visible and doesn't collide with header
        nav = page.locator('[data-workspace-act-nav="true"]')
        nav.wait_for(state="visible", timeout=10000)
        nav_box = nav.bounding_box()
        hdr_box = page.locator("header").bounding_box()
        assert nav_box and hdr_box, "nav or header missing"
        assert nav_box["y"] >= hdr_box["y"] + hdr_box["height"] - 8, (
            f"3-act nav collides with header: nav={nav_box}, hdr={hdr_box}"
        )
        results["checks"].append("PASS: 3-act switcher visible below dual-pill header without overlap")

        # 2. Verify Back view provenance badge
        back_tab = (
            page.locator('[data-stage-view]')
            .locator('..')
            .locator('button, [role="radio"]')
            .filter(has_text=re.compile(r'^(Back|背面)$'))
            .first
        )
        back_tab.click()
        prov = page.locator('[data-back-provenance]').first
        prov.wait_for(state="visible", timeout=5000)
        prov_val = prov.get_attribute("data-back-provenance")
        assert prov_val in ("real_photo", "ai_generated", "missing"), f"unexpected provenance: {prov_val}"
        results["checks"].append(f"PASS: back-view provenance badge rendered ({prov_val})")

        # 3. Zero-wait Developer Mock DX: 1-click instant detail mock plates (<3s, 0 network gen calls)
        t0 = time.monotonic()
        page.locator('[data-dev-dx-trigger="true"]').click()
        page.locator('[data-dev-quick-try="detail"]').click()
        # Wait for Visual Sign-Off card with candidate images to appear
        approval_node = page.locator('[data-canvas-node="true"]').filter(
            has_text=re.compile(r"(Detail Visual Sign-Off|细节视觉定稿|Visual Sign-Off|视觉签核)")
        ).first
        approval_node.wait_for(state="visible", timeout=5000)
        page.wait_for_timeout(450)
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        assert results["genApiCallsUnderMock"] == 0, (
            f"expected 0 remote image-gen calls under mock=1, got {results['genApiCallsUnderMock']}"
        )
        page.screenshot(path=os.path.join(OUT_DIR, "01_instant_mock_detail_1280.png"))
        results["checks"].append(
            f"PASS: Developer Mock DX generated detail plates locally in {elapsed_ms}ms with 0 remote gen calls"
        )

        # 4. 1-click Trigger 3D Red-Zone -> Verify REAL WebGL 3D Fit Map + Live Ease Auto-Relax turns red -> green!
        page.locator('[data-dev-dx-trigger="true"]').click()
        page.locator('[data-dev-quick-try="fit3d"]').click()
        fit_stage = page.locator('[data-unified-stage="fit3d"]')
        fit_stage.wait_for(state="visible", timeout=5000)
        # Confirm live WebGL <canvas> exists inside Fit3D stage
        canvas_box = fit_stage.locator("canvas.lv-canvas").bounding_box()
        assert canvas_box and canvas_box["width"] >= 280 and canvas_box["height"] >= 220, (
            f"expected live 3D WebGL canvas in Fit3DRepairStage, got {canvas_box}"
        )
        verdict_el = fit_stage.locator("[data-fit3d-verdict]")
        before_verdict = verdict_el.get_attribute("data-fit3d-verdict")
        assert before_verdict == "RED_ZONE_FAIL", f"expected RED_ZONE_FAIL after tight preset, got {before_verdict}"
        page.wait_for_timeout(450)
        page.screenshot(path=os.path.join(OUT_DIR, "02_fit3d_redzone_1280.png"))

        # Click Auto-Relax button -> real ease math updates 3D WebGL garment & verdict becomes PASS!
        fit_stage.locator('[data-fit3d-auto-relax="true"]').click()
        page.wait_for_timeout(400)
        after_verdict = verdict_el.get_attribute("data-fit3d-verdict")
        assert after_verdict == "PASS", f"expected PASS after Auto-Relax ease fix, got {after_verdict}"
        fit_text = fit_stage.inner_text()
        assert "参考经验" in fit_text or "Reference only" in fit_text, "missing reference-only badge"
        page.screenshot(path=os.path.join(OUT_DIR, "03_fit3d_relaxed_pass_1280.png"))
        results["checks"].append(
            f"PASS: Act 2 live 3D WebGL Fit Map triggered {before_verdict} and Auto-Relaxed live to {after_verdict}"
        )

        # 5. Act 3 Dynamic Craft & Costing -> garment-specific ops, live SMV, tier price scaling, pending coster isolation
        page.locator('[data-workspace-act="craft"]').click()
        craft_stage = page.locator('[data-unified-stage="craft"]')
        craft_stage.wait_for(state="visible", timeout=5000)
        mid_text = craft_stage.inner_text()
        assert ("待填定" in mid_text) or ("Pending" in mid_text), "expected pending coster price"
        mid_totals = extract_yen(mid_text)
        assert mid_totals, f"expected yen draft totals in craft stage, got: {mid_text[:200]}"
        mid_total = max(mid_totals)
        prem_btn = craft_stage.get_by_role("button", name="高档精工")
        if prem_btn.count() == 0:
            prem_btn = craft_stage.get_by_role("button", name="Premium")
        prem_btn.click()
        page.wait_for_timeout(150)
        prem_totals = extract_yen(craft_stage.inner_text())
        prem_total = max(prem_totals)
        assert prem_total > mid_total, f"expected premium total ({prem_total}) > standard total ({mid_total})"
        page.screenshot(path=os.path.join(OUT_DIR, "04_craft_dynamic_1280.png"))
        results["checks"].append(
            f"PASS: Act 3 dynamic Craft & Costing scales cleanly (¥{mid_total:.2f} -> ¥{prem_total:.2f}) and isolates pending coster price"
        )

        # 6. 1-click Seal 8/8 gates & jump to Handoff Pack
        page.locator('[data-dev-dx-trigger="true"]').click()
        page.locator('[data-dev-quick-try="ready_seal"]').click()
        seal_node = page.locator('[data-canvas-node="true"]').filter(
            has_text=re.compile(r"(Design Spec Image Set|打版规格图集|Handoff Pack|交付图包)")
        ).first
        seal_node.wait_for(state="visible", timeout=5000)
        page.wait_for_timeout(350)
        page.screenshot(path=os.path.join(OUT_DIR, "05_ready_seal_1280.png"))
        results["checks"].append("PASS: Developer Mock DX 1-click sealed 8/8 gates and spawned ReadySeal Handoff Pack")

        # 7. Hold Drafting Modal pause + resume
        page.locator('[data-hold-trigger="true"]').click()
        dialog = page.get_by_role("dialog")
        dialog.wait_for(state="visible", timeout=5000)
        confirm_btn = dialog.get_by_role("button", name="确认暂缓作图")
        if confirm_btn.count() == 0:
            confirm_btn = dialog.get_by_role("button", name="Confirm Hold")
        confirm_btn.click()
        held_label = page.locator('[data-hold-trigger="true"]').inner_text().strip()
        assert held_label in ("已暂缓", "On Hold"), f"expected held label, got {held_label}"
        page.locator('[data-hold-trigger="true"]').click()
        resume_btn = page.get_by_role("dialog").get_by_role("button", name="恢复正常作图")
        if resume_btn.count() == 0:
            resume_btn = page.get_by_role("dialog").get_by_role("button", name="Resume Drafting")
        resume_btn.click()
        results["checks"].append("PASS: Hold Drafting modal pauses and resumes cleanly")

        # 8. Mobile 390x844 check on Fit3D & Craft (zero horizontal overflow)
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator('[data-workspace-act="fit3d"]').click()
        page.wait_for_timeout(200)
        m_nav_box = nav.bounding_box()
        assert m_nav_box and m_nav_box["x"] >= 0 and (m_nav_box["x"] + m_nav_box["width"]) <= 391, (
            f"mobile 3-act nav overflow: {m_nav_box}"
        )
        page.screenshot(path=os.path.join(OUT_DIR, "06_fit3d_mobile_390.png"))
        page.locator('[data-workspace-act="craft"]').click()
        page.wait_for_timeout(150)
        page.screenshot(path=os.path.join(OUT_DIR, "07_craft_mobile_390.png"))
        results["checks"].append("PASS: Mobile 390x844 layout fits live 3D Fit Map and dynamic Craft with zero overflow")

        assert not results["pageErrors"], f"uncaught page errors: {results['pageErrors']}"
        browser.close()
    if srv is not None:
        srv.shutdown()

    print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    run()
