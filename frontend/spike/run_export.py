"""Run spike/export.html in Chrome and save the MP4s (F4 PR 1 check, dev only)."""
import base64, json, pathlib, sys
from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).parent / "out"
OUT.mkdir(exist_ok=True)
lang = sys.argv[1] if len(sys.argv) > 1 else "en"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    page = b.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.goto("http://localhost:5173/spike/export.html")
    page.wait_for_function("window.__run !== undefined", timeout=60_000)
    page.evaluate(f"() => {{ window.__run('{lang}'); return 0 }}")
    page.wait_for_function("window.__out.done === true", timeout=600_000, polling=1000)
    print(json.dumps(page.evaluate("window.__out"), indent=2))
    for name, data in page.evaluate("window.__files()").items():
        (OUT / name).write_bytes(base64.b64decode(data))
    b.close()
