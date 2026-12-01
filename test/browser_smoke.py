"""Run from the repository root with Playwright for Python and Chrome installed."""
import functools
import http.server
import os
import pathlib
import shutil
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]


class StaticFiles(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(browser, base_url, size, mobile):
    context = browser.new_context(viewport=size, has_touch=mobile, is_mobile=mobile)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base_url)
    page.get_by_role("button", name="ゲーム開始").click()
    page.locator("#hint").wait_for()
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    if mobile:
        page.locator("#fire").tap()
    else:
        page.keyboard.press("ArrowLeft")
        page.keyboard.press("Space")
    page.locator("#hint").wait_for(state="hidden")
    page.locator("#pause").click()
    page.get_by_role("heading", name="一時停止").wait_for()
    page.locator("#card").get_by_role("button", name="再開").click()
    page.locator("#settings").click()
    page.locator("#options").wait_for()
    page.locator("#detail").select_option("low")
    page.get_by_role("button", name="閉じる", exact=True).click()
    page.get_by_role("heading", name="一時停止").wait_for()
    page.reload()
    page.get_by_role("button", name="ゲーム開始").wait_for()
    page.locator("#settings").click()
    assert page.locator("#detail").input_value() == "low"
    assert not errors, errors
    context.close()


if __name__ == "__main__":
    handler = functools.partial(StaticFiles, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as httpd:
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{httpd.server_port}/"
        with sync_playwright() as api:
            exe = os.environ.get("CHROME_BIN") or shutil.which("google-chrome") or shutil.which("chromium")
            browser = api.chromium.launch(executable_path=exe, args=["--no-sandbox"])
            for width, height, mobile in [(1366, 768, False), (390, 844, True)]:
                check(browser, url, {"width": width, "height": height}, mobile)
                print(f"{width}x{height} Chrome controls passed")
            browser.close()
        httpd.shutdown()
