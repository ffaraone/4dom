"""F4 PR 1 check (dev only): the export dialog in the real UI, on the throw-away demo stack."""
import pathlib
from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).parent / "out"
OUT.mkdir(exist_ok=True)
BASE = "http://localhost:5173"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    page = b.new_page(viewport={"width": 1400, "height": 1000})
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.goto(BASE + "/login")
    page.get_by_role("textbox").nth(0).fill("admin@example.com")
    page.locator("input[type=password]").fill("admin1234")
    page.keyboard.press("Enter")
    page.wait_for_url(BASE + "/")
    games = page.request.get(BASE + "/api/games").json()
    game = max(games, key=lambda g: g.get("move_count", len(g.get("moves", []))))
    print("game:", game["title"])
    page.goto(f"{BASE}/games/{game['id']}/replay")
    page.get_by_role("button", name="Export video…").click()
    dialog = page.get_by_role("dialog")
    dialog.wait_for()
    page.wait_for_timeout(2500)  # the first-frame preview
    page.screenshot(path=OUT / "ui-dialog.png")
    dialog.get_by_label("To move").fill("8")
    page.wait_for_timeout(300)
    dialog.get_by_role("button", name="Export", exact=True).click()
    page.wait_for_timeout(1500)
    page.screenshot(path=OUT / "ui-progress.png")
    dialog.get_by_role("button", name="Download").wait_for(timeout=300_000)
    page.wait_for_timeout(500)
    page.screenshot(path=OUT / "ui-done.png")
    with page.expect_download() as dl:
        dialog.get_by_role("button", name="Download").click()
    dl.value.save_as(OUT / dl.value.suggested_filename)
    print("downloaded:", dl.value.suggested_filename)
    b.close()
