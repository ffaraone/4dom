"""F4 PR 0 spike runner (throw-away): run spike/video.html headless in each Playwright browser.

Runs in the Playwright image sharing the frontend's network (see the docker command in the
spike notes). Writes spike/out/<browser>.json and the MP4 files it produced.
"""

import base64
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

LIVE_SECONDS = int(__import__("os").environ.get("LIVE_SECONDS", "8"))
URL = "http://localhost:5173/spike/video.html"
OUT = pathlib.Path(__file__).parent / "out"
OUT.mkdir(exist_ok=True)

FAKE_MEDIA = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
FIREFOX_PREFS = {
    "media.navigator.streams.fake": True,
    "media.navigator.permission.disabled": True,
}


def run(name, launch, live=True):
    print(f"== {name}", flush=True)
    browser = launch()
    try:
        ctx = browser.new_context()
        page = ctx.new_page()
        page.on("console", lambda m: m.type == "error" and print(f"  console: {m.text}"))
        page.goto(URL)
        page.wait_for_function("window.__run !== undefined", timeout=60_000)
        page.evaluate(f"window.__liveSeconds = {LIVE_SECONDS}")
        page.evaluate(f"() => {{ window.__run({'true' if live else 'false'}); return 0 }}")
        res = {}
        for _ in range(600):
            res = page.evaluate("window.__spike")
            if res.get("done"):
                break
            page.wait_for_timeout(500)
        files = page.evaluate("window.__files()")
        for fname, b64 in files.items():
            (OUT / f"{name}-{fname}").write_bytes(base64.b64decode(b64))
        res["files"] = sorted(files)
    except Exception as e:  # noqa: BLE001
        res = {"error": repr(e), "last": locals().get("res")}
    finally:
        browser.close()
    (OUT / f"{name}.json").write_text(json.dumps(res, indent=2))
    print(json.dumps(res, indent=2)[:4000], flush=True)


with sync_playwright() as p:
    which = sys.argv[1:] or ["chromium-shell", "chromium", "firefox", "webkit"]
    if "chromium-shell" in which:
        run("chromium-shell", lambda: p.chromium.launch(args=FAKE_MEDIA))
    if "chrome" in which:
        run("chrome", lambda: p.chromium.launch(channel="chrome", args=FAKE_MEDIA))
    if "chromium" in which:
        run("chromium", lambda: p.chromium.launch(channel="chromium", args=FAKE_MEDIA))
    if "firefox" in which:
        run("firefox", lambda: p.firefox.launch(firefox_user_prefs=FIREFOX_PREFS))
    if "webkit" in which:
        run("webkit", lambda: p.webkit.launch(), live=False)
