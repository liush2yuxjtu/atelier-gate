"""Exercise the actual built app in Boat Chromium. Use stock reader fixtures for local HTTP only."""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import argparse
import json
from stock_shirt_live import QuietStaticHandler, open_card, wire_fixtures, sync_playwright, expect


def exercise(root, output, before=False):
    handler = partial(QuietStaticHandler, directory=root)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as playwright:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = playwright.chromium.launch()
        context = browser.new_context(viewport={"width":1280,"height":820}, locale="zh-CN",
                                      extra_http_headers={"X-Atelier-Dev":"1"})
        context.set_default_timeout(8000)
        context.add_init_script("localStorage.setItem('atelier_gate_locale','zh-CN')")
        page = context.new_page()
        req, errors, failures = wire_fixtures(page)
        try:
            page.goto(f"http://127.0.0.1:{server.server_port}/app/?preset=clo-sya0942&dev=1")
            reader = open_card(page,"面料与里衬")
            reader.locator('[data-spec-section="local3d"]').click()
            reader.locator("canvas").first.wait_for()
            page.wait_for_timeout(550)
            page.screenshot(path=output/("before.png" if before else "after.png"))
            opener = reader.locator("[data-open-atlas]")
            opener.click()
            frame = page.frame_locator(".atlas-dialog iframe")
            search = frame.get_by_role("searchbox", name="搜索图谱")
            for code, label in [("P05-03","贴袋"), ("K11-10","验针")]:
                search.fill(code)
                expect(frame.locator(".pa-title")).to_contain_text(label)
                page.screenshot(path=output/(code + ("-before.png" if before else "-after.png")))
            if before:
                return
            search.fill("sample:P05-03")
            size = frame.locator(".pa-size")
            size.locator("[name=width]").fill("145")
            size.locator("[name=height]").fill("180")
            expect(frame.locator(".pa-study svg")).to_have_attribute("aria-label","贴袋 · 145 × 180 mm")
            save = frame.get_by_text("带回款式", exact=True)
            save.click()
            sample = reader.locator('[data-pattern-reference="sample:P05-03"]')
            expect(sample).to_contain_text("未验证")
            opener.click()
            search.fill("K11-10")
            for key, n in dict(required=24, checked=24, limit=1.2, testSize=1.2, unresolved=1).items():
                frame.locator(f'.pa [name="{key}"]').fill(str(n))
            frame.locator(".pa [name=startTest]").select_option("true")
            feedback = frame.locator(".pa-feedback")
            expect(feedback).to_have_attribute("data-status","UNVERIFIED")
            save.click()
            needle = reader.locator('[data-pattern-reference="K11-10"]')
            expect(needle).to_contain_text("未验证")
            needle.locator("button").first.click()
            expect(frame.locator(".pa [name=startTest]")).to_have_value("true")
            frame.locator(".pa [name=endTest]").select_option("true")
            expect(feedback).to_have_attribute("data-status","FAIL")
            page.screenshot(path=output/"alarm.png")
            save.click()
            expect(needle).to_contain_text("量项超限")
            page.reload()
            reader = open_card(page,"面料与里衬")
            expect(needle).to_contain_text("量项超限")
            sample.locator("button").first.click()
            expect(size.locator("[name=width]")).to_have_value("145")
            expect(size.locator("[name=height]")).to_have_value("180")
            page.screenshot(path=output/"pocket-reopened.png")
            save.click()
            needle.locator("button").first.click()
            expect(frame.locator(".pa [name=unresolved]")).to_have_value("1")
            expect(frame.locator(".pa [name=endTest]")).to_have_value("true")
            frame.locator(".pa [name=unresolved]").fill("0")
            expect(feedback).to_have_attribute("data-status","PASS")
            page.screenshot(path=output/"resolved.png")
            save.click()
            expect(needle).to_have_count(1)
            expect(needle).to_contain_text("量项符合")
            opener.click()
            frame.locator('[data-piece="simon.collarStand"]').click()
            page.screenshot(path=output/"collar.png")
            frame.get_by_text("带回款式",exact=True).click()
            collar = reader.locator('[data-pattern-reference="fs:simon/simon.collarStand"]')
            expect(collar).to_contain_text("未验证")
            opener.click()
            frame.get_by_role("searchbox",name="搜索图谱").fill("S07")
            for key, n in dict(frontCap=21,frontHole=20,backCap=24,backHole=22).items():
                frame.locator(f'.pa [name="{key}"]').fill(str(n))
            frame.locator(".pa [name=knit]").select_option("true")
            expect(frame.locator(".pa-feedback")).to_have_attribute("data-status","FAIL")
            frame.get_by_text("带回款式",exact=True).click()
            ref = reader.locator('[data-pattern-reference="S07"]')
            expect(ref).to_contain_text("量项超限")
            page.screenshot(path=output/"saved.png")
            ref.locator("button").first.click()
            expect(frame.locator('[name="backCap"]')).to_have_value("24")
            expect(frame.locator(".pa-feedback")).to_have_attribute("data-status","FAIL")
            frame.locator(".pa [name=knit]").select_option("false")
            frame.get_by_text("带回款式",exact=True).click()
            expect(ref).to_contain_text("量项符合")
            expect(ref).to_have_count(1)
            # Re-open the card from the workspace instead of relying on the mounted iframe.
            reader = open_card(page,"面料与里衬")
            expect(ref).to_contain_text("量项符合")
            expect(collar).to_have_count(1)
            ref.locator("button").last.click()
            expect(ref).to_have_count(0)
            expect(collar).to_have_count(1)
            page.reload()
            reader = open_card(page,"面料与里衬")
            expect(collar).to_have_count(1)
            expect(ref).to_have_count(0)
            expect(needle).to_contain_text("量项符合")
            collar.locator("button").first.click()
            expect(frame.locator('[data-piece="simon.collarStand"]')).to_be_visible()
            expect(frame.locator(".pa-title")).to_contain_text("领座")
            frame.get_by_role("searchbox",name="搜索图谱").fill("exp_comp_pocket_roo")
            expect(frame.locator(".pa-title")).to_contain_text("袋鼠袋")
            frame.get_by_text("带回款式",exact=True).click()
            expect(reader.locator('[data-pattern-reference="tag:V5:61"]')).to_contain_text("袋鼠袋")
            receipt = {"sampleMm":[145,180], "needle":["UNVERIFIED","FAIL","PASS"],"legacyTag":"tag:V5:61","browser":browser.version,"saved":True,"reopened":True,"removed":True,
                       "sessionReload":True,"pageErrors":errors,"failedResponses":failures}
            (output/"app.json").write_text(json.dumps(receipt,ensure_ascii=False,indent=2))
            print(receipt)
            assert not errors and not failures
        except Exception:
            print("Browser failures",errors,failures)
            page.screenshot(path=output/"failed.png")
            raise
        finally:
            browser.close()
            server.shutdown()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("dist", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--before",type=Path)
    args=parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    if args.before:
        exercise(args.before,args.output,before=True)
    exercise(args.dist,args.output)
