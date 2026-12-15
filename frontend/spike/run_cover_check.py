"""Run spike/cover-check.html (F4.15–F4.16) in Chrome: stills of each cover and one export."""

import base64
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).parent / "out" / "cover-check"
OUT.mkdir(parents=True, exist_ok=True)
lang = sys.argv[1] if len(sys.argv) > 1 else "en"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    page = b.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.on("pageerror", lambda e: print("pageerror:", e))
    page.goto("http://localhost:5173/spike/cover-check.html")
    page.wait_for_function("window.__run !== undefined", timeout=120_000)
    page.evaluate(f"() => {{ window.__run('{lang}'); return 0 }}")
    page.wait_for_function("window.__out.done === true", timeout=600_000, polling=1000)
    print(json.dumps(page.evaluate("window.__out"), indent=2))
    for name, data in page.evaluate("window.__files()").items():
        (OUT / name).write_bytes(base64.b64decode(data))
    b.close()
