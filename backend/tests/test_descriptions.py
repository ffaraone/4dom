"""Game descriptions in Markdown (F8.23, F8.24)."""

from app.core.markdown import excerpt, plain_text
from tests.helpers import deal, login

DESCRIPTION = """# The opening double

Why **South** opens with the *double six*:

- it is the heaviest tile
- see [the rules](https://example.com/rules)

![a picture](https://example.com/x.png) <script>alert(1)</script>
"""


def test_plain_text():
    text = plain_text(DESCRIPTION)
    assert text == (
        "The opening double Why South opens with the double six: it is the heaviest tile "
        "see the rules a picture alert(1)"
    )
    assert plain_text("| a | b |\n|---|:-:|\n| 1 | 2 |") == "a b 1 2"
    assert plain_text("> quoted `code` and ~~gone~~ snake_case_name") == (
        "quoted code and gone snake_case_name"
    )
    assert excerpt(None) is None and excerpt("  ") is None and excerpt("<br>") is None
    assert excerpt("word " * 50, 20) == "word word word word…"
    assert excerpt("x" * 30, 10) == "x" * 10 + "…"


async def test_description_by_owner_and_editor(admin_client, people):
    gid = people["game"]
    r = await admin_client.post(
        "/api/games", json={"title": "With notes", "hands": deal(), "description": "  Hi  "}
    )
    assert r.json()["description"] == "Hi"

    r = await admin_client.patch(f"/api/games/{gid}", json={"description": DESCRIPTION})
    assert r.status_code == 200, r.text
    assert r.json()["description"] == DESCRIPTION.strip()
    # a move does not lock it
    assert (await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [3, 0]})).is_success

    await login(admin_client, "editor")
    r = await admin_client.patch(f"/api/games/{gid}", json={"description": "**Edited**"})
    assert r.status_code == 200 and r.json()["description"] == "**Edited**"
    # and renames it too
    r = await admin_client.patch(f"/api/games/{gid}", json={"title": "Renamed"})
    assert r.status_code == 200 and r.json()["title"] == "Renamed"

    await login(admin_client, "viewer")
    assert (await admin_client.get(f"/api/games/{gid}")).json()["description"] == "**Edited**"
    r = await admin_client.patch(f"/api/games/{gid}", json={"description": "no"})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "games.read_only"

    await login(admin_client, "owner")
    r = await admin_client.patch(f"/api/games/{gid}", json={"description": "x" * 10_001})
    assert r.status_code == 422
    r = await admin_client.patch(f"/api/games/{gid}", json={"description": "   "})
    assert r.json()["description"] is None
    r = await admin_client.patch(f"/api/games/{gid}", json={"description": "Back"})
    r = await admin_client.patch(f"/api/games/{gid}", json={"description": None})
    assert r.json()["description"] is None


async def test_excerpt_in_lists_and_copies(admin_client, people):
    gid = people["game"]
    await admin_client.patch(
        f"/api/games/{gid}", json={"description": DESCRIPTION, "audience": "public"}
    )
    [mine] = [g for g in (await admin_client.get("/api/games")).json() if g["id"] == gid]
    assert mine["excerpt"].startswith("The opening double Why South opens")
    assert "description" not in mine

    await login(admin_client, "stranger")
    [public] = (await admin_client.get("/api/explore/games")).json()
    assert public["excerpt"] == mine["excerpt"]
    await login(admin_client, "editor")
    r = await admin_client.post(f"/api/games/{gid}/copy")
    assert r.status_code == 201 and r.json()["description"] == DESCRIPTION.strip()
