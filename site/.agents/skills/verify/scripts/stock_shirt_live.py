"""Drive stock, structure, feel and measurement cards in real Chromium."""

import argparse
import json
import re
from contextlib import nullcontext
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


STOCK_PATH = "/app/data/company-stock-v2.json"
POM = ("chest", "waist", "hip", "shoulder", "armhole", "neckCirc", "cuff", "length")
CLOTH = '[data-stock-card]'
COLLAR = "领型裁片"
DEV_COPY = re.compile(r"\b(?:Luna|JEV|Gemini-Decision|MCP|WebMCP|JSON|WebGL|ERP|SSE|HTTP|API)\b|bx_\w+", re.I)


class QuietStaticHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def open_card(page, name):
    reader = page.locator('[data-reader-sheet="true"]')
    if reader.is_visible():
        reader.get_by_role("button", name="关闭 1:1 专注阅读侧栏").click()
    page.get_by_role("button", name="工艺卡", exact=True).or_(
        page.get_by_role("button", name="打开预存卡菜单", exact=True)
    ).first.click()
    page.get_by_role("button", name=name, exact=True).click()
    page.locator('[data-focus-reader-toggle="true"]').click()
    expect(reader).to_be_visible()
    return reader


def swatch(reader, value, code):
    reader.get_by_role("searchbox").fill(value)
    card = reader.locator(f'[data-stock-card="{code}"]')
    expect(card).to_be_visible()
    return card


def choose_stock(reader, code):
    card = swatch(reader, code, code)
    card.click()
    expect(card).to_have_attribute("aria-pressed", "true")
    return card


def note(value, probability):
    return {"value": value, "probability": probability}


def hint(entries):
    top = entries[0]
    return {"status": "primary", "top": [top], "distribution": entries, "maxProbability": top["probability"]}


def wire_fixtures(page):
    requests = []
    errors = []
    failures = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    page.on("response", lambda response: failures.append((response.status, response.url)) if response.status >= 400 else None)

    def handle_api(route):
        if route.request.method != "POST" or not route.request.url.endswith("/api/evaluate"):
            route.fulfill(status=200, json={})
            return
        body = route.request.post_data_json
        requests.append(body)
        structure = body["garment"].get("garmentSpec", {}).get("topology", {})
        route.fulfill(json={
            "provider": "luna-decisions",
            "nextElement": "dxf_frame" if body["garment"]["patternConfirmed"] else "fabric_drape",
            "gates": {key: 0.9 for key in ("views", "color", "fabric", "trim", "sleeve", "silhouette", "closure", "pattern")},
            "confidence": 0.9, "label": "", "reasoning": "",
            "optionHints": {
                "topology_collar": hint([note("bound_collar", .88), note("separate_collar", .12), note("integrated_collar", 0)]),
                "topology_edgeFinish": hint([note("binding", 1), note("single_fold", 0), note("facing_rib", 0)]),
                "topology_dart": hint([note("princess_seam", .78), note("no_dart", .22)]) if structure.get("collar") else {
                    "status": "abstain", "top": [], "maxProbability": 0.4, "reasonCode": "low_confidence",
                },
            },
        })

    page.route("**/api/**", handle_api)
    return requests, errors, failures


def width_check(reader, selector):
    overflow = reader.locator(selector).evaluate_all(
        "(nodes) => nodes.filter(n => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1).map(n => n.className)"
    )
    assert not overflow, overflow
    assert not DEV_COPY.search(reader.inner_text()), reader.inner_text()


