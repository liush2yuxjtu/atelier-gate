#!/usr/bin/env python3
"""Check built Atelier Gate canvas geometry, text, topology, and control satellites on Boat."""

import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread


_PARENTS = Path(__file__).resolve().parents
ROOT = _PARENTS[5] if len(_PARENTS) > 5 else _PARENTS[-1]
NODE = '[data-flora-node="true"]'
VISUAL_STEPS = ("photo", "views", "fabric", "volume", "details", "tryon", "send")
BRANCHES = VISUAL_STEPS[1:5]
SEND_WIRE_SLOTS = {
    "photo->send": "front",
    "views->send": "back",
    "fabric->send": "fabric",
    "tryon->send": "tryon",
    "volume->send": "detail",
    "details->send": "detail",
}
DEFAULT_WIRES = {
    *(f"photo->{step}" for step in BRANCHES),
    *(f"{step}->tryon" for step in VISUAL_STEPS[:5]),
    *SEND_WIRE_SLOTS,
}
VIEWPORTS = {
    "desktop-1440": ("zh-CN", {"width": 1440, "height": 900}),
    "desktop-1440-en": ("en", {"width": 1440, "height": 900}),
    "split-520": ("zh-CN", {"width": 520, "height": 900}),
    "mobile-390": ("zh-CN", {"width": 390, "height": 844}),
}

