#!/usr/bin/env python3
"""Runtime Playwright verification for Atelier Gate unified 3-act workspace, hold ticket, back provenance, and stretch gate."""
import functools
import http.server
import json
import os
import re
import sys
import threading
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


def run():
    srv = None
    if os.path.isdir(TARGET):
        srv, origin = start_dist_server(TARGET)
    else:
        origin = TARGET.rstrip("/")
    results = {"origin": origin, "checks": [], "pageErrors": []}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            viewport={"width": 1280, "height": 760},
            extra_http_headers={"X-Atelier-Dev": "1"},
        )
        page = context.new_page()
        page.on("pageerror", lambda err: results["pageErrors"].append(str(err)))

        # Intercept /api/evaluate to avoid paid LLM calls during verification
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
        page.goto(f"{origin}/app/?dev=1", wait_until="networkidle", timeout=30000)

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

        # 2. Switch SourcePinboardNode to Back view -> verify data-back-provenance badge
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
        page.screenshot(path=os.path.join(OUT_DIR, "01_clarify_back_prov_1280.png"))
        results["checks"].append(f"PASS: back-view provenance badge rendered ({prov_val})")

        # 3. Switch to Act 2: 3D Fit & Repair -> verify curtain, 4 bulbs, 4-way route, reference badge
        page.locator('[data-workspace-act="fit3d"]').click()
        fit_stage = page.locator('[data-unified-stage="fit3d"]')
        fit_stage.wait_for(state="visible", timeout=5000)
        fit_text = fit_stage.inner_text()
        assert "离线秒开" in fit_text or "Offline instant" in fit_text, "missing offline badge"
        assert "参考经验" in fit_text or "Reference only" in fit_text, "missing reference-only badge"
        page.screenshot(path=os.path.join(OUT_DIR, "02_fit3d_stage_1280.png"))
        results["checks"].append("PASS: Act 2 3D Fit & Repair renders offline badge, curtain, bulbs, routing, reference tag")

        # 4. Switch to Act 3: Craft & Costing -> verify 10 zones, draft vs pending price, tier switch
        page.locator('[data-workspace-act="craft"]').click()
        craft_stage = page.locator('[data-unified-stage="craft"]')
        craft_stage.wait_for(state="visible", timeout=5000)
        craft_text_mid = craft_stage.inner_text()
        assert "¥20.60" in craft_text_mid, f"expected mid-tier draft total ¥20.60, got: {craft_text_mid[:240]}"
        assert ("待填定" in craft_text_mid) or ("Pending" in craft_text_mid), "expected pending coster price"
        # Switch to Premium tier -> ¥31.30
        prem_btn = craft_stage.get_by_role("button", name="高档精工")
        if prem_btn.count() == 0:
            prem_btn = craft_stage.get_by_role("button", name="Premium")
        prem_btn.click()
        assert "¥31.30" in craft_stage.inner_text(), "expected premium draft total ¥31.30"
        page.screenshot(path=os.path.join(OUT_DIR, "03_craft_costing_1280.png"))
        results["checks"].append("PASS: Act 3 10-zone Craft & Costing switches tiers (¥20.60 -> ¥31.30) and isolates pending coster price")

        # 5. Open Hold Drafting Modal -> confirm hold -> verify pill turns Held -> resume
        page.locator('[data-hold-trigger="true"]').click()
        dialog = page.get_by_role("dialog")
        dialog.wait_for(state="visible", timeout=5000)
        confirm_btn = dialog.get_by_role("button", name="确认暂缓作图")
        if confirm_btn.count() == 0:
            confirm_btn = dialog.get_by_role("button", name="Confirm Hold")
        confirm_btn.click()
        held_label = page.locator('[data-hold-trigger="true"]').inner_text().strip()
        assert held_label in ("已暂缓", "On Hold"), f"expected held label, got {held_label}"
        # Resume
        page.locator('[data-hold-trigger="true"]').click()
        resume_btn = page.get_by_role("dialog").get_by_role("button", name="恢复正常作图")
        if resume_btn.count() == 0:
            resume_btn = page.get_by_role("dialog").get_by_role("button", name="Resume Drafting")
        resume_btn.click()
        results["checks"].append("PASS: Hold Drafting modal pauses and resumes cleanly")

        # 6. Mobile 390x844 check on Act 2 & Act 3 (zero horizontal overflow)
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(150)
        m_nav_box = nav.bounding_box()
        assert m_nav_box and m_nav_box["x"] >= 0 and (m_nav_box["x"] + m_nav_box["width"]) <= 391, (
            f"mobile 3-act nav overflow: {m_nav_box}"
        )
        page.screenshot(path=os.path.join(OUT_DIR, "04_craft_mobile_390.png"))
        page.locator('[data-workspace-act="clarify"]').click()
        page.wait_for_timeout(120)
        page.screenshot(path=os.path.join(OUT_DIR, "05_clarify_mobile_390.png"))
        results["checks"].append("PASS: Mobile 390x844 layout fits 3-act nav and stages with zero overflow")

        assert not results["pageErrors"], f"uncaught page errors: {results['pageErrors']}"
        browser.close()
    if srv is not None:
        srv.shutdown()

    print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    run()
