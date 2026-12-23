"""Drive in-stock swatches and shirt measurements in the built workbench."""

import argparse
import json
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


STOCK_PREVIEWS = {
    "S00012077": "modal-210",
    "S00003904": "roma-280",
    "S00013732": "mesh-110",
    "S00012745": "acetate-135",
    "S00011991": "chiffon-95",
    "S00012223": "poplin-130",
    "S00010807": "modal-210",
    "S00009829": "modal-210",
    "S00004390": "roma-280",
    "S00011933": "poplin-130",
    "S00009286": "acetate-135",
    "S00012279": "acetate-135",
    "S00010688": "poplin-130",
}

PREVIEW_FIXTURE = """<!doctype html><output></output><script>
const query = new URLSearchParams(location.search);
const origin = query.get("parentOrigin");
const channel = "atelier-fabric-preview:v1";
addEventListener("message", (event) => {
  const { config, channel: incoming, type } = event.data;
  if (event.source !== parent || event.origin !== origin || incoming !== channel || type !== "configure") return;
  if (config.fabricId !== query.get("fabric")) throw new Error("Preview preset mismatch");
  document.querySelector("output").textContent = JSON.stringify(config);
  parent.postMessage({ channel, type: "state", state: { status: "ready", fabricId: config.fabricId } }, origin);
});
parent.postMessage({ channel, type: "ready" }, origin);
</script>"""


class QuietStaticHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def open_card(page, name):
    reader = page.locator('[data-reader-sheet="true"]')
    if reader.is_visible():
        reader.get_by_role("button", name="关闭 1:1 专注阅读侧栏").click()
    page.get_by_role("button", name="工艺卡", exact=True).click()
    page.get_by_role("button", name=name, exact=True).click()
    page.locator('[data-focus-reader-toggle="true"]').click()
    expect(reader).to_be_visible()
    return reader