MEASURE = r"""
({ steps, nodeSelector }) => {
  const tolerance = 2;
  const chrome = [
    ".fc-context-bar", ".fc-node-head", "[data-add-option]", "[data-add-menu]", ".fc-retarget-menu",
  ].join(",");
  const listSelector = '[data-scroll-list="true"]';
  const hiddenCopySelector = ".sr-only, [hidden]";
  const bannedCopy = /\b(?:SPU|ERP|WASM|kPa|DAG|API|JSON|Luna|JEV|slopers?|presets?)\b|⌘\s*K/gi;
  const heroSelector = "img, canvas, svg, .fc-lookbook, .fc-ab-grid, .fc-empty-media";
  const axes = ["Top", "Right", "Bottom", "Left"];
  const corners = ["TopLeft", "TopRight", "BottomRight", "BottomLeft"];
  const visible = (el) => {
    const rect = el.getBoundingClientRect();
    // Pan/zoom can move a rendered node off-screen. Measure its full layout anyway.
    return rect.width > 0 && rect.height > 0 && el.checkVisibility({
      visibilityProperty: true, opacityProperty: true,
    });
  };
  const intersect = (a, b) => ({
    left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom),
  });
  const area = ({ left, top, right, bottom }) =>
    Math.max(right - left, 0) * Math.max(bottom - top, 0);
  const contained = (outer, inner) =>
    inner.left >= outer.left - tolerance && inner.top >= outer.top - tolerance &&
    inner.right <= outer.right + tolerance && inner.bottom <= outer.bottom + tolerance;
  const describe = (el) => [el.localName, ...el.classList].join(".");
  const opaque = (color) => color !== "transparent" && !/[,/]\s*0(?:\.0+)?%?\s*\)$/.test(color);
  const background = (style) => style.backgroundImage !== "none" || opaque(style.backgroundColor)
    ? [style.backgroundImage, style.backgroundColor].join(" ")
    : null;
  const isScroll = (value) => ["auto", "scroll", "overlay"].includes(value);

  function withElementsHidden(elements, read) {
    const originalStyles = elements.map((el) => [el, el.getAttribute("style")]);
    try {
      for (const el of elements) el.style.setProperty("display", "none", "important");
      return read();
    } finally {
      for (const [el, style] of originalStyles) {
        if (style === null) el.removeAttribute("style");
        else el.setAttribute("style", style);
      }
    }
  }

  function nodeCopy(node, nodeRect) {
    const excluded = [...node.querySelectorAll(`${hiddenCopySelector}, .fc-context-bar`)].filter((el) =>
      el.matches(hiddenCopySelector) || area(intersect(el.getBoundingClientRect(), nodeRect)) === 0,
    );
    // Count the node header and media. Ignore context bars positioned fully outside the node.
    const renderedText = withElementsHidden(excluded, () => node.innerText);
    const visibleText = renderedText.replace(/\s+/g, "");
    const inputs = [...node.querySelectorAll("input[placeholder]")].filter((el) =>
      !el.closest(hiddenCopySelector) && visible(el),
    );
    const placeholders = inputs.map((el) => {
      const text = el.placeholder.trim();
      return { element: describe(el), text, charCount: text.length };
    });
    const shownPlaceholders = inputs.filter((el) => el.matches(":placeholder-shown"))
      .map((el) => el.placeholder);
    const readableCopy = [renderedText, ...shownPlaceholders].join("\n");
    const bannedVisibleTerms = [...new Set(readableCopy.match(bannedCopy) ?? [])];
    return { visibleText, visibleCharCount: visibleText.length, bannedVisibleTerms, placeholders };
  }

  function scrollport(el) {
    const rect = el.getBoundingClientRect();
    const sx = rect.width / el.offsetWidth;
    const sy = rect.height / el.offsetHeight;
    const left = rect.left + el.clientLeft * sx;
    const top = rect.top + el.clientTop * sy;
    return { left, top, right: left + el.clientWidth * sx, bottom: top + el.clientHeight * sy };
  }

  function innerScroll(node, media, satellite) {
    const scrollboxes = [];
    const addOverflow = (el, checkX, checkY) => {
      const x = el.scrollWidth - el.clientWidth;
      const y = el.scrollHeight - el.clientHeight;
      if ((checkX && x > tolerance) || (checkY && y > tolerance)) {
        scrollboxes.push({ element: describe(el), overflowX: x, overflowY: y });
      }
    };
    // External absolute chrome can inflate scrollWidth/scrollHeight even with no inner scroll.
    // Exclude it during extent measurement only. Keep screenshots and control rects unchanged.
    const external = [...node.querySelectorAll(chrome)]
      .filter((el) => ["absolute", "fixed"].includes(getComputedStyle(el).position));
    withElementsHidden(external, () => {
      addOverflow(node, true, true);
      if (media) addOverflow(media, true, true);
      for (const el of node.querySelectorAll("*")) {
        if (el === media || !(el instanceof HTMLElement) || el.closest(chrome)) continue;
        if (satellite && el.closest(listSelector)) continue;
        // Also catch a nested vertical scroll trap that fits inside both outer boxes.
        if (isScroll(getComputedStyle(el).overflowY) && visible(el)) addOverflow(el, false, true);
      }
    });
    return scrollboxes;
  }

  function clippedControls(node, nodeRect, satellite) {
    const clipped = [];
    for (const el of node.querySelectorAll("button, input, select")) {
      if (!visible(el) || el.closest(chrome)) continue;
      const list = satellite ? el.closest(listSelector) : null;
      const rect = el.getBoundingClientRect();
      const visibleRect = list ? intersect(rect, scrollport(list)) : rect;
      if (area(visibleRect) > 0 && !contained(nodeRect, visibleRect)) {
        clipped.push({ element: describe(el), label: el.getAttribute("aria-label") || el.textContent.trim() });
      }
    }
    return clipped;
  }

  function cardDepth(media, bounds, scaleArea) {
    const depths = new Map();
    const backdrops = new Map();
    let maxDepth = 0;
    backdrops.set(media, background(getComputedStyle(media)));
    for (const el of media.querySelectorAll("*")) {
      const style = getComputedStyle(el);
      const behind = backdrops.get(el.parentElement);
      const fill = background(style);
      backdrops.set(el, fill ?? behind);
      if (!(el instanceof HTMLElement) || el.matches("img, canvas, video, input")) continue;
      if (!visible(el) || area(intersect(el.getBoundingClientRect(), bounds)) / scaleArea < 120 * 60) continue;
      const pixels = (value, size) => parseFloat(value) * (value.endsWith("%") ? size / 100 : 1);
      const rounded = corners.some((corner) => {
        const [x, y = x] = style[`border${corner}Radius`].split(" ");
        return pixels(x, el.offsetWidth) >= 6 && pixels(y, el.offsetHeight) >= 6;
      });
      if (!rounded) continue;
      const border = axes.some((side) =>
        parseFloat(style[`border${side}Width`]) > 0 &&
        !["none", "hidden"].includes(style[`border${side}Style`]) &&
        opaque(style[`border${side}Color`]),
      );
      const shadowColors = style.boxShadow.match(/[a-z]+\([^)]*\)/g) ?? [];
      const shadow = shadowColors.some(opaque);
      if (fill === behind || !fill) {
        if (!border && !shadow) continue;
      }
      let parent = el.parentElement;
      while (parent !== media && !depths.has(parent)) parent = parent.parentElement;
      const depth = (depths.get(parent) ?? 0) + 1;
      depths.set(el, depth);
      maxDepth = Math.max(maxDepth, depth);
    }
    return maxDepth;
  }

  const nodes = [...document.querySelectorAll(nodeSelector)].filter(visible).map((node) => {
    const { nodeId: id, step, nodeLive } = node.dataset;
    const satellite = node.dataset.satellite === "true";
    const nodeRect = node.getBoundingClientRect();
    const media = [...node.querySelectorAll(".fc-media")].find(visible);
    let heroVisualAreaRatio = !satellite && steps.includes(step ?? id) ? 0 : null;
    let nestedCardDepthMax = 0;
    if (media && !satellite) {
      const mediaRect = media.getBoundingClientRect();
      const bounds = intersect(nodeRect, mediaRect);
      const scaleArea = area(mediaRect) / (media.offsetWidth * media.offsetHeight);
      nestedCardDepthMax = cardDepth(media, bounds, scaleArea);
      if (heroVisualAreaRatio !== null) {
        let heroArea = 0;
        for (const el of media.querySelectorAll(heroSelector)) {
          if (!visible(el) || (el instanceof HTMLImageElement && !el.naturalWidth)) continue;
          heroArea = Math.max(heroArea, area(intersect(el.getBoundingClientRect(), bounds)));
        }
        heroVisualAreaRatio = heroArea / area(mediaRect);
      }
    }
    const scrollTraps = innerScroll(node, media, satellite);
    const clipped = clippedControls(node, nodeRect, satellite);
    return {
      id, step, satellite, live: nodeLive === "true", nestedCardDepthMax, heroVisualAreaRatio,
      ...nodeCopy(node, nodeRect),
      innerScrollTrapCount: scrollTraps.length, scrollTraps,
      clippedControlCount: clipped.length, clippedControls: clipped,
    };
  });
  const send = document.querySelector(`${nodeSelector}[data-node-id="send"]`);
  const tiles = [...(send?.querySelectorAll("[data-send-slot]") ?? [])];
  const ports = [...(send?.querySelectorAll("[data-send-slot-port]") ?? [])];
  const sendLeft = send?.getBoundingClientRect().left;
  const offEdgePorts = ports.filter((port) => {
    const rect = port.getBoundingClientRect();
    return !visible(port) || rect.left > sendLeft + tolerance || rect.right < sendLeft - tolerance;
  });
  const sendSlots = {
    tiles: tiles.map((tile) => tile.dataset.sendSlot),
    ports: ports.map((port) => port.dataset.sendSlotPort),
    offEdgePorts: offEdgePorts.map((port) => port.dataset.sendSlotPort),
  };
  const wires = [...document.querySelectorAll("[data-dag-link]")].map((wire) => {
    const edge = wire.dataset.dagLink;
    const targetY = edge.endsWith("->send") && wire instanceof SVGPathElement
      ? wire.getPointAtLength(wire.getTotalLength()).y
      : null;
    return { edge, live: wire.dataset.edgeLive === "true", targetSlot: wire.dataset.targetSlot ?? null, targetY };
  });
  return { locale: document.documentElement.lang, nodes, wires, sendSlots };
}
"""


