"""Run on Boat from the repository root with a built dist and Python Playwright."""
import argparse
import base64
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
import zipfile

from playwright.sync_api import expect, sync_playwright


@contextmanager
def studio():
    scratch = TemporaryDirectory()
    app = subprocess.Popen(["node", "server/local-studio.mjs", "--isolated", "--port", "0"],
                           env={**os.environ, "ATELIER_GATE_DATA_DIR": scratch.name}, stdout=subprocess.PIPE, text=True)
    try:
        line = app.stdout.readline()
        assert line.startswith("ATELIER_GATE_LOCAL_STUDIO http://127.0.0.1:"), line
        yield line.split()[1]
    finally:
        app.terminate()
        app.wait(timeout=6)
        scratch.cleanup()


STEPS = ["photo", "views", "fabric", "volume", "details", "tryon", "send"]
OUT = Path("results")
ERRORS = []
LOG = []


def check(label, condition, **details):
    assert condition, (label, details)
    LOG.append(dict(check=label, **details))
    print("PASS", label, flush=True)


def new_page(browser, origin, before=None, preset="draped-maxi", width=1440, height=900, lang="zh-CN", dark=False):
    page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1,
                            locale=lang, color_scheme="dark" if dark else "light",
                            extra_http_headers={"X-Atelier-Dev": "1"}, reduced_motion="reduce",
                            accept_downloads=True)
    page.set_default_timeout(6000)
    page.on("pageerror", lambda error: ERRORS.append(str(error)))
    page.on("response", lambda r: ERRORS.append(f"{r.status} {r.url[:120]}") if r.status >= 400 and
            "/api/generate-approval-image" not in r.url and "/api/telemetry/" not in r.url else None)
    if before:
        app = Path(before)
        def baseline(route):
            path = urlparse(route.request.url).path
            if path in ["/app", "/app/"]:
                route.fulfill(path=app / "index.html", content_type="text/html")
            elif path.startswith("/app/assets/"):
                route.fulfill(path=app / "assets" / Path(path).name)
            else:
                route.continue_()
        page.route("**/*", baseline)
    page.goto(f"{origin}/app?dev=1&lang={lang}&preset={preset}", wait_until="networkidle")
    page.locator(".fc-shell:not([inert])").wait_for()
    page.mouse.move(1, 1)
    return page


def shot(p, name):
    p.mouse.move(1, 1)
    p.evaluate("document.fonts.ready")
    p.wait_for_timeout(280)
    p.screenshot(path=OUT / (name + ".png"), animations="disabled")


def node(p, key):
    return p.locator(f'[data-node-id="{key}"]')


def rail(p, step):
    p.locator(f'[data-road-step="{step}"]').click()
    p.wait_for_timeout(80)


def add(p, key):
    node(p, key).locator("[data-add-option]").click()
    assert p.locator(".fc-node.is-selected").get_attribute("data-node-id") != key


def adopt(p, key):
    node(p, key).locator("[data-use-option]").click()
    expect(node(p, key)).to_have_attribute("data-on-road", "true")


def invariant(p):
    chain = p.locator("[data-road-link]").evaluate_all("els => els.map(e => [e.dataset.from,e.dataset.to])")
    main = [p.locator(f'[data-step="{s}"][data-on-road=true]').get_attribute("data-node-id") for s in STEPS]
    assert chain == [[a,b] for a,b in zip(main, main[1:])], (chain, main)
    assert p.locator("[data-on-road=true]").count() == 7
    assert p.locator("[data-road-step]").count() == 7
    assert p.locator(".fc-minimap rect").count() == p.locator("[data-flora-node]").count()
    assert p.locator("[data-option-link]").count() == p.locator("[data-flora-node]").count() - len(STEPS)
    assert not p.locator("[data-on-road=true] [data-remove-option]").count()
    return main


def compare(p, key):
    node(p, key).locator("[data-compare-options]").click()
    expect(p.locator(".fc-shell")).to_have_attribute("data-compare", key.split("-")[0])
    assert p.locator('[data-flora-node]:visible').count() == p.locator(
        f'[data-step="{key.split("-")[0]}"]').count()


def back_to_canvas(p):
    p.locator(".fc-return").click()
    expect(p.locator(".fc-return")).to_have_count(0)


def reload(p):
    p.reload(wait_until="networkidle")
    p.locator(".fc-shell:not([inert])").wait_for()


def move_pointer(p, locator, dx, dy, fraction=0.5):
    box = locator.bounding_box()
    x = box["x"] + box["width"] * fraction
    y = box["y"] + box["height"] * 0.5
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x+dx, y+dy, steps=5)
    p.mouse.up()
    p.wait_for_timeout(60)


