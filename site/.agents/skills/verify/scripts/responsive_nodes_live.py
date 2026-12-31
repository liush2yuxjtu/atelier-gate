#!/usr/bin/env python3
"""Exercise the visual canvas and its editable nodes against a real /app build on Boat."""
import argparse
import json
import math
from pathlib import Path

from playwright.sync_api import sync_playwright

from canvas_scroll_and_surface_live import (
    ROOT, VISUAL_STEPS, check_send_slots, fresh_page, measure, open_canvas, serve, settle,
)

PANELS = ("volume_controls", "views_controls", "fabric_controls", "tryon_controls", "craft_detail")
SIZES = [(591, 899, "zh-CN"), (390, 844, "zh-CN"), (1440, 900, "zh-CN"), (1440, 900, "en")]


def focus(page, step):
    node = page.locator(f'[data-flora-node][data-step="{step}"]')
    # The infinite canvas may have panned the label outside the viewport.
    node.locator(".fc-node-label").evaluate("label => label.click()")
    settle(page)
    return node


def zoom_to(page, scale):
    viewport = page.locator(".fc-viewport")
    current = page.locator('[data-step="volume"][data-flora-node]').evaluate(
        "el => el.getBoundingClientRect().width / el.offsetWidth")
    delta = math.log(current / scale) / 0.0085
    steps = math.ceil(abs(delta) / 24) or 1
    for _ in range(steps):
        viewport.dispatch_event("wheel", dict(ctrlKey=True, deltaY=delta/steps, clientX=295, clientY=450))
    settle(page)


def drawing(node):
    return node.evaluate("""async node => {
      const svg = node.querySelector('[data-dial-svg], svg.pd-stage-real-flat');
      if (!svg) return null;
      const box = svg.getBoundingClientRect();
      const parts = [...svg.querySelectorAll('[data-part-kind], [data-dial-ghost], svg')];
      const rects = parts.filter(e => e.localName !== 'svg').map(e => e.getBoundingClientRect());
      const plate = svg.querySelector('svg');
      if (plate) {
        // An SVG viewport's DOM bounds include clipped siblings on Chromium. Measure
        // painted pixels of the front column, transformed into screen coordinates.
        const image = new Image();
        image.src = plate.querySelector('image').href.baseVal;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = plate.width.baseVal.value;
        canvas.height = plate.height.baseVal.value;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let x0=canvas.width, y0=canvas.height, x1=0, y1=0;
        for (let i=0; i<pixels.length; i+=4) {
          if (pixels[i+3]<20 || pixels[i]>220) continue;
          const x = i/4 % canvas.width, y = Math.floor(i/4 / canvas.width);
          x0=Math.min(x0,x); y0=Math.min(y0,y); x1=Math.max(x1,x); y1=Math.max(y1,y);
        }
        const m = plate.getScreenCTM();
        const start = new DOMPoint(x0, y0).matrixTransform(m);
        const end = new DOMPoint(x1+1, y1+1).matrixTransform(m);
        rects.push({left:start.x, top:start.y, right:end.x, bottom:end.y});
        if (getComputedStyle(plate).overflow !== 'hidden' || x0===0 || x1===canvas.width-1)
          throw new Error('Front column is not isolated');
      }
      const cap = node.querySelector('[data-volume-capsule]').getBoundingClientRect();
      const frame = [node, ...node.querySelectorAll('.fc-media,.pd-visual-stage,.pd-stage-pure'), svg];
      const transparent = frame.every(el => {
        const s = getComputedStyle(el);
        return s.backgroundImage === 'none' && s.backgroundColor === 'rgba(0, 0, 0, 0)' &&
          s.boxShadow === 'none' && !parseFloat(s.borderTopWidth);
      });
      const r = node.getBoundingClientRect();
      return {
        viewBox: svg.getAttribute('viewBox'), value: svg.dataset.valueCm, style: svg.dataset.styleId,
        scale: r.width / node.offsetWidth, transparent, parts: parts.length,
        inkHeight: Math.max(...rects.map(b => b.bottom)) - Math.min(...rects.map(b => b.top)),
        stageHeight: box.height, readout: node.querySelector('[data-volume-capsule]').innerText,
        clear: cap.top >= box.bottom - 1 && cap.left >= r.left-1 && cap.right <= r.right+1,
        cropped: rects.some(b => b.top < box.top-1 || b.bottom > box.bottom+1 ||
                             b.left < box.left-1 || b.right > box.right+1)
      };
    }""")


