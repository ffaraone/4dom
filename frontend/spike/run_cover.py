"""Run spike/cover.html (F4.18 cover rewrite) in Chrome and Firefox, save results and MP4s.

Dev only. In the Playwright image, sharing the frontend container's network:

    docker run --rm --network container:4dom-frontend-1 -v "$PWD":/app -w /app \
      mcr.microsoft.com/playwright/python:v1.49.0-noble bash -c \
      "pip install -q playwright==1.49.0 && playwright install chrome >/dev/null \
       && python3 frontend/spike/run_cover.py"
"""

import base64
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).parent / "out" / "cover"
OUT.mkdir(parents=True, exist_ok=True)
browsers = sys.argv[1:] or ["chrome", "firefox"]

RESULTS = OUT / "results.json"
with sync_playwright() as p:
    results = json.loads(RESULTS.read_text()) if RESULTS.exists() else {}
    for name in browsers:
        if name == "chrome":
            b = p.chromium.launch(channel="chrome")
        else:
            b = p.firefox.launch()
        page = b.new_page()
        page.on("console", lambda m: m.type == "error" and print(f"[{name}] console:", m.text))
        page.on("pageerror", lambda e: print(f"[{name}] pageerror:", e))
        page.goto("http://localhost:5173/spike/cover.html")
        page.wait_for_function("window.__run !== undefined", timeout=120_000)
        page.evaluate(f"() => {{ window.__run('{name}'); return 0 }}")
        page.wait_for_function("window.__out.done === true", timeout=900_000, polling=1000)
        results[name] = page.evaluate("window.__out")
        for fname, data in page.evaluate("window.__files()").items():
            (OUT / fname).write_bytes(base64.b64decode(data))
        b.close()
    RESULTS.write_text(json.dumps(results, indent=2))
    print(json.dumps(results, indent=2))