def exercise_road(browser, url):
    p = new_page(browser, url)
    for kind in STEPS:
        rail(p, kind)
        if kind == "fabric":
            p.locator("[data-fabric-mode=single]").click()
        add(p, kind)
        other = kind + "-1"
        assert invariant(p) == STEPS
        assert node(p, other).get_attribute("data-letter") == "B"
        compare(p, other)
        adopt(p, other)
        back_to_canvas(p)
        expected = [other if k == kind else k for k in STEPS]
        assert invariant(p) == expected
        compare(p, other)
        adopt(p, kind)
        p.keyboard.press("Escape")
        assert invariant(p) == STEPS
        p.keyboard.press("ArrowDown")
        expect(node(p, other)).to_have_class(re.compile("is-selected"))
        node(p, other).locator("[data-remove-option]").click()
        assert invariant(p) == STEPS and node(p, other).count() == 0
        p.locator(".fc-notices button").click()
        assert invariant(p) == STEPS and node(p, other).count() == 1
        p.keyboard.press("Delete")
        assert invariant(p) == STEPS and not node(p, other).count()
        check(kind + " add, compare, use, switch back, remove and undo", True)
    p.keyboard.press("2")
    note = p.locator(".fc-note input")
    note.fill("A")
    note.press("7")
    note.press("Backspace")
    expect(note).to_have_value("A")
    check("editing text does not invoke canvas shortcuts", invariant(p) == STEPS)
    rail(p, "views")
    p.keyboard.press("Control+d")
    other = node(p, "views-2")
    expect(other).to_have_attribute("data-letter", "C")
    p.locator(".fc-note input").fill("C")
    rail(p, "views")
    expect(p.locator(".fc-note input")).to_have_value("A")
    check("duplicate shortcut, stable numbering and independent notes", invariant(p) == STEPS)
    wire = p.locator('[data-road-link="photo"]')
    old_link = wire.get_attribute("d")
    marker = p.locator('[data-map-id="views"]')
    before = marker.get_attribute("x")
    move_pointer(p, node(p, "views").locator(".fc-media"), 82, 36, 0.15)
    after = marker.get_attribute("x")
    check("moving an input updates both the curve and the map", before != after and old_link != wire.get_attribute("d"))
    geometry = [n.get_attribute("style").split("--counter")[0] for n in p.locator("[data-step=views]").all()]
    compare(p, "views")
    back_to_canvas(p)
    check("compare preserves free placement", geometry == [
        n.get_attribute("style").split("--counter")[0] for n in p.locator("[data-step=views]").all()])
    p.locator(".fc-sample-select").select_option("ivory-corset")
    p.locator(".fc-shell:not([inert])").wait_for()
    assert p.locator("[data-flora-node]").count() == 7
    p.locator(".fc-sample-select").select_option("draped-maxi")
    p.locator(".fc-shell:not([inert])").wait_for()
    reload(p)
    expect(p.locator(".fc-note input")).to_have_value("A")
    check("sample switch and reload restore all cards and positions",
          invariant(p) == STEPS and marker.get_attribute("x") == after and other.count() == 1)
    rail(p, "photo")
    node(p, "photo").locator(".fc-next").click()
    check("next arrow follows the main input", node(p, "views").locator(".fc-context-bar").count() == 1)
    p.close()


def upload(p, key, sample, side="back"):
    path = Path(f"dist/samples/{sample}/{side}.jpg")
    n = node(p, key)
    n.locator('input[type=file]').set_input_files(path)
    expected = base64.b64encode(path.read_bytes()).decode()
    p.wait_for_function("""([key, bytes]) => document.querySelector(
        '[data-node-id="' + key + '"] .fc-media > img')?.src.split(',')[1] === bytes""",
        arg=[key, expected], timeout=6000)


def photos(browser, url):
    p = new_page(browser, url)
    expect(p.locator(".fc-suggested-back")).to_be_visible()
    preview = node(p, "send").locator(".fc-lookbook-tall").nth(1)
    expect(preview.locator("img")).to_have_count(0)
    p.locator(".fc-suggested-back button").click()
    expect(preview.locator("img")).to_have_attribute("src", "/samples/01/back.jpg")
    check("sample back is a suggestion until explicitly chosen", True)
    for i, sample in enumerate(["01", "02", "04"]):
        if i:
            add(p, "views" if i == 1 else "views-1")
        key = "views" if not i else f"views-{i}"
        upload(p, key, sample)
        p.locator(".fc-note input").fill(f"背面 {i+1}")
    compare(p, "views-2")
    shot(p, "backs")
    adopt(p, "views-1")
    back_to_canvas(p)
    check("three independent back photos, B on road", invariant(p)[1] == "views-1")
    src = node(p, "views-1").locator(".fc-media > img").get_attribute("src")
    back = node(p, "send").locator(".fc-lookbook-tall").nth(1)
    expect(back.locator("img")).to_have_attribute("src", src)
    rail(p, "photo")
    with p.expect_file_chooser() as dialog:
        p.locator(".fc-left-rail .is-add").click()
    dialog.value.set_files("dist/samples/02/front.jpg")
    node(p, "photo-1").wait_for()
    assert invariant(p)[0] == "photo"
    adopt(p, "photo-1")
    expect(back.locator("img")).to_have_count(0)
    rail(p, "views")
    assert "用样图" not in node(p, "views-1").inner_text()
    expect(p.locator(".fc-note input")).to_have_value("")
    p.locator(".fc-note input").fill("新图备注")
    upload(p, "views-1", "04")
    rail(p, "photo")
    compare(p, "photo-1")
    adopt(p, "photo")
    back_to_canvas(p)
    expect(back.locator("img")).to_have_attribute("src", src)
    rail(p, "views")
    expect(p.locator(".fc-note input")).to_have_value("背面 2")
    rail(p, "photo")
    check("front upload isolates back references and restores them on reselect", invariant(p)[0] == "photo")
    node(p, "photo").locator('input[type=file]').set_input_files(
        {"name": "wrong.png", "mimeType": "image/png", "buffer": b"not a raster"})
    expect(node(p, "photo").locator('[role=alert]')).to_be_visible()
    check("invalid upload keeps last good reference",
          node(p, "photo").locator(".fc-img").get_attribute("src") == "/samples/01/front.jpg")
    p.close()