def verify_trackpad_gestures(page):
    """Prove Mac Trackpad two-finger swipe pans cleanly, pinch zooms cleanly, and 3D viewers never leak to outer canvas."""
    reader = page.locator('[data-reader-sheet="true"]')
    if reader.is_visible():
        reader.get_by_role("button", name="关闭 1:1 专注阅读侧栏").click()
        expect(reader).to_be_hidden()

    vp = page.locator("[data-nav-mode]")
    expect(vp).to_have_attribute("data-nav-mode", "trackpad")

    def read_cam():
        scale = float(vp.get_attribute("data-canvas-scale"))
        px, py = [int(v) for v in vp.get_attribute("data-canvas-pan").split(",")]
        return scale, px, py

    def fire_wheel(locator, dx, dy, ctrl=False):
        locator.evaluate(
            """(el, p) => {
                const r = el.getBoundingClientRect();
                el.dispatchEvent(new WheelEvent('wheel', {
                    deltaX: p.dx, deltaY: p.dy, deltaMode: 0,
                    ctrlKey: p.ctrl, bubbles: true, cancelable: true,
                    clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5,
                }));
            }""",
            {"dx": dx, "dy": dy, "ctrl": ctrl},
        )

    # 1. Pure vertical two-finger swipe (deltaX == 0) MUST pan Y and NEVER zoom!
    s0, x0, y0 = read_cam()
    fire_wheel(vp, 0, 120, ctrl=False)
    s1, x1, y1 = read_cam()
    assert abs(s1 - s0) < 1e-6, f"Vertical trackpad swipe wrongly zoomed: {s0} -> {s1}"
    assert y1 == y0 - 120 and x1 == x0, f"Vertical trackpad swipe did not pan Y: {(x0, y0)} -> {(x1, y1)}"

    # 2. Diagonal two-finger swipe MUST pan X & Y and NEVER zoom!
    fire_wheel(vp, 48, -36, ctrl=False)
    s2, x2, y2 = read_cam()
    assert abs(s2 - s1) < 1e-6, f"Diagonal trackpad swipe wrongly zoomed: {s1} -> {s2}"
    assert x2 == x1 - 48 and y2 == y1 + 36, f"Diagonal pan mismatch: {(x1, y1)} -> {(x2, y2)}"

    # 3 & 4. Two-finger pinch (ctrlKey=True) MUST zoom smoothly, and immediate (<220ms) trailing drift MUST be absorbed!
    s3, x3, y3, s4, x4, y4 = vp.evaluate(
        """async (el) => {
            const raf = () => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
            const r = el.getBoundingClientRect();
            const opts = { deltaMode: 0, bubbles: true, cancelable: true, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5 };
            el.dispatchEvent(new WheelEvent('wheel', { ...opts, deltaX: 0, deltaY: -20, ctrlKey: true }));
            await raf();
            const s3 = parseFloat(el.getAttribute('data-canvas-scale'));
            const [x3, y3] = el.getAttribute('data-canvas-pan').split(',').map(Number);
            // Fire stray non-ctrl trailing momentum immediately inside the 220ms post-pinch shield window
            el.dispatchEvent(new WheelEvent('wheel', { ...opts, deltaX: 18, deltaY: 18, ctrlKey: false }));
            await raf();
            const s4 = parseFloat(el.getAttribute('data-canvas-scale'));
            const [x4, y4] = el.getAttribute('data-canvas-pan').split(',').map(Number);
            return [s3, x3, y3, s4, x4, y4];
        }"""
    )
    assert s3 > s2 + 0.05, f"Trackpad pinch did not zoom in: {s2} -> {s3}"
    assert (s4, x4, y4) == (s3, x3, y3), f"Post-pinch drift leaked: {(s3, x3, y3)} -> {(s4, x4, y4)}"

    # 5. Mouse mode toggle switches wheel to zoom and back cleanly
    toggle = page.locator('[data-nav-mode-toggle="true"]')
    toggle.click()
    expect(vp).to_have_attribute("data-nav-mode", "mouse")
    fire_wheel(vp, 0, -100, ctrl=False)
    s5, _, _ = read_cam()
    assert s5 > s4 + 0.05, f"Mouse wheel did not zoom in mouse mode: {s4} -> {s5}"
    toggle.click()
    expect(vp).to_have_attribute("data-nav-mode", "trackpad")

    # 6. 3D Fabric stage: trackpad swipe pans 3D camera, pinch zooms 3D camera, ZERO leak to outer 2D canvas
    fabric = open_card(page, "面料与里衬")
    canvas3d = fabric.locator("canvas.fabric-preview-figure")
    expect(canvas3d).to_be_visible()
    page.wait_for_timeout(250)
    outer_fabric_before = read_cam()
    d0 = float(canvas3d.get_attribute("data-cam-dist"))
    p0 = canvas3d.get_attribute("data-cam-pan")
    fire_wheel(canvas3d, 55, 35, ctrl=False)
    page.wait_for_timeout(120)
    d1 = float(canvas3d.get_attribute("data-cam-dist"))
    p1 = canvas3d.get_attribute("data-cam-pan")
    assert abs(d1 - d0) < 1e-3, f"3D fabric trackpad swipe wrongly zoomed: {d0} -> {d1}"
    assert p1 != p0, f"3D fabric trackpad swipe did not pan: {p0} -> {p1}"
    fire_wheel(canvas3d, 0, -20, ctrl=True)
    page.wait_for_timeout(120)
    d2 = float(canvas3d.get_attribute("data-cam-dist"))
    assert d2 < d1 - 0.03, f"3D fabric pinch did not zoom in: {d1} -> {d2}"
    assert read_cam() == outer_fabric_before, f"3D fabric gestures leaked to outer 2D canvas: {outer_fabric_before} -> {read_cam()}"

    # 7. 3D Garment measurement stage: same strict pan vs pinch isolation
    pom_reader = open_card(page, "基码与纸样")
    garment3d = pom_reader.locator(".lv-measure-stage canvas.lv-canvas")
    expect(garment3d).to_be_visible()
    page.wait_for_timeout(250)
    outer_garment_before = read_cam()
    gd0 = float(garment3d.get_attribute("data-cam-dist"))
    gp0 = garment3d.get_attribute("data-cam-pan")
    fire_wheel(garment3d, 60, -40, ctrl=False)
    page.wait_for_timeout(120)
    gd1 = float(garment3d.get_attribute("data-cam-dist"))
    gp1 = garment3d.get_attribute("data-cam-pan")
    assert abs(gd1 - gd0) < 1e-3, f"3D garment trackpad swipe wrongly zoomed: {gd0} -> {gd1}"
    assert gp1 != gp0, f"3D garment trackpad swipe did not pan: {gp0} -> {gp1}"
    fire_wheel(garment3d, 0, -20, ctrl=True)
    page.wait_for_timeout(120)
    gd2 = float(garment3d.get_attribute("data-cam-dist"))
    assert gd2 < gd1 - 0.05, f"3D garment pinch did not zoom in: {gd1} -> {gd2}"
    assert read_cam() == outer_garment_before, f"3D garment gestures leaked to outer 2D canvas: {outer_garment_before} -> {read_cam()}"
    print("PASS: Mac trackpad pure pan vs pinch zoom, post-pinch shield, mouse toggle, and 3D stage isolation")