def run(page, origin, folder, width, locale, baseline=False):
    failures = []
    page.on("pageerror", lambda error: failures.append(str(error)))
    open_canvas(page, origin, locale)
    layout = json.loads((ROOT / "design-system/tokens.json").read_text())["layout"]
    result = {"failures": failures, "focus": {}, "drawings": {}}

    def require(ok, reason):
        if not ok:
            failures.append(reason)

    def shot(name):
        page.screenshot(path=folder / f"{name}.png", animations="disabled")

    def record(name):
        info = drawing(volume)
        result["drawings"][name] = info
        if not baseline:
            require(info and info["transparent"] and info["parts"] and info["clear"] and
                    not info["cropped"] and info["inkHeight"] > 0.80 * info["stageHeight"], name)
        if width == 591:
            shot(name)

    volume = focus(page, "volume")
    record("original")
    volume.locator('[data-spawn-controls="volume"]').click()
    controls = page.locator('[data-step="volume_controls"][data-flora-node]')
    controls.wait_for()
    settle(page)
    if width == 591:
        shot("pair")
    controls.locator('[data-ranked-style="sheath-dress"] button').first.click()
    field = controls.locator("[data-dial-direct-input]")
    field.fill("93")
    field.press("Enter")
    focus(page, "volume")
    record("adjusted")
    offsets = page.evaluate("""() => [document.scrollingElement, document.querySelector('.fc-viewport')]
      .map(el=>[el.scrollLeft,el.scrollTop])""")
    result["afterInputScroll"] = offsets
    require(offsets == [[0, 0], [0, 0]], f"unexpected focus scroll {offsets}")
    adjusted = result["drawings"]["adjusted"]
    require(adjusted and adjusted["style"] == "sheath-dress" and adjusted["value"] == "93", "93 cm")
    if width == 591:
        zoom_to(page, 0.509)
        record("split-51")
        require(abs(result["drawings"]["split-51"]["scale"] - .509) < .005, "51% zoom")
    if baseline:
        return result
    focus(page, "volume")
    volume.locator("[data-lock-node]").click()
    require(volume.get_attribute("data-locked") == "true", "lock failed")
    record("locked")
    volume.locator("[data-lock-node]").click()
    volume.locator('[data-volume-mode="local3d"]').click()
    canvas = volume.locator("canvas[data-rendered]")
    canvas.wait_for()
    require(canvas.evaluate("e=>getComputedStyle(e).objectFit==='contain' && e.dataset.rendered===e.dataset.ratio"),
            "local 3D aspect or render")
    shot("local3d")
    volume.locator('[data-volume-mode="silhouettes"]').click()
    settle(page)
    require(drawing(volume)["value"] == "93", "mode switch lost measurement")

    for step in ("views", "fabric", "tryon", "details"):
        parent = focus(page, step)
        trigger = "[data-craft-pin]" if step == "details" else f'[data-spawn-controls="{step}"]'
        parent.locator(trigger).first.click()
        settle(page)
    page.locator('[data-step="craft_detail"][data-flora-node]').wait_for()
    for step in (*VISUAL_STEPS, *PANELS):
        node = focus(page, step)
        metrics = node.evaluate("""e => {
          const box = e.getBoundingClientRect();
          const children = [e, ...e.querySelectorAll('.fc-node-head,.fc-context-bar,.fc-port-plus,.fc-next')];
          const inside = children.every(el => {
            const b = el.getBoundingClientRect();
            return b.left >= -1 && b.right <= innerWidth+1 && b.top >= -1 && b.bottom <= innerHeight+1;
          });
          const plane = e.querySelector('.fc-pin-plane');
          const img = e.querySelector('.fc-pinned-photo img');
          const registered = !plane || (img.naturalWidth > 0 && getComputedStyle(img).objectFit==='contain' &&
            Math.abs(plane.offsetWidth - plane.offsetHeight * img.naturalWidth / img.naturalHeight) < 2);
          const edge = document.querySelector('path[data-to="'+e.dataset.nodeId+'"]');
          const y = edge?.getPointAtLength(edge.getTotalLength()).y;
          return {inside,registered,width:box.width,height:box.height,
            wireError:e.dataset.satellite ? Math.abs(y - e.offsetTop - e.offsetHeight/2) : 0};
        }""")
        result["focus"][step] = metrics
        require(metrics["inside"] and metrics["registered"] and metrics["wireError"] is not None
                and metrics["wireError"] <= 1, f"focus {step}: {metrics}")
        shot(step)
    quick = focus(page, "details")
    quick.locator("[data-details-mode=quick]").click()
    settle(page)
    require(quick.locator(".fc-pin-plane .fc-pin").count() == 4, "quick pin count")
    quick.locator("[data-details-mode=crafts]").click()
    focus(page, "craft_detail")
    craft_list = page.locator(".cpps-node-body")
    require(craft_list.evaluate("e=>{e.scrollTop=e.scrollHeight; return e.scrollTop>0 && e.clientHeight>0}"),
            "unreachable craft catalog")
    page.get_by_role("button", name="全景" if locale == "zh-CN" else "Overview", exact=True).first.click()
    settle(page)
    shot("overview")
    matrix = measure(page, layout, locale)
    check_send_slots(matrix)
    result["matrix"] = matrix
    failures.extend(matrix["failures"])
    require(len(matrix["nodes"]) == 12 and len(matrix["wires"]) == 20, "incomplete node or wire set")
    return result