SWATCHES = ["modal-210", "poplin-130", "mesh-110", "roma-280", "acetate-135"]


def fabric_choices(p):
    rail(p, "fabric")
    p.locator("[data-fabric-mode=single]").click()
    for i, sku in enumerate(SWATCHES):
        if i:
            add(p, "fabric" if i == 1 else f"fabric-{i-1}")
        swatch = p.locator(f'[data-swatch="{sku}"]')
        swatch.click()
        expect(swatch).to_have_attribute("aria-pressed", "true")
        assert invariant(p) == STEPS
    compare(p, "fabric-4")
    shot(p, "fabrics")
    assert len(set(p.locator("[data-step=fabric] .fc-option-label").all_text_contents())) == 5
    adopt(p, "fabric-1")
    back_to_canvas(p)
    expect(p.locator("[data-swatch=poplin-130]")).to_have_attribute("aria-pressed", "true")
    check("five distinct fabrics, only one in use", invariant(p)[2] == "fabric-1")


def set_zone(p, zone, ratio):
    p.locator('[data-step=volume] select.fc-ctx-btn').select_option(zone)
    p.locator(".fc-slider").fill(str(ratio))
    expect(p.locator(".is-selected .fc-volume-preview")).to_have_attribute("data-rendered", str(ratio))


def set_fit(p, fit, size):
    rail(p, "details")
    p.get_by_label("廓形松量", exact=True).select_option(fit)
    p.get_by_label("样衣尺码", exact=True).select_option(size)


def read_fit(p):
    rail(p, "details")
    return [p.get_by_label(label, exact=True).input_value() for label in ("廓形松量", "样衣尺码")]


def read_pack(p, filename):
    with p.expect_download(timeout=15000) as event, p.expect_response("**/api/export-handoff-pack") as response:
        p.locator(".fc-top-right .is-primary").click()
    event.value.save_as(OUT / filename)
    res = response.value
    assert res.ok, res.status
    receipt = res.json()
    body = res.request.post_data_json
    assert receipt["mode"] == body["mode"] == "draft" and body["garment"]["humanApproved"] is False
    assert not receipt["persisted"] and "cards" not in body and "specBlindSpots" not in body["garment"]
    with zipfile.ZipFile(OUT / filename) as archive:
        entries = set(archive.namelist())
        assert {"WORKER_BRIEF.md", "gallery.html"} <= entries
        assert archive.testzip() is None
        assert receipt["zipBytes"] == (OUT / filename).stat().st_size
        images = {}
        for entry in receipt["files"]:
            payload = archive.read(entry["path"])
            assert hashlib.sha256(payload).hexdigest() == entry["sha256"]
            images.setdefault(entry["role"], []).append(payload)
        assert {n for n in entries if n.startswith("images/")} == {item["path"] for item in receipt["files"]}
        check("real draft ZIP matches receipt / " + filename, True, files=sorted(entries),
              sha256=hashlib.sha256((OUT / filename).read_bytes()).hexdigest())
        return body["garment"], receipt, images, archive.read("WORKER_BRIEF.md").decode()