class BuiltSite(SimpleHTTPRequestHandler):
    def __init__(self, *args, directory, app_dir, **kwargs):
        self.app_dir = app_dir
        super().__init__(*args, directory=directory, **kwargs)

    def translate_path(self, path):
        resolved = Path(super().translate_path(path))
        relative = resolved.relative_to(self.directory)
        if relative == Path("app"):
            return str(self.app_dir / "index.html")
        if relative.parts[:1] == ("app",):
            return str(self.app_dir.joinpath(*relative.parts[1:]))
        return str(resolved)

    def log_message(self, *_args):
        pass


@contextmanager
def serve(dist, port=0, app_dir=None):
    app_dir = app_dir or dist / "app"
    if not (app_dir / "index.html").is_file():
        raise FileNotFoundError(f"Missing built app: {app_dir / 'index.html'}")
    handler = partial(BuiltSite, directory=str(dist), app_dir=app_dir)
    with ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            thread.join()


@contextmanager
def fresh_page(browser, origin, viewport, locale):
    context = browser.new_context(
        viewport=viewport, locale=locale, device_scale_factor=1,
        reduced_motion="reduce", service_workers="block", extra_http_headers={"X-Atelier-Dev": "1"},
    )

    def isolate(route):
        local_read = (
            route.request.url.startswith(f"{origin}/")
            and route.request.method in ("GET", "HEAD")
            and not route.request.url.startswith(f"{origin}/api/")
        )
        if local_read:
            route.continue_()
        else:
            route.abort()

    try:
        context.route("**/*", isolate)
        page = context.new_page()
        page.set_default_timeout(8000)
        yield page
    finally:
        context.close()