def verify_full(page, receipts, output):
    verify_trackpad_gestures(page)
    fabric = open_card(page, "面料与里衬")
    expect(fabric.get_by_text("3082 款现货", exact=True)).to_be_visible()
    expect(fabric.locator(CLOTH)).to_have_count(12)
    page.screenshot(path=output / "stock.png", animations="disabled")

    found = swatch(fabric, "spu00017655", "S00012077")
    expect(found).to_contain_text("中弹")
    expect(found).to_contain_text("5–8%氨纶待核")
    found = swatch(fabric, "兰精莫代尔棉", "S00012077")
    expect(found).to_contain_text("230 g/m²")
    swatch(fabric, "47%莫代尔", "S00012077")
    expect(swatch(fabric, "S00014398", "S00014398")).to_contain_text("AI估算克重")
    expect(swatch(fabric, "S00009829", "S00009829")).to_contain_text("缩率风险")
    no_stretch = fabric.locator('[data-tier-filter="none"]')
    expect(no_stretch).to_have_text("4 无弹")
    no_stretch.click()
    expect(no_stretch).to_have_attribute("aria-pressed", "true")
    expect(fabric.get_by_text("没有匹配的现货")).to_be_visible()
    fabric.get_by_role("button", name="全部", exact=True).click()
    fabric.get_by_role("searchbox").fill("S00010907")
    expect(fabric.get_by_text("没有匹配的现货")).to_be_visible()

    choose_stock(fabric, "S00012223")
    expect(fabric.get_by_text("梭织母版", exact=True)).to_be_visible()
    choose_stock(fabric, "S00009829")
    expect(fabric.get_by_text("针织母版", exact=True)).to_be_visible()
    assert fabric.locator("iframe").count() == 0
    stage = fabric.locator(".fabric-preview-stage")
    expect(stage).to_have_attribute("data-ready", "true")
    canvas = fabric.locator("canvas.fabric-preview-figure")
    expect(canvas).to_be_visible()
    rest = canvas.get_attribute("data-cloth-checksum")
    assert rest and rest != "init", rest
    fabric.get_by_role("button", name="风力").click()
    expect(canvas).not_to_have_attribute("data-cloth-checksum", rest)
    fabric.get_by_role("button", name="重力").click()
    fabric.get_by_role("button", name="手拽").click()
    figure = canvas.bounding_box()
    assert figure
    rest = canvas.get_attribute("data-cloth-checksum")
    page.mouse.move(figure["x"] + figure["width"] * .36, figure["y"] + figure["height"] * .45)
    page.mouse.down()
    page.mouse.move(figure["x"] + figure["width"] * .44, figure["y"] + figure["height"] * .54, steps=4)
    assert canvas.get_attribute("data-cloth-checksum") != rest
    page.mouse.up()
    fabric.get_by_role("button", name="缩褶", exact=True).click()
    fabric.get_by_role("button", name="应变图", exact=True).click()
    fabric.get_by_role("button", name="实物", exact=True).click()
    fabric.get_by_role("button", name="悬垂", exact=True).click()
    print("PASS: stock search by code, SPU, name and composition; filter, risks, routes, and 3D WASM cloth physics wind/gravity/drag/rig/shader")

    fabric.get_by_role("button", name="结构", exact=True).click()
    collar = fabric.get_by_role("group", name=COLLAR, exact=True)
    edge = fabric.get_by_role("group", name="边口做法", exact=True)
    bound = collar.get_by_role("button", name=re.compile("滚边捆条领"))
    expect(bound).to_contain_text("88%")
    expect(bound).to_have_attribute("aria-pressed", "false")
    expect(collar.get_by_role("button", name="连裁立领")).to_have_count(0)
    expect(edge.get_by_role("button")).to_have_count(0)
    fabric.get_by_role("combobox", name="提示阈值").select_option("85")
    expect(bound).to_be_hidden()
    fabric.get_by_role("button", name=re.compile(r"展开 \d+ 项")).click()
    expect(bound).to_be_visible()
    expect(bound).not_to_contain_text("88%")
    assert not re.search(r"\b(?:0|100)%", edge.inner_text()), edge.inner_text()
    fabric.get_by_role("combobox", name="提示阈值").select_option("95")
    page.screenshot(path=output / "topology.png", animations="disabled")
    with page.expect_response(lambda response: response.url.endswith("/api/evaluate") and
                              response.request.post_data_json["garment"]["garmentSpec"]["topology"]["collar"] == "bound_collar"):
        bound.click()
    expect(bound).to_have_attribute("aria-pressed", "true")
    assert receipts[-1]["includeOptionHints"] is True
    expect(fabric.get_by_role("button", name=re.compile("公主线"))).to_contain_text("78%")

    fabric.get_by_role("button", name="工艺手感", exact=True).click()
    fabric.get_by_role("button", name=re.compile("大摆流瀑")).click()
    fabric.get_by_role("button", name=re.compile("轻收贴腕")).click()
    with page.expect_response(lambda response: response.url.endswith("/api/evaluate") and
                              response.request.post_data_json["garment"]["garmentSpec"]["feel"]["interlining"]["placketFuse"]):
        fabric.get_by_label("门襟衬", exact=True).check()
    feel = receipts[-1]["garment"]["garmentSpec"]["feel"]
    assert (feel["flareExpansionCm"], feel["fullnessRatio"], feel["cuffContractionRatio"]) == (32, 2.2, .85), feel
    print("PASS: symmetric threshold and explicit choice; re-scored hints and deterministic feel settings in the next request")

    reader = open_card(page, "基码与纸样")
    chest = reader.locator('input[name="chest"]')
    expect(chest).to_have_value("92")
    page.screenshot(path=output / "measurements.png", animations="disabled")
    reader.get_by_role("button", name="T恤", exact=True).click()
    for value, tier in (
        ("70", "tight"), ("90", "tight"), ("90.5", "unclassified"),
        ("91", "fitted"), ("98", "fitted"), ("98.5", "unclassified"),
        ("99", "relaxed"), ("111", "relaxed"), ("111.5", "unclassified"),
        ("112", "loose"), ("200", "loose"), ("200.5", "unclassified"),
    ):
        chest.fill(value)
        expect(reader.locator("[data-tee-fit]")).to_have_attribute("data-tee-fit", tier)
    values = reader.locator(".pattern-pom-grid input").evaluate_all("(inputs) => inputs.map(i => i.value)")
    reader.get_by_role("button", name=re.compile(r"合体.*91")).click()
    reader.get_by_role("button", name=re.compile(r"94 cm.*\+1.5")).click()
    expect(chest).to_have_value("94")
    assert reader.locator(".pattern-pom-grid input").evaluate_all("(inputs) => inputs.map(i => i.value)")[1:] == values[1:]
    reader.get_by_label("基码").select_option("L")
    expect(reader.locator("[data-tee-fit]")).to_have_count(0)
    reader.get_by_label("基码").select_option("M")
    expect(reader.locator("[data-tee-fit]")).to_have_attribute("data-tee-fit", "fitted")

    for name, value in (("hip", "95"), ("armhole", "20.5"), ("neckCirc", "39.6"), ("cuff", "20")):
        reader.locator(f'input[name="{name}"]').fill(value)
    reader.get_by_label("尺寸来源").select_option("pattern_master_verified")
    with page.expect_response(lambda response: response.url.endswith("/api/evaluate") and
                              response.request.post_data_json["garment"]["patternConfirmed"]):
        reader.get_by_role("button", name="锁定尺寸").click()
    sent = receipts[-1]["garment"]["garmentSpec"]["measurements"]
    assert sent["category"] == "tshirt" and sent["source"] == "pattern_master_verified" and sent["locked"], sent
    assert all(sent["pom"].get(key) is not None for key in POM) and sent["pom"]["armhole"] == 20.5, sent
    reader = open_card(page, "基码与纸样")
    expect(reader.get_by_role("button", name="衬衫", exact=True)).to_be_disabled()
    expect(chest).not_to_be_editable()
    reader.get_by_role("button", name="解锁尺寸").click()
    expect(reader.get_by_label("尺寸来源")).to_have_value("designer_estimate")
    expect(chest).to_be_editable()
    reader.get_by_role("button", name="衬衫", exact=True).click()
    for tier, expected in (("紧身", "95.35"), ("合体", "96.35"), ("较宽松", "102.35"), ("宽松", "110.35")):
        reader.get_by_role("button", name=tier, exact=True).click()
        expect(chest).to_have_value(expected)
    expect(reader.get_by_text("宽松臀围待版师复核。", exact=False)).to_be_visible()

    armhole = reader.locator('input[name="armhole"]')
    armhole.fill("")
    armhole.press_sequentially("20.5")
    expect(armhole).to_have_value("20.5")
    expect(reader.locator('[data-pom-line="armhole"]')).to_be_visible()
    width_check(reader, ".pattern-pom-grid label, .pattern-measurements")
    page.screenshot(path=output / "measurement-line.png", animations="disabled")
    choose_stock(open_card(page, "面料与里衬"), "S00012223")
    reader = open_card(page, "基码与纸样")
    expect(chest).to_have_value("113.35")
    expect(armhole).to_have_value("20.5")
    expect(chest).to_have_attribute("min", "97.35")

    choose_stock(open_card(page, "面料与里衬"), "S00009829")
    reader = open_card(page, "基码与纸样")
    expect(chest).to_have_attribute("min", "87.35")
    chest.fill("87.34")
    expect(reader.get_by_role("button", name="锁定尺寸")).to_be_disabled()
    chest.fill("87.35")
    reader.get_by_role("button", name="锁定尺寸").click()
    expect(chest).not_to_be_editable()
    fabric = open_card(page, "面料与里衬")
    swatch(fabric, "S00012223", "S00012223").click()
    expect(fabric.get_by_text("成衣胸围至少达到 97.35 cm", exact=False)).to_be_visible()
    expect(fabric.get_by_text("针织母版", exact=True)).to_be_visible()
    print("PASS: 12 chest boundaries, source locks, 8 points, narrow decimals, fabric-linked shirt draft and locked floor")