def design(browser, url):
    p = new_page(browser, url)
    upload(p, "views", "01")
    fabric_choices(p)
    rail(p, "volume")
    p.locator(".pd-lock-btn").click()
    expect(p.locator(".pd-lock-btn")).to_have_class(re.compile("is-locked"))
    p.locator("[data-volume-mode=local3d]").click()
    set_zone(p, "pleated-collar", 2.4)
    add(p, "volume")
    set_zone(p, "hem-drape", 1.6)
    p.locator('[data-step=volume] select.fc-ctx-btn').select_option("pleated-collar")
    expect(p.locator(".fc-slider")).to_have_value("2.4")
    set_zone(p, "pleated-collar", 1.7)
    set_zone(p, "hem-drape", 1.8)
    expect(node(p, "volume").locator("canvas")).to_have_attribute("data-ratio", "2.4")
    compare(p, "volume-1")
    shot(p, "zones")
    adopt(p, "volume-1")
    back_to_canvas(p)
    check("independent collar and hem ratios and locked silhouette", invariant(p)[3] == "volume-1")
    set_fit(p, "relaxed", "L")
    p.get_by_label("穿脱方式", exact=True).select_option("button_placket")
    p.locator(".craft-matrix__chip").first.click()
    expect(p.locator(".craft-matrix__chip--selected")).to_have_count(1)
    rail(p, "tryon")
    add(p, "tryon")
    rail(p, "tryon")
    review = p.locator("[data-road-step=tryon].is-done")
    assert not review.count()
    p.locator("[data-review-look]").click()
    expect(review).to_have_count(1)
    rail(p, "send")
    add(p, "send")
    set_fit(p, "fitted", "S")
    expect(review).to_have_count(0)
    rail(p, "fabric")
    compare(p, "fabric-1")
    adopt(p, "fabric-4")
    back_to_canvas(p)
    reload(p)
    assert read_fit(p) == ["fitted", "S"] and invariant(p)[2] == "fabric-4"
    rail(p, "tryon")
    compare(p, "tryon")
    expect(node(p, "tryon-1").locator(".fc-option-label")).to_contain_text("精梳府绸")
    shot(p, "looks")
    adopt(p, "tryon-1")
    back_to_canvas(p)
    assert read_fit(p) == ["relaxed", "L"]
    check("saved try-on restores fabric and size across reload", invariant(p)[2] == "fabric-1")
    check("the review marker requires an explicit choice and follows that look after reload", review.count() == 1)
    rail(p, "tryon")
    compare(p, "tryon-1")
    adopt(p, "tryon")
    back_to_canvas(p)
    check("newer edits remain usable", read_fit(p) == ["fitted", "S"] and invariant(p)[2] == "fabric-4")
    assert not review.count()
    rail(p, "send")
    compare(p, "send")
    adopt(p, "send-1")
    back_to_canvas(p)
    check("saved delivery restores same complete look", read_fit(p) == ["relaxed", "L"] and invariant(p)[2] == "fabric-1")
    assert review.count() == 1
    rail(p, "send")
    shot(p, "delivery")
    garment, receipt, images, brief = read_pack(p, "chosen.zip")
    spec = receipt["garmentSpec"]
    assert garment["sizeBase"] == "L" and garment["closure"] == "button_placket"
    assert spec["fabric"]["skuId"] == "poplin-130", spec["fabric"]
    assert spec["measurements"]["pom"]["chest"] == 114
    assert len(spec["localCrafts"]) == len(spec["parametricDials"]) == 1
    assert {r["zone"]: r["ratio"] for r in spec["localChecks"]} == {"pleated-collar": 1.7, "hem-drape": 1.8}
    assert images["front_reference"] == [Path("dist/samples/01/front.jpg").read_bytes()]
    assert images["back_reference"] == [Path("dist/samples/01/back.jpg").read_bytes()]
    assert len(images["local_check"]) == 2 and all(img.startswith(b"\x89PNG") for img in images["local_check"])
    assert "114" in brief and "1.8" in brief and "1.7" in brief
    check("ZIP contains only the chosen references, cloth, size, craft, silhouette and local checks", True,
          fabric=spec["fabric"]["skuId"], chest=spec["measurements"]["pom"]["chest"],
          zones=[(c["zone"],c["ratio"]) for c in spec["localChecks"]])
    expect(p.locator("[data-road-step=send]")).to_have_class(re.compile("is-done"))
    with p.expect_popup() as opening:
        p.locator(".is-selected .fc-context-bar button").last.click()
    gallery = opening.value
    gallery.wait_for_url("**/gallery")
    gallery.wait_for_load_state("networkidle")
    check("real lookbook opens with usable images",
          gallery.locator("img").count() >= 4 and gallery.evaluate("Array.from(document.images).every(i => i.naturalWidth > 0)"))
    gallery.close()
    set_fit(p, "regular", "M")
    check("changing main choices invalidates previous export", not p.locator("[data-road-step=send].is-done").count())
    p.close()


def raster(sample, side="back"):
    data = Path(f"dist/samples/{sample}/{side}.jpg").read_bytes()
    mime = "webp" if data.startswith(b"RIFF") else "png" if data.startswith(b"\x89PNG") else "jpeg"
    return f"data:image/{mime};base64," + base64.b64encode(data).decode()