def open_canvas(page, origin, locale):
    response = page.goto(f"{origin}/app?lang={locale}", wait_until="load", timeout=20000)
    if not response or not response.ok:
        raise RuntimeError(f"Built /app did not load: {response.status if response else 'no response'}")
    page.locator(NODE).first.wait_for(state="visible")
    settle(page)


def settle(page):
    page.evaluate("""async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }""")


def measure(page, layout, locale, *, check_default=False):
    result = page.evaluate(MEASURE, {"steps": VISUAL_STEPS, "nodeSelector": NODE})
    nodes = result["nodes"]
    visual_limit = layout["visualNodeMaxVisibleCharsEn" if locale == "en" else "visualNodeMaxVisibleCharsZh"]
    placeholder_limit = layout["controlPlaceholderMaxChars"]
    result["visualNodeMaxVisibleChars"] = visual_limit
    result["controlPlaceholderMaxChars"] = placeholder_limit
    result["innerScrollTrapCount"] = sum(node["innerScrollTrapCount"] for node in nodes)
    result["clippedControlCount"] = sum(node["clippedControlCount"] for node in nodes)
    result["nestedCardDepthMax"] = max((node["nestedCardDepthMax"] for node in nodes), default=0)
    failures = result["failures"] = []
    if result["locale"] != locale:
        failures.append(f"Expected page language {locale}, rendered {result['locale']!r}")
    missing = sorted(set(VISUAL_STEPS) - {node["id"] for node in nodes if not node["satellite"]})
    if missing:
        failures.append(f"Missing visible visual nodes: {', '.join(missing)}")
    for node in nodes:
        for key in ("innerScrollTrapCount", "clippedControlCount"):
            if node[key]:
                failures.append(f"{node['id']} {key}={node[key]}")
        if node["nestedCardDepthMax"] > layout["maxNestedCardDepth"]:
            failures.append(f"{node['id']} nestedCardDepthMax={node['nestedCardDepthMax']}")
        ratio = node["heroVisualAreaRatio"]
        if ratio is not None and ratio < layout["pureVisualNodeMinRatio"]:
            failures.append(f"{node['id']} heroVisualAreaRatio={ratio:.3f}")
        if node["bannedVisibleTerms"]:
            banned = ", ".join(node["bannedVisibleTerms"])
            failures.append(f"{node['id']} contains developer copy: {banned}")
        if node["satellite"]:
            for placeholder in node["placeholders"]:
                if placeholder["charCount"] > placeholder_limit:
                    failures.append(
                        f"{node['id']} {placeholder['element']} placeholder has "
                        f"{placeholder['charCount']} chars (max {placeholder_limit})"
                    )
        elif not 0 < node["visibleCharCount"] <= visual_limit:
            failures.append(
                f"{node['id']} visibleCharCount={node['visibleCharCount']} "
                f"outside 1–{visual_limit} for {locale}"
            )
    if check_default:
        edges = {wire["edge"] for wire in result["wires"]}
        result["missingDefaultEdges"] = sorted(DEFAULT_WIRES - edges)
        result["unexpectedDefaultEdges"] = sorted(edges - DEFAULT_WIRES)
        result["defaultTopologyIsNonLinear"] = edges == DEFAULT_WIRES and len(result["wires"]) == len(edges)
        if not result["defaultTopologyIsNonLinear"]:
            failures.append("Default topology differs from parallel fan-out and convergence")
    return result


def overview(page):
    page.get_by_role("button", name="全景", exact=True).first.click()
    settle(page)


def check_send_slots(result):
    failures = result["failures"]
    expected_slots = sorted(set(SEND_WIRE_SLOTS.values()))
    for kind in ("tiles", "ports"):
        slots = result["sendSlots"][kind]
        if sorted(slots) != expected_slots:
            failures.append(f"Send {kind} must contain each delivery slot once, found {slots}")
    if result["sendSlots"]["offEdgePorts"]:
        failures.append(f"Send ports outside the left edge: {result['sendSlots']['offEdgePorts']}")

    incoming = [wire for wire in result["wires"] if wire["edge"].endswith("->send")]
    wire_slots = {wire["edge"]: wire["targetSlot"] for wire in incoming}
    if wire_slots != SEND_WIRE_SLOTS:
        failures.append(f"Send wires point to the wrong delivery slots: {wire_slots}")

    endpoint_rows = {}
    for wire in incoming:
        if wire["targetY"] is None:
            failures.append(f"{wire['edge']} has no SVG Y endpoint")
            continue
        endpoint_rows.setdefault(wire["targetSlot"], set()).add(round(wire["targetY"]))
    distinct_rows = set().union(*endpoint_rows.values())
    if len(distinct_rows) != sum(map(len, endpoint_rows.values())):
        failures.append("Send wires targeting different slots share a Y endpoint")