def verify_layout(page, output, theme, width):
    suffix = f"{theme}-{width}"
    if width < 768:
        # Mobile ergonomics assertions: visible mobile zoom controls, visible 工艺卡 button, 2-finger touch pinch, and >=16px inputs
        expect(page.locator('[data-mobile-zoom-controls="true"]')).to_be_visible()
        expect(page.get_by_role("button", name="工艺卡", exact=True)).to_be_visible()
        vp = page.locator("[data-nav-mode]")
        s_before = float(vp.get_attribute("data-canvas-scale"))
        vp.evaluate("""(el) => {
            const r = el.getBoundingClientRect();
            const cx = r.left + r.width * 0.5;
            const cy = r.top + r.height * 0.5;
            el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 11, pointerType: 'touch', clientX: cx - 40, clientY: cy, bubbles: true, cancelable: true }));
            el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 12, pointerType: 'touch', clientX: cx + 40, clientY: cy, bubbles: true, cancelable: true }));
            el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 11, pointerType: 'touch', clientX: cx - 72, clientY: cy, bubbles: true, cancelable: true }));
            el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 12, pointerType: 'touch', clientX: cx + 72, clientY: cy, bubbles: true, cancelable: true }));
            el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 11, pointerType: 'touch', clientX: cx - 72, clientY: cy, bubbles: true, cancelable: true }));
            el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 12, pointerType: 'touch', clientX: cx + 72, clientY: cy, bubbles: true, cancelable: true }));
        }""")
        s_after = float(vp.get_attribute("data-canvas-scale"))
        assert s_after > s_before + 0.08, f"Mobile 2-finger touch pinch failed: {s_before} -> {s_after}"
    fabric = open_card(page, "面料与里衬")
    expect(fabric.get_by_role("searchbox")).to_be_visible()
    if width < 768:
        search_px = fabric.get_by_role("searchbox").evaluate("el => parseFloat(getComputedStyle(el).fontSize)")
        assert search_px >= 16.0, f"Mobile search input font-size {search_px}px < 16px triggers iOS Safari auto-zoom"
        clipped_fabric_hud = fabric.locator(".fabric-preview-stage").evaluate("""stage => {
            const sr = stage.getBoundingClientRect();
            return Array.from(stage.querySelectorAll('.lv-hud-top button')).filter(b => {
                const r = b.getBoundingClientRect();
                return r.width > 0 && (r.right > sr.right + 1 || r.left < sr.left - 1);
            }).map(b => b.textContent?.trim());
        }""")
        assert not clipped_fabric_hud, f"Mobile 3D fabric HUD buttons clipped: {clipped_fabric_hud}"
    expect(swatch(fabric, "S00012077", "S00012077")).to_contain_text("5–8%氨纶待核")
    width_check(fabric, ".spec-editor-panel, .stock-grid, .stock-search, .spec-swatch-option")
    page.screenshot(path=output / f"stock-{suffix}.png", animations="disabled")
    reader = open_card(page, "基码与纸样")
    reader.get_by_role("button", name="T恤", exact=True).click()
    armhole = reader.locator('input[name="armhole"]')
    if width < 768:
        pom_px = armhole.evaluate("el => parseFloat(getComputedStyle(el).fontSize)")
        assert pom_px >= 16.0, f"Mobile POM input font-size {pom_px}px < 16px triggers iOS Safari auto-zoom"
        clipped_measure_hud = reader.locator(".lv-measure-stage").evaluate("""stage => {
            const sr = stage.getBoundingClientRect();
            return Array.from(stage.querySelectorAll('.lv-hud-top button')).filter(b => {
                const r = b.getBoundingClientRect();
                return r.width > 0 && (r.right > sr.right + 1 || r.left < sr.left - 1);
            }).map(b => b.textContent?.trim());
        }""")
        assert not clipped_measure_hud, f"Mobile 3D measure HUD buttons clipped: {clipped_measure_hud}"
    armhole.fill("20.5")
    armhole.focus()
    expect(reader.locator('[data-pom-line="armhole"]')).to_be_visible()
    assert armhole.evaluate("""input => {
        const style = getComputedStyle(input);
        const context = document.createElement('canvas').getContext('2d');
        context.font = style.fontSize + ' ' + style.fontFamily;
        return input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
            > context.measureText(input.value).width;
    }""")
    width_check(reader, ".pattern-measurements, .pattern-pom-grid, .pattern-pom-grid label")
    expected_background = "rgb(37, 36, 32)" if theme == "dark" else "rgb(255, 255, 255)"
    expect(reader.locator(".pattern-measurements")).to_have_css("background-color", expected_background if width >= 1024 else "rgba(0, 0, 0, 0)")
    page.screenshot(path=output / f"measurements-{suffix}.png", animations="disabled")
    print(f"PASS: {theme} {width}px stock and measurement reader, decimal visible, zero horizontal clipping")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("dist", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--origin", help="Use an existing deployment instead of local dist")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    handler = partial(QuietStaticHandler, directory=args.dist)
    server_context = nullcontext() if args.origin else ThreadingHTTPServer(("127.0.0.1", 0), handler)
    with server_context as server, sync_playwright() as playwright:
        if server:
            Thread(target=server.serve_forever, daemon=True).start()
        origin = args.origin or f"http://127.0.0.1:{server.server_port}"
        browser = playwright.chromium.launch()
        print(f"Chromium {browser.version} · {origin}")
        try:
            for theme, width, height in (("light", 1280, 820), ("dark", 1280, 820), ("light", 390, 844), ("dark", 390, 844)):
                context = browser.new_context(
                    viewport={"width": width, "height": height}, locale="zh-CN", color_scheme=theme,
                    extra_http_headers={"X-Atelier-Dev": "1"},
                )
                context.set_default_timeout(9_000)
                context.add_init_script("localStorage.setItem('atelier_gate_locale', 'zh-CN')")
                try:
                    page = context.new_page()
                    receipts, errors, failures = wire_fixtures(page)
                    page.goto(f"{origin}/app/?view=classic&preset=clo-sya0942&dev=1")
                    if theme == "light" and width == 1280:
                        index = context.request.get(origin + STOCK_PATH)
                        assert index.ok and "application/json" in index.headers["content-type"]
                        stock = index.json()
                        assert len(stock["entries"]) == 3082 and len({row["preset"] for row in stock["entries"]}) == 15
                        verify_full(page, receipts, args.output)
                        (args.output / "browser-receipt.json").write_text(json.dumps([
                            item["garment"].get("garmentSpec") for item in receipts
                        ], ensure_ascii=False, indent=2))
                        page.goto(f"{origin}/app/?view=classic&preset=clo-sya0942&dev=1")
                    verify_layout(page, args.output, theme, width)
                    assert not errors and not failures, {"console": errors, "http": failures}
                finally:
                    context.close()
        finally:
            browser.close()
            if server:
                server.shutdown()


if __name__ == "__main__":
    main()
