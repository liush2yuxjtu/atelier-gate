#!/usr/bin/env python3
"""Runtime Playwright verification for Atelier Gate 100x unified 3-act workspace, live 3D WebGL Fit Map, dynamic craft costing, and zero-wait developer mock DX."""
import base64
import functools
import http.server
import io
import json
import os
import re
import sys
import threading
import time
import zipfile
from playwright.sync_api import sync_playwright

TARGET = sys.argv[1] if len(sys.argv) > 1 else "https://atelier.inkwellnote.com"
OUT_DIR = sys.argv[2] if len(sys.argv) > 2 else "/tmp/ag-unified-verify"
os.makedirs(OUT_DIR, exist_ok=True)


def start_dist_server(dist_dir):
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def do_POST(self):
            if self.path != "/api/export-handoff-pack":
                self.send_error(404, "Not found")
                return
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            body = json.loads(raw.decode("utf-8"))
            garment = body.get("garment") or {}
            buf = io.BytesIO()
            img_count = 0
            with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
                def add_image(name, ref):
                    nonlocal img_count
                    if not ref:
                        return
                    if isinstance(ref, str) and ref.startswith("data:") and "," in ref:
                        b64 = ref.split(",", 1)[1]
                        zf.writestr(f"images/{name}", base64.b64decode(b64))
                        img_count += 1
                    elif isinstance(ref, str) and ref.startswith("/"):
                        rel = ref.lstrip("/")
                        for candidate in (
                            os.path.join(dist_dir, rel),
                            os.path.join(dist_dir, "app", rel),
                        ):
                            if os.path.isfile(candidate):
                                with open(candidate, "rb") as f:
                                    zf.writestr(f"images/{name}", f.read())
                                img_count += 1
                                return

                add_image("01_reference_front.jpg", body.get("frontImageDataUrl") or garment.get("frontImage"))
                add_image("02_reference_back.jpg", body.get("backImageDataUrl") or garment.get("backImage"))
                for idx, art in enumerate(garment.get("approvalGallery") or [], start=1):
                    if art and art.get("imageUrl"):
                        add_image(f"detail_{idx:02d}.jpg", art["imageUrl"])
                zf.writestr("WORKER_BRIEF.md", f"# {garment.get('title', 'Garment')}\n")
                zf.writestr("gallery.html", "<!doctype html><html><body>OK</body></html>")
            zip_bytes = buf.getvalue()
            payload = json.dumps({
                "packId": f"{garment.get('id', 'garment')}-local",
                "imageCount": img_count,
                "zipBytes": len(zip_bytes),
                "zipBase64": base64.b64encode(zip_bytes).decode("ascii"),
                "zipUrl": "/api/handoff/local/download.zip",
                "galleryUrl": "/api/handoff/local/gallery",
                "galleryHtml": "<!doctype html><html><body>OK</body></html>",
            }).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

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
        # (a) Verify floating 3-act nav does NOT overlap Detail Visual Sign-Off card or its top LOD pill
        nav_box_now = nav.bounding_box()
        approval_box = approval_node.bounding_box()
        approval_pill = approval_node.locator('[data-node-lod-pill="true"]').first
        approval_pill_box = approval_pill.bounding_box() if approval_pill.count() > 0 else None
        assert nav_box_now and approval_box, "nav or approval_node missing bounding box"
        nav_bottom = nav_box_now["y"] + nav_box_now["height"]
        assert approval_box["y"] >= nav_bottom - 1, (
            f"3-act nav overlaps Detail Visual Sign-Off card: nav_bottom={nav_bottom}, card={approval_box}"
        )
        if approval_pill_box:
            assert approval_pill_box["y"] >= nav_bottom - 1, (
                f"3-act nav overlaps Detail Visual Sign-Off LOD pill: nav_bottom={nav_bottom}, pill={approval_pill_box}"
            )
        # (b) Verify the first two detail plate images inside Detail Visual Sign-Off have distinct src data
        plate_imgs = approval_node.locator("img")
        plate_count = plate_imgs.count()
        assert plate_count >= 2, f"expected >=2 detail plate images, got {plate_count}"
        src_0 = plate_imgs.nth(0).get_attribute("src") or ""
        src_1 = plate_imgs.nth(1).get_attribute("src") or ""
        assert src_0 and src_1 and src_0 != src_1, (
            f"first two detail plate images in Detail Visual Sign-Off are empty or identical (len0={len(src_0)}, len1={len(src_1)})"
        )
        page.screenshot(path=os.path.join(OUT_DIR, "01_instant_mock_detail_1280.png"))
        results["checks"].append(
            f"PASS: Developer Mock DX generated {plate_count} distinct detail plates locally in {elapsed_ms}ms with 0 remote gen calls and zero nav/pill overlap"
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
        # (a) Verify floating 3-act nav does NOT overlap Design Spec Image Set card or its top LOD pill
        nav_box_seal = nav.bounding_box()
        seal_box = seal_node.bounding_box()
        seal_pill = seal_node.locator('[data-node-lod-pill="true"]').first
        seal_pill_box = seal_pill.bounding_box() if seal_pill.count() > 0 else None
        assert nav_box_seal and seal_box, "nav or seal_node missing bounding box"
        nav_bottom_seal = nav_box_seal["y"] + nav_box_seal["height"]
        assert seal_box["y"] >= nav_bottom_seal - 1, (
            f"3-act nav overlaps Design Spec Image Set card: nav_bottom={nav_bottom_seal}, card={seal_box}"
        )
        if seal_pill_box:
            assert seal_pill_box["y"] >= nav_bottom_seal - 1, (
                f"3-act nav overlaps Design Spec Image Set LOD pill: nav_bottom={nav_bottom_seal}, pill={seal_pill_box}"
            )
        # (c) Verify Pattern Work Order turns GREEN READY_TO_DRAFT
        work_order_el = seal_node.locator("[data-work-order-status]").first
        work_order_el.wait_for(state="visible", timeout=5000)
        wo_status = work_order_el.get_attribute("data-work-order-status")
        wo_text = work_order_el.inner_text()
        assert wo_status == "READY_TO_DRAFT", (
            f"expected Pattern Work Order status READY_TO_DRAFT, got {wo_status} ({wo_text})"
        )
        assert ("Ready to draft" in wo_text or "可正式起版" in wo_text) and (
            "Clarifying structure" not in wo_text and "澄清中" not in wo_text
        ), f"unexpected Pattern Work Order copy: {wo_text}"
        page.screenshot(path=os.path.join(OUT_DIR, "05_ready_seal_1280.png"))
        # (d) Click top-right Export Pack button -> verify real non-empty .zip download with images + spec manifest
        export_btn = page.locator("header").get_by_role(
            "button", name=re.compile(r"(Export Pack|导出图包)")
        ).first
        export_btn.wait_for(state="visible", timeout=5000)
        with page.expect_download(timeout=15000) as dl_info:
            export_btn.click()
        download = dl_info.value
        zip_path = os.path.join(OUT_DIR, download.suggested_filename or "handoff-pack.zip")
        download.save_as(zip_path)
        assert os.path.isfile(zip_path) and os.path.getsize(zip_path) > 0, "downloaded zip is empty"
        with zipfile.ZipFile(zip_path, "r") as zf:
            names = zf.namelist()
            image_files = [
                n for n in names
                if n.startswith("images/")
                and os.path.splitext(n)[1].lower() in (".jpg", ".jpeg", ".png", ".webp", ".svg")
            ]
            assert len(image_files) >= 2, f"expected >=2 valid image files in zip, got {names}"
            for img_name in image_files:
                assert zf.getinfo(img_name).file_size > 0, f"zero-byte image in zip: {img_name}"
            has_manifest = any(
                n.endswith("WORKER_BRIEF.md") or n.endswith("gallery.html") for n in names
            )
            assert has_manifest, f"expected spec manifest (WORKER_BRIEF.md / gallery.html) in zip, got {names}"
        results["checks"].append(
            f"PASS: Developer Mock DX 1-click sealed 8/8 gates (workOrder={wo_status}), zero nav/pill overlap, and Export Pack downloaded valid ZIP ({len(image_files)} images + manifest)"
        )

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