def check_free_add(page, result):
    toggle = page.locator('[data-free-add-toggle="true"]')
    palette = page.locator('[data-free-add-palette="true"]')
    toggle.click()
    palette.wait_for(state="visible")
    toggle.click()
    palette.wait_for(state="hidden")
    result["freeAddToolbar"] = page.locator("[data-road-step]").count() == 0
    if not result["freeAddToolbar"]:
        result["failures"].append("The old linear stepper still renders on the default canvas")


def spawn_controls(page, layout):
    satellite_ids = {}
    spawn_failures = []
    for parent in ("fabric", "volume", "views", "tryon"):
        try:
            overview(page)
            page.locator(f'[data-node-id="{parent}"] [data-spawn-controls="{parent}"]').click()
            satellite = page.locator(f'{NODE}[data-satellite="true"][data-step="{parent}_controls"]')
            satellite.wait_for(state="visible")
            satellite_ids[parent] = satellite.get_attribute("data-node-id")
        except Exception as error:
            spawn_failures.append(f"{parent} controls: {error}")
    overview(page)
    result = measure(page, layout, "zh-CN")
    result["failures"].extend(spawn_failures)
    live_nodes = {node["id"] for node in result["nodes"] if node["satellite"] and node["live"]}
    live_wires = {wire["edge"] for wire in result["wires"] if wire["live"]}
    result["spawnedControls"] = satellite_ids
    for parent, satellite in satellite_ids.items():
        if satellite not in live_nodes or f"{parent}->{satellite}" not in live_wires:
            result["failures"].append(f"{parent} did not spawn a visible live control node with a live wire")
    return result


def capture(page, output, key, result):
    try:
        page.screenshot(path=output / f"{key}.png", animations="disabled")
        result["screenshot"] = f"{key}.png"
    except Exception as error:
        result["failures"].append(f"Screenshot: {error}")


def run_candidate(browser, origin, output, layout, report):
    for key, (locale, viewport) in VIEWPORTS.items():
        with fresh_page(browser, origin, viewport, locale) as page:
            try:
                open_canvas(page, origin, locale)
                result = measure(page, layout, locale, check_default=True)
                if key in ("desktop-1440", "desktop-1440-en"):
                    check_send_slots(result)
            except Exception as error:
                result = {"failures": [str(error)]}
            capture(page, output, key, result)
            report["viewports"][key] = result
            if key == "desktop-1440":
                try:
                    check_free_add(page, result)
                except Exception as error:
                    result["failures"].append(f"Free add toolbar: {error}")
                try:
                    result = spawn_controls(page, layout)
                except Exception as error:
                    result = {"failures": [str(error)]}
                capture(page, output, "controls-spawned-1440", result)
                report["controlsSpawned"] = result


def run_baseline(browser, dist, before, output, report):
    baseline_dist = before.parent if (before.parent / "samples").is_dir() else dist
    with serve(baseline_dist, app_dir=before) as origin:
        for key in ("desktop-1440", "split-520"):
            result = {"failures": []}
            locale, viewport = VIEWPORTS[key]
            with fresh_page(browser, origin, viewport, locale) as page:
                try:
                    open_canvas(page, origin, locale)
                except Exception as error:
                    result["failures"].append(str(error))
                capture(page, output, f"before-{key}", result)
            report["before"][key] = result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out_dir", type=Path)
    parser.add_argument("--dist", type=Path, default=ROOT / "dist")
    parser.add_argument("--before", type=Path, help="Previous build's dist/app directory")
    parser.add_argument("--port", type=int, default=0, help="Loopback port (default: ephemeral)")
    args = parser.parse_args()
    output = args.out_dir.resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {"viewports": {}, "controlsSpawned": {}, "before": {}, "failures": []}

    try:
        from playwright.sync_api import sync_playwright

        layout = json.loads((ROOT / "design-system/tokens.json").read_text(encoding="utf8"))["layout"]
        with serve(args.dist.resolve(), args.port) as origin, sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            try:
                run_candidate(browser, origin, output, layout, report)
                if args.before:
                    run_baseline(browser, args.dist.resolve(), args.before.resolve(), output, report)
            finally:
                browser.close()
    except Exception as error:
        report["failures"].append(str(error))

    checks = [*report["viewports"].values(), report["controlsSpawned"], *report["before"].values()]
    report["passed"] = not report["failures"] and all(not check.get("failures") for check in checks)
    report_file = output / "report.json"
    report_file.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf8")
    print(f"{'PASS' if report['passed'] else 'FAIL'} {report_file}")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