def catalog(page, origin, folder):
    """Read actual art and verify the rendered outline at both limits of every dial."""
    open_canvas(page, origin, "zh-CN")
    samples = page.locator(".fc-sample-select")
    failures, plates, styles = [], {}, {}
    for preset in samples.locator("option").evaluate_all("opts=>opts.map(o=>o.value)"):
        samples.select_option(preset)
        volume = focus(page, "volume")
        info = drawing(volume)
        plates[preset] = info
        if not info or info["cropped"] or not info["transparent"] or info["inkHeight"] < 2:
            failures.append(preset)
        page.screenshot(path=folder / f"sample-{preset}.png", animations="disabled")

    samples.select_option("draped-maxi")
    focus(page, "volume").locator('[data-spawn-controls="volume"]').click()
    panel = focus(page, "volume_controls")
    toggle = panel.locator("[data-all-styles-toggle]")
    toggle.click()
    settle(page)
    ids = panel.locator("[data-gallery-style]").evaluate_all("els=>els.map(e=>e.dataset.galleryStyle)")
    if len(set(ids)) != 68:
        failures.append(f"gallery size {len(set(ids))}")
    page.screenshot(path=folder / "gallery.png", animations="disabled")
    for index, style in enumerate(ids):
        if index:
            toggle.evaluate("el=>el.click()")
        panel.locator(f'[data-gallery-style="{style}"] .pd-gallery-tile-pick').evaluate("el=>el.click()")
        settle(page)
        field = panel.locator("[data-dial-direct-input]")
        readings = [drawing(volume)]
        for end in ("min", "max"):
            value = field.get_attribute(end)
            field.fill(value)
            field.press("Enter")
            settle(page)
            info = drawing(volume)
            readings.append(info)
            if float(info["value"]) != float(value):
                failures.append(f"{style} {end} did not update")
        if any(r["cropped"] or not r["clear"] or not r["transparent"] or r["style"] != style
               or r["viewBox"] != readings[0]["viewBox"] for r in readings):
            failures.append(f"{style} frame or crop")
        styles[style] = readings
    return {"failures": failures, "samples": plates, "styles": styles}


