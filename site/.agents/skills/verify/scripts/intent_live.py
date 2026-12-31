"""Run in an isolated Boat browser. Save the actual request for the isolated API round trip."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from canvas_scroll_and_surface_live import ROOT, fresh_page, open_canvas, serve, settle

def run(page, out, width):
    loc = page.locator
    wide = width >= 880
    def click(s):
        loc(s).first.click(timeout=4500)
        settle(page)
    def shot(name):
        settle(page)
        page.screenshot(path=out / f"{name}-{width}.png")
    def select(item):
        if not wide and loc(".intent-back").is_visible():
            click(".intent-back")
        click(f'[data-item="{item}"]')
        assert loc(".intent-editor").get_attribute("data-edit") == item
    def count():
        return int(loc("[data-intent-open] b").inner_text())
    def download(name):
        with page.expect_download() as file:
            click("[data-intent-save]")
        file.value.save_as(out / name)
        return json.loads((out / name).read_text())["garment"]

    assert loc("[data-flora-node]").count() == 7
    start = count()
    click("[data-intent-open]")
    page.wait_for_timeout(550)
    shot("checklist")
    assert loc('[data-step="intent_review"][data-flora-node]').count() == 1
    assert loc("[data-intent-index]").count() == start
    assert loc("[data-intent-lock]").is_disabled()
    assert loc("[data-intent-category]").input_value() == "dress"
    pane = loc(".intent-panel").bounding_box()
    assert pane["x"] >= -1 and pane["x"]+pane["width"] <= width+1, pane
    assert loc(".intent-body").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    assert loc("[data-confirm-profile]").is_visible()
    select("waist")
    shot("waist")
    assert loc(".intent-svg svg").evaluate("el=>el.getBoundingClientRect().bottom<=el.closest('.intent-art').getBoundingClientRect().bottom+1")
    assert loc(".fc-zoom-pill").evaluate("""el=>{
        const box=el.getBoundingClientRect(), entry=document.querySelector('[data-intent-open]').getBoundingClientRect();
        return box.top>=entry.bottom || box.left>=entry.right || box.right<=entry.left || box.bottom<=entry.top
    }""")
    click(".ir-card")
    amount = loc(".intent-cm input")
    before = amount.input_value()
    loc(".ir-range").press("ArrowRight")
    if amount.input_value() == before:
        loc(".ir-range").press("ArrowLeft")
    assert amount.input_value() != before
    amount.fill("93")
    click('[data-decide="confirmed"]')
    assert count()==start-1
    assert loc("[data-confirm-profile]").is_visible()
    click("[data-confirm-profile]")
    assert not loc("[data-confirm-profile]").count()
    select("waist")
    assert amount.input_value()=="93"
    loc(".intent-field").fill("Check ease")
    click('[data-decide="reopen"]')
    assert count()==start
    click('[data-decide="deferred"]')
    assert count()==start
    select("waist")
    amount.fill("93")
    click('[data-decide="confirmed"]')
    if not wide: click(".intent-back")
    click('[data-intent-filter="visual"]')
    select("back")
    assert loc('[data-decide="confirmed"]').is_disabled()
    if wide:
        loc('.intent-editor input[type=file]').set_input_files(ROOT/"dist/samples/01/front.jpg")
        loc(".intent-proof").wait_for()
        click('[data-decide="confirmed"]')
        assert loc('.intent-editor [role=alert]').is_visible()
        assert count()==start-1
    loc('.intent-editor input[type=file]').set_input_files(ROOT/"dist/samples/01/back.jpg")
    loc(".intent-proof").wait_for()
    shot("back")
    click('[data-decide="confirmed"]')
    assert count()==start-2
    if not wide: click(".intent-back")
    loc("[data-intent-sleeve]").select_option("puff")
    click('[data-intent-filter="size"]')
    select("puffHeight")
    shot("puff")
    assert count()==start-1
    if wide:
        click('[data-intent-index][data-intent-id="waist"] [data-badge-x]')
        assert amount.input_value()=="93"
        loc("[data-intent-category]").select_option("pants")
        assert loc('[data-item="inseam"]').count()==1
        assert not loc("[data-intent-sleeve]").count()
        loc("[data-intent-category]").select_option("dress")
        loc("[data-intent-sleeve]").select_option("puff")
        select("waist")
        assert amount.input_value()=="93"
        gar = download("review.json")
        assert gar["designIntent"]["decisions"]["waist"]["value"]==93
        assert gar["backImage"].startswith("data:image/") and gar["backImageSource"]=="real_photo"
        assert "evidence" not in gar["designIntent"]["decisions"]["back"]
        page.wait_for_timeout(650)
        page.reload()
        loc("[data-intent-open]").wait_for()
        page.wait_for_timeout(600)
        click("[data-intent-open]")
        page.wait_for_timeout(450)
        assert loc("[data-intent-sleeve]").input_value()=="puff"
        assert loc('[data-item="waist"]').get_attribute("data-status")=="confirmed"
        assert loc('[data-flora-node][data-step="intent_review"]').count()==1
        click("[data-intent-log]")
        assert "Check ease" in loc(".intent-index").inner_text()
        shot("history")
        click("[data-intent-log]")
        requests=[]
        def collect(route):
            requests.append(route.request.post_data_json)
            route.abort()
        page.route("**/api/export-handoff-pack",collect)
        with page.expect_request("**/api/export-handoff-pack"):
            click(".fc-top-right .is-primary")
        page.wait_for_timeout(200)
        body = requests[0]
        assert body["garment"]["designIntent"]==gar["designIntent"]
        (out/"request.json").write_text(json.dumps(body,ensure_ascii=False))
        before_lock = count()
        select("length")
        for _ in range(before_lock):
            editor=loc(".intent-editor")
            if editor.locator(".intent-cm input").count():
                editor.locator(".intent-cm input").fill("70")
            elif editor.locator(".intent-options button").count():
                click(".intent-options button")
            elif editor.locator(".intent-field").count() > 1:
                editor.locator(".intent-field").first.fill("Fixture")
            click('[data-decide="confirmed"]')
        assert loc("[data-intent-lock]").is_enabled()
        click("[data-intent-lock]")
        assert loc("[data-intent-sleeve]").is_disabled()
        locked=download("fixture-locked.json")
        assert locked["designIntent"]["seal"] and not locked["humanApproved"]
        click("[data-intent-lock]")
        assert loc("[data-intent-sleeve]").is_enabled()
        loc('[data-flora-node][data-step="photo"] input[type=file]').first.set_input_files(ROOT/"dist/samples/02/front.jpg")
        loc("[data-confirm-profile]").wait_for()
        replacement=download("replacement.json")
        assert replacement["id"].startswith("custom-")
        assert not replacement["designIntent"].get("decisions")
        assert not replacement["garmentSpec"]["measurements"]["pom"]
        return dict(initial=start,pending=before_lock,node=pane,locked=True,unlocked=True,replaced=True)
    return dict(initial=start, pending=count(), node=pane)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("output",type=Path)
    p.add_argument("--before",type=Path)
    a=p.parse_args()
    a.output.mkdir(parents=True, exist_ok=True)
    result={}
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        for width,height,locale in [(1440,900,"zh-CN"),(390,844,"zh-CN"),(591,899,"en")]:
            vp=dict(width=width,height=height)
            if a.before:
                with serve(a.before.resolve()) as origin,fresh_page(browser,origin,vp,locale) as page:
                    open_canvas(page,origin,locale)
                    page.screenshot(path=a.output/f"before-{width}.png")
            with serve(ROOT/"dist") as origin,fresh_page(browser,origin,vp,locale) as page:
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                open_canvas(page,origin,locale)
                try:
                    result[width]=run(page,a.output,width)
                    assert not errors,errors
                except Exception as e:
                    page.screenshot(path=a.output/f"error-{width}.png")
                    result[width]={"error":str(e),"exceptions":errors}
                print(width,result[width],flush=True)
                (a.output/"report.json").write_text(json.dumps(result,indent=2))
        browser.close()
    if any("error" in r for r in result.values()): raise SystemExit(1)