def candidates(browser, url):
    """Return real local rasters in the provider response shape. No provider calls."""
    p = new_page(browser, url)
    pending = []
    p.route("**/api/generate-approval-image", lambda route: pending.append(route))

    def generate(key):
        count = len(pending)
        node(p, key).locator(".fc-context-bar .is-cta").click()
        for _ in range(40):
            if len(pending) > count:
                return pending[-1]
            p.wait_for_timeout(30)
        raise AssertionError("generate did not dispatch")

    def deliver(route, sample, side="back"):
        route.fulfill(json={"candidates": [
            {"id": "option-" + name, "imageUrl": raster(value, side), "status": "pending",
             "presetId": route.request.post_data_json["presetId"], "variantLabel": name, "specRole": "zoom_in"}
            for name, value in [("A", "05"), ("B", sample)]]})

    a, b = node(p, "views"), node(p, "views-1")
    upload(p, "views", "01")
    p.locator(".fc-note input").fill("背面 A")
    first = generate("views")
    add(p, "views")
    p.locator(".fc-note input").fill("背面 B")
    second = generate("views-1")
    assert [r.request.post_data_json["revisionNote"] for r in [first, second]] == ["背面 A", "背面 B"]
    assert all(r.request.post_data_json["candidateCount"] == 2 for r in pending)
    deliver(second, "02")
    expect(b.locator(".fc-ab-card")).to_have_count(2)
    assert not b.locator(".is-picked").count()
    b.locator(".fc-ab-card").last.click()
    deliver(first, "04")
    expect(a.locator(".fc-ab-card")).to_have_count(2)
    assert a.locator(".fc-ab-card img").last.get_attribute("src") == raster("04")
    assert b.locator(".is-picked img").get_attribute("src") == raster("02")
    sent = node(p, "send").locator(".fc-lookbook-tall img").nth(1)
    check("out of order responses stay with their initiating node, no automatic approval",
          not a.locator(".is-picked").count() and sent.get_attribute("src") == raster("01"))
    adopt(p, "views-1")
    assert sent.get_attribute("src") == raster("02")
    b.locator("select").select_option("collar_shoulder_zoom")
    detail = generate("views-1")
    b.locator("select").select_option("back")
    deliver(detail, "04", "front")
    expect(b.locator(".is-picked")).to_have_count(1)
    b.locator("select").select_option("collar_shoulder_zoom")
    expect(b.locator(".fc-ab-card")).to_have_count(2)
    b.locator(".fc-ab-card").last.click()
    check("changing view during generation preserves chosen back", sent.get_attribute("src") == raster("02"))
    garment, _, images, _ = read_pack(p, "images.zip")
    assert len(garment["approvalGallery"]) == 1 and garment["approvalGallery"][0]["status"] == "approved"
    assert images["back_reference"] == [Path("dist/samples/02/back.jpg").read_bytes()]
    check("only the selected detail and chosen back reach the draft", images["spec_zoom_in"] == [
        Path("dist/samples/04/front.jpg").read_bytes()])
    b.locator("select").select_option("back")
    cancelled = generate("views-1")
    upload(p, "views-1", "04")
    deliver(cancelled, "02")
    p.wait_for_timeout(80)
    check("manual upload cancels a pending generation",
          sent.get_attribute("src") == raster("04") and not b.locator(".fc-ab-card").count())
    generate("views-1").fulfill(status=503, json={"error": "unavailable.internal.provider"})
    expect(b.locator("[role=alert]")).to_be_visible()
    check("provider error leaves adopted reference intact without internal details",
          "unavailable.internal.provider" not in p.locator("body").inner_text() and sent.get_attribute("src") == raster("04"))
    add(p, "views-1")
    pending_remove = generate("views-2")
    node(p, "views-2").locator("[data-remove-option]").click()
    deliver(pending_remove, "01")
    reload(p)
    check("removing a running option and reloading preserves the main choice",
          invariant(p)[1] == "views-1" and not node(p, "views-2").count() and sent.get_attribute("src") == raster("04"))
    p.close()


def materials(browser, url):
    p = new_page(browser, url)
    rail(p, "fabric")
    a, b = node(p, "fabric"), node(p, "fabric-1")
    a.locator(".multi-drape__form select").select_option("lantern_sleeve")
    a.locator(".multi-drape__capsule button").nth(3).click()
    a.locator(".multi-drape__material select").first.select_option("07_denim_heavy")
    a.locator(".multi-drape__apply").last.click(timeout=15000)
    assert a.locator(".multi-drape__apply[aria-pressed=true]").count() == 1
    assert a.locator(".multi-drape__apply").last.get_attribute("aria-pressed") == "true"
    add(p, "fabric")
    expect(b.locator(".multi-drape__form select")).to_have_value("lantern_sleeve")
    expect(b.locator(".multi-drape__material select").first).to_have_value("07_denim_heavy")
    b.locator(".multi-drape__material select").first.select_option("02_satin_charmeuse")
    b.locator(".multi-drape__apply").first.click(timeout=15000)
    compare(p, "fabric-1")
    shot(p, "drape")
    check("copy keeps the material setup and supports independent grain direction",
          a.locator(".multi-drape__material select").first.input_value() == "07_denim_heavy" and
          b.locator(".multi-drape__material select").first.input_value() == "02_satin_charmeuse")
    back_to_canvas(p)
    garment, _, _, brief = read_pack(p, "drape.zip")
    receipt = garment["garmentSpec"]["fabricDrapeCompare"]
    check("choosing cloth inside an alternative never changes the adopted fabric",
          receipt["selectedPresetId"] == "07_denim_heavy" and receipt["grainDeg"] == 45 and
          garment["fabric"] == "denim" and garment["garmentSpec"]["fabric"] is None and
          "重磅牛仔 · 45° · 悬垂参考" in brief)
    p.locator("[data-fabric-mode=runway]").click()
    b.locator("[data-compare-layout-toggle]").click()
    b.locator("[data-grid-cloth=heavy]").click()
    b.locator("[data-compare-view=side]").click()
    b.locator("[data-apply-stretch-tier]").click()
    expect(b.locator(".fc-option-label")).to_have_text("硬挺厚料")
    add(p, "fabric-1")
    c = node(p, "fabric-2")
    expect(c.locator("[data-designer-compare]")).to_have_attribute("data-compare-cloth", "heavy")
    expect(c.locator("[data-compare-view=side]")).to_have_attribute("aria-pressed", "true")
    c.locator("[data-compare-swatch=knit]").click()
    c.locator("[data-compare-view=front]").click()
    # Reload directly after the click. Waiting for unrelated UI work here
    # would mask a lost final edit on page teardown.
    reload(p)
    setups = p.locator("[data-designer-compare]").evaluate_all("""nodes => nodes.map(n =>
        [n.dataset.compareCloth, n.querySelector('[data-compare-view][aria-pressed=true]').dataset.compareView])""")
    check("reopening preserves the chosen material and each independent runway preview",
          a.locator(".multi-drape__apply").last.get_attribute("aria-pressed") == "true" and
          setups == [["heavy", "side"], ["knit", "front"]] and invariant(p) == STEPS, setups=setups)
    rail(p, "fabric")
    compare(p, "fabric")
    adopt(p, "fabric-1")
    back_to_canvas(p)
    garment, _, _, brief = read_pack(p, "reference.zip")
    check("a benchmark never claims a matching inventory swatch",
          garment["garmentSpec"]["fabricReference"] == "heavy" and garment["garmentSpec"]["fabric"] is None
          and "硬挺厚料 · 弹力参考 0–5% · 色卡待选" in brief and "醋酸缎" not in brief)
    p.locator("[data-fabric-mode=single]").click()
    p.locator("[data-swatch=poplin-130]").click()
    garment, _, _, brief = read_pack(p, "swatch.zip")
    check("choosing a real swatch removes the benchmark from the draft",
          garment["garmentSpec"]["fabric"]["skuId"] == "poplin-130"
          and "fabricReference" not in garment["garmentSpec"] and "色卡待选" not in brief)
    p.close()


