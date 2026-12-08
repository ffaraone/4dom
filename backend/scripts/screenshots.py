"""Take the user-guide screenshots of the demo data, in one language.

Run by `make screenshots` (scripts/screenshots.sh), which starts a throw-away stack, seeds it
with `seed_demo.py` and runs this file in the Playwright image, once per language:

    SHOTS_LANG=es-ES python3 backend/scripts/screenshots.py

English goes to docs/screenshots/, other languages to docs/screenshots/<primary language>/.
"""

import os
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

BASE = os.environ.get("SHOTS_BASE", "http://localhost:5173")
LANG = os.environ.get("SHOTS_LANG", "en")
ROOT = Path(__file__).resolve().parents[2] / "docs" / "screenshots"
OUT = ROOT if LANG == "en" else ROOT / LANG.split("-")[0]
ADMIN = ("admin@example.com", "admin1234")  # nosec B105: the throw-away stack's admin


def settle(page: Page) -> None:
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(400)  # fonts and the SVG layout


def shot(page: Page, name: str) -> None:
    settle(page)
    page.screenshot(path=OUT / f"{name}.png")
    print("wrote", OUT / f"{name}.png")


def tab(page: Page, index: int) -> None:
    page.locator(".tabs [role=tab]").nth(index).click()  # setup, play, display


def modal(page: Page, name: str, title: str | None = None) -> None:
    """Open the page's main "New …" window (the first button of the page), shoot it, close it."""
    page.locator("main button").first.click()
    dialog = page.get_by_role("dialog")
    dialog.wait_for()
    if title:
        dialog.get_by_role("textbox").first.fill(title)
    shot(page, name)
    page.keyboard.press("Escape")
    dialog.wait_for(state="hidden")


# the Playwright image's default sans-serif is a CJK font with no bold: use Inter, close to the
# system UI fonts the app asks for (installed by the `shots` service, see the compose file)
FONTS_CONF = """<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <alias><family>system-ui</family><prefer><family>Inter</family></prefer></alias>
  <alias><family>ui-sans-serif</family><prefer><family>Inter</family></prefer></alias>
  <alias><family>sans-serif</family><prefer><family>Inter</family></prefer></alias>
</fontconfig>
"""


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    conf = Path.home() / ".config" / "fontconfig" / "fonts.conf"
    conf.parent.mkdir(parents=True, exist_ok=True)
    conf.write_text(FONTS_CONF)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(
            viewport={"width": 1500, "height": 940}, device_scale_factor=2, locale=LANG
        )
        ctx.add_init_script(f"localStorage.setItem('4dom.lang', '{LANG}')")
        page = ctx.new_page()

        page.goto(f"{BASE}/login")
        shot(page, "01-login")
        page.fill("input[autocomplete=username]", ADMIN[0])
        page.fill("input[autocomplete=current-password]", ADMIN[1])
        page.click("form button[type=submit]")
        page.wait_for_selector("table.list")
        shot(page, "02-games-list")
        modal(page, "10-new-game", title="Capítulo 6" if LANG.startswith("es") else "Chapter 6")

        games = sorted(page.request.get(f"{BASE}/api/games").json(), key=lambda g: g["created_at"])
        chapter3, chapter5, draft = (g["id"] for g in games[:3])

        page.goto(f"{BASE}/games/{chapter3}")  # a game with moves opens on the play tab
        shot(page, "03-game-play")
        tab(page, 0)
        shot(page, "04-game-setup-frozen")
        tab(page, 2)
        shot(page, "05-game-display")
        settle(page)
        page.locator("section.board svg").first.screenshot(path=OUT / "09-table-export-like.png")
        print("wrote", OUT / "09-table-export-like.png")

        # paused at move 7: the next player is thinking, with the countdown
        page.goto(f"{BASE}/games/{chapter3}/replay?move=7")
        page.mouse.move(0, 0)  # no hover left on the Display tab
        shot(page, "13-game-replay")

        page.goto(f"{BASE}/games/{chapter5}")
        shot(page, "06-game-finished-paper")

        page.goto(f"{BASE}/games/{draft}")
        settle(page)
        hand = page.locator(".hand-text").first
        hand.fill("6-6 6-5 5-5 4-3 2-1")
        hand.blur()  # the editor reads the text on blur
        page.locator(".seat-card").first.click(position={"x": 5, "y": 5})  # keep Ana selected
        shot(page, "07-game-setup-editor")

        page.goto(f"{BASE}/admin")
        page.wait_for_selector("table.list")
        shot(page, "08-backoffice")
        modal(page, "11-new-user")

        # dark mode: the "System" appearance follows the browser's colour scheme
        page.emulate_media(color_scheme="dark")
        page.goto(f"{BASE}/games/{chapter3}/play")
        shot(page, "12-dark-mode")
        browser.close()

    uid = os.environ.get("HOST_UID")
    if uid:  # the container runs as root
        for p in [OUT, *OUT.glob("*.png")]:
            os.chown(p, int(uid), int(uid))


if __name__ == "__main__":
    main()