def verify(page, args):
    receipt = []

    def handle_api(route):
        if route.request.method == "POST" and route.request.url.endswith("/api/evaluate"):
            receipt.append(route.request.post_data_json["garment"])
            route.fulfill(json={
                "provider": "luna-decisions", "nextElement": "fabric_drape",
                "gates": {key: 0.9 for key in ("views", "color", "fabric", "trim", "sleeve", "silhouette", "closure", "pattern")},
                "confidence": 0.9, "label": "Fabric", "reasoning": "", "optionHints": {},
            })
        else:
            route.fulfill(status=200, json={})

    page.route("**/api/**", handle_api)
    page.route(re.compile(r"/atelier-fabric-probe\.html\?"),
               lambda route: route.fulfill(content_type="text/html", body=PREVIEW_FIXTURE))
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(f"{args.origin}/app/?preset=clo-sya0942&dev=1")
    fabric = open_card(page, "面料与里衬")
    swatches = fabric.locator(".spec-swatch-option")
    expect(swatches).to_have_count(6 if args.baseline else len(STOCK_PREVIEWS))
    page.screenshot(path=args.output / "stock.png", animations="disabled")
    pattern = open_card(page, "基码与纸样")
    expect(pattern.locator('input[name="chest"]')).to_have_value("92")
    page.screenshot(path=args.output / "measurements.png", animations="disabled")
    if args.baseline:
        assert not errors, errors
        return

    fabric = open_card(page, "面料与里衬")
    expect(fabric.get_by_text("公司在库", exact=True)).to_be_visible()
    assert not re.search(r"\b(JSON|API|ERP|Luna|MCP)\b", fabric.inner_text(), re.I)
    expect(swatches.filter(has_text="S00009829")).to_contain_text("缩率风险")
    expect(swatches.filter(has_text="S00012077")).to_contain_text("5–8%氨纶待确认")
    for card, preset in STOCK_PREVIEWS.items():
        swatch = swatches.filter(has_text=card)
        swatch.click()
        expect(swatch).to_have_attribute("aria-pressed", "true")
        if args.preview:
            frame = fabric.locator("iframe")
            expect(frame).to_have_attribute("src", re.compile(rf"[?&]fabric={preset}(?:&|$)"))
            expect(frame).to_be_visible()
            config = json.loads(frame.content_frame.locator("output").inner_text())
            assert config == {
                "fabricId": preset, "cuff": "tight_balloon", "volume": "balloon",
                "interlining": {"collarFuse": True, "placketFuse": False, "cuffFuse": True},
            }, config
    print(f"PASS: {len(STOCK_PREVIEWS)} stock choices and risk tags")
    if args.preview:
        print(f"PASS: {len(STOCK_PREVIEWS)} compatible preview configurations")

    def choose_and_read_chest(card, floor, tight):
        open_card(page, "面料与里衬").locator(".spec-swatch-option").filter(has_text=card).click()
        measurements = open_card(page, "基码与纸样")
        measurements.get_by_role("button", name="紧身", exact=True).click()
        chest = measurements.locator('input[name="chest"]')
        expect(chest).to_have_attribute("min", floor)
        expect(chest).to_have_value(tight)
        return measurements

    choose_and_read_chest("S00012223", "97.35", "98.35")
    choose_and_read_chest("S00003904", "89.35", "95.95")
    choose_and_read_chest("S00013732", "95.35", "97.45")
    choose_and_read_chest("S00010688", "95.35", "97.9")
    pattern = choose_and_read_chest("S00009829", "87.35", "95.35")
    chest = pattern.locator('input[name="chest"]')
    for tier, expected in (("合体", "96.35"), ("较宽松", "102.35"), ("宽松", "110.35")):
        pattern.get_by_role("button", name=tier, exact=True).click()
        expect(chest).to_have_value(expected)
        values = pattern.locator(".pattern-pom-grid input").evaluate_all("(inputs) => inputs.map(i => i.value)")
        assert len(values) == 8 and all(values), values
        if tier == "较宽松":
            expect(pattern.get_by_text("较宽松腰围待版师复核。", exact=False)).to_be_visible()
            expect(pattern.locator('input[name="waist"]')).to_have_value("102.66")
        if tier == "宽松":
            expect(pattern.get_by_text("宽松臀围待版师复核。", exact=False)).to_be_visible()
    print("PASS: four fit tiers, eight populated measurements, all chest floors and thick twill compensation")

    lock = pattern.get_by_role("button", name="锁定尺寸", exact=True)
    chest.fill("87.34")
    expect(lock).to_be_disabled()
    expect(chest).to_have_attribute("aria-invalid", "true")
    chest.fill("87.35")
    pattern.locator('input[name="armhole"]').fill("20.5")
    source = pattern.get_by_label("尺寸来源")
    source.select_option("pattern_master_verified")
    with page.expect_response(lambda response: response.url.endswith("/api/evaluate")
                              and response.request.post_data_json["garment"]["patternConfirmed"]):
        lock.click()
    pattern = open_card(page, "基码与纸样")
    expect(chest).not_to_be_editable()
    expect(source).to_be_disabled()
    expect(pattern.get_by_role("button", name="合体", exact=True)).to_be_disabled()
    expect(pattern.get_by_text("宽松臀围待版师复核。", exact=False)).to_be_visible()
    assert receipt[-1]["chestEaseCm"] == -6
    sent = receipt[-1]["garmentSpec"]
    assert sent["measurements"]["source"] == "pattern_master_verified"
    assert sent["measurements"]["shirtFitTier"] == "loose"
    assert sent["measurements"]["locked"] and sent["measurements"]["pom"]["armhole"] == 20.5
    assert sent["fabric"]["company"]["colorCard"] == "S00009829"
    assert sent["fabric"]["physics"] == {"warpStretchPct": None, "weftStretchPct": None, "gsm": 260, "bending": None}
    fabric = open_card(page, "面料与里衬")
    fabric.locator(".spec-swatch-option").filter(has_text="S00012223").click()
    expect(fabric.get_by_text("成衣胸围至少达到 97.35 cm", exact=False)).to_be_visible()
    expect(fabric.locator(".spec-swatch-option").filter(has_text="S00009829")).to_have_attribute("aria-pressed", "true")
    pattern = open_card(page, "基码与纸样")
    pattern.get_by_role("button", name="解锁尺寸", exact=True).click()
    expect(pattern.get_by_label("尺寸来源")).to_have_value("designer_estimate")
    expect(pattern.locator('input[name="armhole"]')).to_have_value("20.5")
    page.set_viewport_size({"width": 390, "height": 844})
    expect(pattern.locator('input[name="armhole"]')).to_be_editable()
    page.screenshot(path=args.output / "measurements-mobile.png", animations="disabled")
    print("PASS: manual edit, lock and unlock receipts, blocked incompatible fabric switch, 390 px reader")

    page.set_viewport_size({"width": 1280, "height": 820})
    pattern.get_by_role("button", name="关闭 1:1 专注阅读侧栏").click()
    page.get_by_role("button", name="新建项目", exact=True).click()
    expect(open_card(page, "面料与里衬").locator(".spec-swatch-option")).to_have_count(len(STOCK_PREVIEWS))
    pattern = open_card(page, "基码与纸样")
    expect(pattern.get_by_role("button", name="紧身", exact=True)).to_be_disabled()
    pattern.get_by_role("combobox", name="基码", exact=True).select_option("F")
    pattern.get_by_role("button", name="紧身", exact=True).click()
    expect(pattern.get_by_text("均码暂按 M 码估算。")).to_be_visible()
    expect(pattern.locator('input[name="length"]')).to_have_value("58")
    assert all(pattern.locator(".pattern-pom-grid input").evaluate_all("(inputs) => inputs.map(i => i.value)"))
    assert not errors, errors
    print("PASS: stock and eight targets in a blank project with no provider or database calls")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("dist", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--baseline", action="store_true")
    parser.add_argument("--preview", action="store_true")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    handler = partial(QuietStaticHandler, directory=args.dist)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as playwright:
        args.origin = f"http://127.0.0.1:{server.server_port}"
        Thread(target=server.serve_forever, daemon=True).start()
        browser = playwright.chromium.launch()
        context = browser.new_context(viewport={"width": 1280, "height": 820}, locale="zh-CN")
        context.set_default_timeout(8_000)
        context.set_extra_http_headers({"X-Atelier-Dev": "1"})
        context.add_init_script("localStorage.setItem('atelier_gate_locale', 'zh-CN')")
        try:
            verify(context.new_page(), args)
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    main()