def technical_flats(page, origin, folder):
    """Use only bundled evidence in an isolated browser to exercise detail selection."""
    open_canvas(page, origin, "zh-CN")
    page.locator(".fc-sample-select").select_option("charcoal-knit")
    views = focus(page, "views")
    views.locator("select.fc-ctx-btn").select_option("collar_shoulder_zoom")
    settle(page)
    plate = "/samples/10/technical.svg"
    page.route("**/api/generate-approval-image", lambda route: route.fulfill(json={
        "candidates": [{"id": "fixture-technical-flat", "imageUrl": plate,
                        "presetId": "collar_shoulder_zoom", "status": "pending"}]
    }))  # Existing repository vector, no model call or user-visible synthetic result.
    views.locator("[data-views-capsule] button").first.click()
    option = views.locator(".fc-ab-card").first
    option.locator("svg[data-technical-view=all]").wait_for()
    option.click()
    settle(page)
    page.evaluate("""async () => {
      const db = await new Promise((resolve,reject)=>{
        const r=indexedDB.open('atelier-gate-flora-v5',1);
        r.onsuccess=()=>resolve(r.result);r.onerror=reject;
      });
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('boards','readwrite'),store=tx.objectStore('boards');
        const r=store.get('charcoal-knit');
        r.onsuccess=()=>{
          const board=r.result, card=board.cards.find(c=>c.data.kind==='views');
          const set=card.data.byPhoto['charcoal-knit'];
          set.options={};
          store.put(board,'charcoal-knit');
        };
        tx.oncomplete=resolve;tx.onerror=reject;
      }); db.close();
    }""")
    page.reload(wait_until="load")
    settle(page)
    for step in ("views", "send"):
        node = focus(page, step)
        svg = node.locator("svg[data-technical-view=all]").first
        svg.wait_for()
        assert svg.locator("[data-inferred-view=side]").text_content() == "侧面推测"
        assert "侧面推测" in svg.get_attribute("aria-label")
        readback = svg.evaluate("""svg => {
          const b=svg.querySelector('[data-part-kind=original]').getBBox();
          const v=svg.viewBox.baseVal;
          const r=svg.getBoundingClientRect();
          return {inside:b.x>=v.x && b.y>=v.y && b.x+b.width<=v.x+v.width &&
            b.y+b.height<=v.y+v.height, width:r.width,height:r.height};
        }""")
        assert readback["inside"] and min(readback["width"],readback["height"]) > 0, readback
        if step == "views":
            assert svg.evaluate("el=>getComputedStyle(el.closest('.fc-media')).backgroundColor") == "rgba(0, 0, 0, 0)"
            assert svg.evaluate("el=>getComputedStyle(el.closest('.fc-media')).backgroundImage") == "none"
        page.screenshot(path=folder / f"technical-{step}.png", animations="disabled")
    ids = page.locator("svg[data-technical-view] [id]").evaluate_all("els=>els.map(e=>e.id)")
    assert len(ids) == len(set(ids)), "Duplicate technical drawing IDs"
    slot = page.locator("[data-step=send] [data-send-slot=detail]")
    slot.click()
    settle(page)
    assert page.locator("[data-step=volume].is-selected").count() or page.locator("[data-step=details].is-selected").count(), "Delivery detail click did not navigate"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--before", type=Path, help="Unmodified dist directory for matched captures")
    parser.add_argument("--catalog", action="store_true", help="Exercise all samples and dial ranges")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    report = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for width, height, locale in SIZES + (SIZES[:1] if args.before else []):
            baseline = width == 591 and "591-zh-CN" in report
            key = "before" if baseline else f"{width}-{locale}"
            folder = args.output / key
            folder.mkdir(exist_ok=True)
            with serve(args.before.resolve() if baseline else ROOT / "dist") as origin, \
                    fresh_page(browser, origin, dict(width=width, height=height), locale) as page:
                try:
                    report[key] = run(page, origin, folder, width, locale, baseline)
                except Exception as error:
                    page.screenshot(path=folder / "error.png")
                    report[key] = {"failures": [str(error)]}
            print(key, report[key]["failures"], flush=True)
            (args.output / "responsive.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
        if args.catalog:
            folder = args.output / "catalog"
            folder.mkdir(exist_ok=True)
            with serve(ROOT / "dist") as origin, fresh_page(browser, origin, dict(width=591, height=899), "zh-CN") as page:
                report["catalog"] = catalog(page, origin, folder)
            print("catalog", report["catalog"]["failures"], flush=True)
            (args.output / "responsive.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
        if not args.before or args.catalog:
            folder = args.output / "technical"
            folder.mkdir(exist_ok=True)
            with serve(ROOT / "dist") as origin, fresh_page(browser, origin, dict(width=591, height=899), "zh-CN") as page:
                try:
                    technical_flats(page, origin, folder)
                    report["technical"] = {"failures": []}
                except Exception as error:
                    page.screenshot(path=folder / "error.png")
                    report["technical"] = {"failures": [str(error)]}
            print("technical", report["technical"]["failures"], flush=True)
            (args.output / "responsive.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
        browser.close()
    if any(case["failures"] for case in report.values()):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