def resilience(browser, url):
    p = new_page(browser, url)
    rail(p, "views")
    for _ in range(26):
        p.keyboard.press("Control+d")
    last = node(p, "views-26")
    expect(last).to_have_attribute("data-letter", "AA")
    compare(p, "views-26")
    adopt(p, "views-26")
    back_to_canvas(p)
    reload(p)
    check("27 alternatives stay on one road across reload",
          invariant(p)[1] == "views-26" and p.locator("[data-step=views]").count() == 27
          and p.locator("[data-option-link]").count() == 26)
    p.close()

    p = new_page(browser, url)
    p.add_init_script("Object.defineProperty(window, 'indexedDB', {value: undefined})")
    reload(p)
    expect(p.locator(".fc-notices .fc-error")).to_be_visible()
    add(p, "views")
    adopt(p, "views-1")
    check("unavailable local storage warns the designer and leaves the canvas usable", invariant(p)[1] == "views-1")
    p.close()

    p = new_page(browser, url)
    rail(p, "send")
    p.evaluate("() => { window.open = () => null }")
    p.locator(".is-selected .fc-context-bar button").last.click()
    fallback = p.locator("a.fc-open-gallery")
    expect(fallback).to_be_visible()
    response = p.request.get(url + fallback.get_attribute("href"))
    assert response.ok and "text/html" in response.headers["content-type"]
    add(p, "send")
    expect(fallback).to_be_visible()
    set_fit(p, "relaxed", "L")
    check("a blocked gallery opens via the backup link only for the exported look", not fallback.count())

    # Exercise the delivery shape for large packs using the same real server ZIP.
    def no_inline_zip(route):
        response = route.fetch()
        assert response.ok
        receipt = response.json()
        receipt.pop("zipBase64", None)
        receipt.pop("galleryHtml", None)
        route.fulfill(json=receipt)
    p.route("**/api/export-handoff-pack", no_inline_zip)
    p.route("**/download.zip", lambda route: route.fulfill(body=b"PK", content_type="application/zip"), times=1)
    p.locator(".fc-top-right .is-primary").click()
    expect(p.locator(".fc-notices .fc-error")).to_be_visible()
    check("a truncated download leaves delivery unfinished", not p.locator("[data-road-step=send].is-done").count())
    garment, receipt, _, _ = read_pack(p, "retry.zip")
    expect(p.locator("[data-road-step=send]")).to_have_class(re.compile("is-done"))
    check("retry downloads the server ZIP and clears the error", "zipBase64" not in receipt
          and garment["sizeBase"] == "L" and not p.locator(".fc-notices .fc-error").count())
    p.close()


def gestures(browser, url):
    p = new_page(browser, url)
    rail(p, "photo")
    source = node(p, "photo")
    port = source.locator("[data-add-option]")
    def start_drag(x, y):
        port.hover()
        p.mouse.down()
        p.mouse.move(x, y, steps=6)
        p.locator(".fc-drop").wait_for(timeout=3000)
    start_drag(250, 460)
    p.keyboard.press("Escape")
    p.mouse.up()
    expect(p.locator(".fc-drop")).to_have_count(0)
    check("Escape cancels the tentative option without adding a card",
          invariant(p) == STEPS and p.locator("[data-step=photo]").count() == 1)
    start_drag(1200, 460)
    expect(p.locator(".fc-drop")).to_have_attribute("data-blocked", "true")
    p.mouse.up()
    check("a drop on a different type cannot splice or fork the road", invariant(p) == STEPS and
          p.locator("[data-step=photo]").count() == 1)
    start_drag(289, 509)
    expect(p.locator(".fc-drop")).to_have_attribute("data-blocked", "false")
    p.screenshot(path=OUT/"drag-preview.png", animations="disabled")
    p.mouse.up()
    copy = node(p, "photo-1")
    copy.wait_for()
    copy_box = copy.bounding_box()
    coords = lambda: [p.locator('[data-map-id=photo-1]').get_attribute(k) for k in ("x", "y")]
    placed = coords()
    check("dragging the plus creates one new option at the pointer",
          p.locator("[data-step=photo]").count() == 2 and invariant(p) == STEPS and
          abs(copy_box["x"] + copy_box["width"]/2 - 289) < 2 and
          abs(copy_box["y"] + copy_box["height"]/2 - 509) < 2)
    shot(p, "dragged")
    compare(p, "photo-1")
    copy.locator("[data-remove-option]").click()
    p.locator(".fc-notices button").click()
    check("undoing removal in comparison restores the real canvas coordinates", placed == coords())
    rail(p, "volume")
    add(p, "volume")
    b = node(p, "volume-1")
    marker = p.locator('[data-map-id="volume-1"]')
    before = (marker.get_attribute("x"), marker.get_attribute("y"))
    scale = lambda: float(p.locator(".fc-viewport").get_attribute("data-canvas-scale"))
    camera = lambda: p.locator(".fc-world").get_attribute("style")
    original = camera()
    move_pointer(p, b.locator(".fc-node-label"), 44, -39)
    check("dragging a title moves the card without zooming or changing the active path",
          before != (marker.get_attribute("x"), marker.get_attribute("y"))
          and camera() == original and invariant(p) == STEPS)
    compare(p, "volume-1")
    add(p, "volume-1")
    back_to_canvas(p)
    marker_c = p.locator('[data-map-id="volume-2"]')
    assert marker_c.get_attribute("x") == marker.get_attribute("x")
    check("adding in compare view uses real canvas positions",
          int(marker_c.get_attribute("y")) > int(marker.get_attribute("y")) + 560 and invariant(p) == STEPS)
    rail(p, "photo")
    initial, start = scale(), camera()
    p.mouse.move(290,100)
    p.mouse.wheel(41, 53)
    p.wait_for_timeout(80)
    check("trackpad swipes pan without zoom", camera() != start and scale() == initial)
    p.keyboard.down("Control")
    p.mouse.wheel(0,-26)
    p.keyboard.up("Control")
    p.wait_for_timeout(80)
    check("trackpad pinch zooms the canvas", scale() > initial)
    rail(p, "tryon")
    initial = camera()
    node(p, "tryon").locator("canvas").hover()
    p.mouse.wheel(0,100)
    p.wait_for_timeout(100)
    check("3D orbit and zoom do not pan the board", initial == camera())
    # Chromium touch dispatch uses the same pointer handlers as a physical pinch.
    session = p.context.new_cdp_session(p)
    session.send("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 2})
    p.set_viewport_size({"width": 390, "height": 844})
    rail(p, "photo")
    initial = scale()
    for typ, xs in [("touchStart",[135,225]), ("touchMove",[105,255]), ("touchEnd",[])]:
        session.send("Input.dispatchTouchEvent", {"type": typ, "touchPoints":[
            {"id": i, "x": x, "y": 105} for i,x in enumerate(xs)]})
    p.wait_for_timeout(80)
    check("two touch points zoom on mobile", scale() > initial*1.3, before=initial, after=scale())
    p.close()


def geometry(p):
    return p.evaluate("""() => {
        const rect = e => e.getBoundingClientRect()
        const broken = []
        const boxes = Array.from(document.querySelectorAll(
          '.fc-top-right,.fc-top-left,.fc-left-rail,.fc-bottom-right,.fc-inspector,'
          + '.is-selected .fc-context-bar,.is-selected [data-add-option],.is-selected .fc-node-tools button,'
          + '.is-selected .fc-node-label'))
        const name = e => e.getAttribute('aria-label') || e.classList[0] || e.textContent
        boxes.forEach((el,i) => {
          const a = rect(el)
          if (!a.width || !a.height || a.top < -1 || a.left < -1 || a.right > innerWidth+1 || a.bottom > innerHeight+1)
            broken.push(name(el) + ' clipped or hidden')
          for (const next of boxes.slice(i+1)) {
            const b = rect(next)
            if (Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)
              broken.push(name(el)+' overlaps '+name(next))
          }
        })
        if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight)
          broken.push('document overflow')
        return broken
    }""")


def responsive(browser, url):
    p = new_page(browser, url, width=375, height=812)
    issues = {}
    for width, height in [(375,812), (540,860), (768,1024), (1024,768), (1280,720), (1440,900), (1920,1080)]:
        p.set_viewport_size({"width": width, "height": height})
        p.emulate_media(color_scheme="dark" if width in (375, 768, 1280) else "light")
        if width == 375:
            p.locator("[data-lang-toggle]").click()
            expect(p.locator("html")).to_have_attribute("lang", "en")
        if width == 540 or width == 1024:
            p.locator("[data-lang-toggle]").click()
        def inspect(step):
            p.wait_for_timeout(65)
            problems = geometry(p)
            if problems:
                issues[f"{width}/{step}"] = problems
            if width in (375, 768, 1280) and step in ("single", "compare", "variant"):
                shot(p, f"size-{width}-{step}")
        rail(p, "views")
        inspect("back")
        rail(p, "fabric")
        if width == 375:
            p.locator("[data-fabric-mode=single]").click()
            p.locator("[data-swatch=modal-210]").click()
        inspect("single")
        add(p, "fabric")
        key = p.locator(".fc-node.is-selected").get_attribute("data-node-id")
        p.locator("[data-swatch=poplin-130]").click()
        inspect("variant")
        if node(p, key).locator("[data-compare-options]").is_visible():
            compare(p, key)
            inspect("compare")
            if node(p, key).locator("[data-use-option]").is_visible():
                adopt(p, key)
                adopt(p, "fabric")
            back_to_canvas(p)
        p.keyboard.press("Delete")
        if node(p, key).count():
            rail(p, "fabric")
            p.keyboard.press("ArrowDown")
            p.keyboard.press("Delete")
        assert invariant(p) == STEPS and not node(p, key).count()
        rail(p, "volume")
        p.locator("[data-volume-mode=local3d]").click()
        inspect("zone")
        rail(p, "details")
        inspect("craft")
        rail(p, "tryon")
        inspect("tryon")
    check("seven viewport sizes, both languages and themes, all main controls reachable",
          not issues, overlaps=issues)
    p.close()


def capture(browser, url, previous):
    if previous:
        p = new_page(browser, url, previous)
        shot(p, "before-initial")
        rail(p, "fabric")
        p.locator("[data-fabric-mode=single]").click()
        shot(p, "before-fabric")
        p.locator('[data-canvas-node=node-fabric] .fc-port-plus').click()
        shot(p, "before-plus")
        p.close()
    p = new_page(browser, url)
    check("one initial chain", invariant(p) == STEPS)
    check("developer claim", p.evaluate("localStorage.ag_dev_claim==='1' && document.cookie.includes('ag_dev=1') && !new URL(location).searchParams.has('dev')"))
    shot(p, "after-initial")
    rail(p, "fabric")
    shot(p, "multi")
    p.locator('[data-fabric-mode=single]').click()
    shot(p, "after-fabric")
    add(p, "fabric")
    shot(p, "after-plus")
    check("same kind added, active unchanged", invariant(p) == STEPS and p.locator("[data-step=fabric]").count() == 2)
    p.locator('[data-swatch=poplin-130]').click()
    node(p, "fabric-1").locator("[data-compare-options]").click()
    shot(p, "pair")
    p.locator(".fc-return").click()
    rail(p, "volume")
    shot(p, "volume")
    p.locator("[data-volume-mode=local3d]").click()
    p.locator("canvas[data-rendered]").wait_for()
    shot(p, "volume-local")
    rail(p, "details")
    shot(p, "details")
    rail(p, "tryon")
    shot(p, "tryon")
    rail(p, "send")
    shot(p, "send")
    p.locator('.fc-left-rail .fc-rail-btn').last.click()
    shot(p, "full")
    p.close()


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--before", type=Path)
    parser.add_argument("--only", default="all", choices=[
        "all", "capture", "road", "photos", "design", "images", "responsive", "gestures", "materials", "resilience",
    ])
    args = parser.parse_args()
    global OUT
    OUT = args.output
    OUT.mkdir(parents=True, exist_ok=True)
    with studio() as url, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--no-sandbox"])
        try:
            if args.only in ("all", "capture"):
                capture(browser, url, args.before)
            if args.only in ("all", "road"):
                exercise_road(browser, url)
            if args.only in ("all", "photos"):
                photos(browser, url)
            if args.only in ("all", "design"):
                design(browser, url)
            if args.only in ("all", "images"):
                candidates(browser, url)
            if args.only in ("all", "responsive"):
                responsive(browser, url)
            if args.only in ("all", "gestures"):
                gestures(browser, url)
            if args.only in ("all", "materials"):
                materials(browser, url)
            if args.only in ("all", "resilience"):
                resilience(browser, url)
            check("no uncaught browser errors or missing assets", not ERRORS, errors=ERRORS)
        except Exception:
            for ctx in browser.contexts:
                for page in ctx.pages:
                    if not page.is_closed():
                        print(page.locator("body").inner_text()[:700], ERRORS, flush=True)
                        shot(page, "failure")
            raise
        finally:
            (OUT / "checks.json").write_text(json.dumps(dict(checks=LOG, errors=ERRORS), ensure_ascii=False, indent=2))
            browser.close()


if __name__ == "__main__":
    run()
