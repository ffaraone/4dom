"""Sharing a game (F8.1–F8.6) and the access policy behind it (F8.19, F8.20)."""

import pytest

from tests.test_api import deal
from tests.test_videos import media, mp4  # noqa: F401 - media is a fixture

PEOPLE = {
    "owner": ("owner@example.com", "Olga Owner"),
    "editor": ("editor@example.com", "Edu Editor"),
    "viewer": ("viewer@example.com", "José Viewer"),
    "stranger": ("stranger@example.com", "Sam Stranger"),
}
PASSWORD = "secret-pass"


async def login(client, who: str) -> None:
    await client.post("/api/auth/logout")
    email = "admin@example.com" if who == "admin" else PEOPLE[who][0]
    password = "admin1234" if who == "admin" else PASSWORD
    r = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text


@pytest.fixture
async def people(admin_client) -> dict[str, str]:
    """Four users (id by role) and a game of ``owner`` shared with ``editor`` and ``viewer``;
    the client is logged in as ``owner``. The game id is under ``"game"``."""
    ids = {}
    for who, (email, name) in PEOPLE.items():
        r = await admin_client.post(
            "/api/admin/users", json={"email": email, "name": name, "password": PASSWORD}
        )
        assert r.status_code == 201, r.text
        ids[who] = r.json()["id"]
    await login(admin_client, "owner")
    r = await admin_client.post("/api/games", json={"title": "Shared hand", "hands": deal()})
    assert r.status_code == 201, r.text
    ids["game"] = r.json()["id"]
    for who, permission in (("editor", "edit"), ("viewer", "view")):
        r = await admin_client.put(
            f"/api/games/{ids['game']}/shares/{ids[who]}", json={"permission": permission}
        )
        assert r.status_code == 200, r.text
        assert r.json()["permission"] == permission
    return ids


async def test_access_levels(admin_client, people):
    gid = people["game"]
    expected = {"owner": "owner", "editor": "edit", "viewer": "view", "admin": "owner"}
    for who, access in expected.items():
        await login(admin_client, who)
        r = await admin_client.get(f"/api/games/{gid}")
        assert r.status_code == 200, (who, r.text)
        body = r.json()
        assert body["access"] == access
        assert body["owner"] == {"id": people["owner"], "name": "Olga Owner", "username": None}
    await login(admin_client, "stranger")
    r = await admin_client.get(f"/api/games/{gid}")
    assert r.status_code == 404
    assert r.json()["detail"]["code"] == "games.not_found"


async def test_viewer_cannot_change_anything(admin_client, people):
    gid = people["game"]
    await login(admin_client, "viewer")
    attempts = [
        admin_client.post(f"/api/games/{gid}/moves", json={"tile": "3-0"}),
        admin_client.patch(f"/api/games/{gid}", json={"layout": {"show_hands": False}}),
        admin_client.post(f"/api/games/{gid}/moves/reset"),
        admin_client.post(
            f"/api/games/{gid}/videos",
            params={
                "kind": "export",
                "title": "x",
                "range_from": 0,
                "range_to": 0,
                "language": "en",
            },
            content=mp4(),
            headers={"content-type": "video/mp4"},
        ),
    ]
    for attempt in attempts:
        r = await attempt
        assert r.status_code == 403, r.text
        assert r.json()["detail"]["code"] == "games.read_only"
    # watching is fine
    assert (await admin_client.get(f"/api/games/{gid}/videos")).status_code == 200


async def test_editor_plays_but_cannot_delete_share_or_rename(admin_client, people):
    gid = people["game"]
    await login(admin_client, "editor")
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": "3-0"})
    assert r.status_code == 200, r.text
    r = await admin_client.patch(
        f"/api/games/{gid}", json={"title": "Shared hand", "players": ["A", "B", "C", "D"]}
    )
    assert r.status_code == 200, r.text  # an unchanged title is not a rename
    for r in [
        await admin_client.patch(f"/api/games/{gid}", json={"title": "Mine now"}),
        await admin_client.delete(f"/api/games/{gid}"),
        await admin_client.get(f"/api/games/{gid}/shares"),
        await admin_client.put(
            f"/api/games/{gid}/shares/{people['stranger']}", json={"permission": "view"}
        ),
    ]:
        assert r.status_code == 403, r.text
        assert r.json()["detail"]["code"] == "games.owner_only"


async def test_lists_mine_and_shared(admin_client, people):
    gid = people["game"]
    r = await admin_client.get("/api/games")
    [mine] = r.json()
    assert mine["id"] == gid and mine["access"] == "owner" and mine["shared_count"] == 2

    await login(admin_client, "viewer")
    assert (await admin_client.get("/api/games")).json() == []
    [shared] = (await admin_client.get("/api/games", params={"scope": "shared"})).json()
    assert shared["id"] == gid and shared["access"] == "view"
    assert shared["owner"]["name"] == "Olga Owner"
    assert shared["shared_count"] == 0  # only the owner sees who else has it
    r = await admin_client.get("/api/games", params={"scope": "all"})
    assert r.status_code == 403

    await login(admin_client, "admin")
    assert (await admin_client.get("/api/games")).json() == []
    [every] = (await admin_client.get("/api/games", params={"scope": "all"})).json()
    assert every["id"] == gid and every["access"] == "owner"


async def test_manage_shares(admin_client, people):
    gid = people["game"]
    r = await admin_client.get(f"/api/games/{gid}/shares")
    assert [(s["user"]["name"], s["permission"]) for s in r.json()] == [
        ("Edu Editor", "edit"),
        ("José Viewer", "view"),
    ]
    assert "email" not in r.json()[0]["user"]

    # promote the viewer, then take the share away
    r = await admin_client.put(
        f"/api/games/{gid}/shares/{people['viewer']}", json={"permission": "edit"}
    )
    assert r.status_code == 200 and r.json()["permission"] == "edit"
    assert len((await admin_client.get(f"/api/games/{gid}/shares")).json()) == 2
    r = await admin_client.delete(f"/api/games/{gid}/shares/{people['viewer']}")
    assert r.status_code == 204
    r = await admin_client.delete(f"/api/games/{gid}/shares/{people['viewer']}")
    assert r.status_code == 404 and r.json()["detail"]["code"] == "shares.not_found"

    # not with the owner, an inactive account or nobody
    r = await admin_client.put(
        f"/api/games/{gid}/shares/{people['owner']}", json={"permission": "view"}
    )
    assert r.status_code == 422 and r.json()["detail"]["code"] == "shares.invalid_user"
    r = await admin_client.put(
        f"/api/games/{gid}/shares/{people['game']}", json={"permission": "view"}
    )
    assert r.status_code == 404 and r.json()["detail"]["code"] == "users.not_found"
    await login(admin_client, "admin")
    await admin_client.patch(f"/api/admin/users/{people['stranger']}", json={"is_active": False})
    r = await admin_client.put(
        f"/api/games/{gid}/shares/{people['stranger']}", json={"permission": "view"}
    )
    assert r.status_code == 422 and r.json()["detail"]["code"] == "shares.invalid_user"


async def test_leave_a_shared_game(admin_client, people):
    gid = people["game"]
    await login(admin_client, "viewer")
    # a viewer cannot remove someone else's share
    r = await admin_client.delete(f"/api/games/{gid}/shares/{people['editor']}")
    assert r.status_code == 403
    r = await admin_client.delete(f"/api/games/{gid}/shares/{people['viewer']}")
    assert r.status_code == 204
    assert (await admin_client.get(f"/api/games/{gid}")).status_code == 404


async def test_stale_moves_are_refused(admin_client, people):
    gid = people["game"]
    r = await admin_client.post(
        f"/api/games/{gid}/moves", json={"tile": "3-0", "expected_moves": 0}
    )
    assert r.status_code == 200, r.text
    # the editor still sees an empty game
    await login(admin_client, "editor")
    r = await admin_client.post(
        f"/api/games/{gid}/moves", json={"tile": "3-0", "expected_moves": 0}
    )
    assert r.status_code == 409
    assert r.json()["detail"]["code"] == "games.stale"
    assert r.json()["detail"]["params"] == {"moves": 1}
    for r in [
        await admin_client.delete(f"/api/games/{gid}/moves/last", params={"expected_moves": 0}),
        await admin_client.post(f"/api/games/{gid}/moves/reset", params={"expected_moves": 2}),
    ]:
        assert r.status_code == 409 and r.json()["detail"]["code"] == "games.stale"
    r = await admin_client.delete(f"/api/games/{gid}/moves/last", params={"expected_moves": 1})
    assert r.status_code == 200 and r.json()["moves"] == []


@pytest.mark.usefixtures("media")
async def test_videos_follow_the_game(admin_client, people):
    gid = people["game"]
    meta = {"kind": "export", "title": "Lesson", "range_from": 0, "range_to": 0, "language": "en"}

    async def save() -> str:
        r = await admin_client.post(
            f"/api/games/{gid}/videos",
            params=meta,
            content=mp4(),
            headers={"content-type": "video/mp4"},
        )
        assert r.status_code == 201, r.text
        return r.json()["id"]

    by_owner = await save()
    await login(admin_client, "editor")
    by_editor = await save()
    accesses = {
        v["id"]: v["access"]
        for v in (await admin_client.get(f"/api/games/{gid}/videos")).json()["videos"]
    }
    assert accesses == {by_owner: "view", by_editor: "owner"}
    r = await admin_client.delete(f"/api/videos/{by_owner}")
    assert r.status_code == 403 and r.json()["detail"]["code"] == "videos.owner_only"

    await login(admin_client, "viewer")
    assert (await admin_client.get(f"/api/videos/{by_editor}/file")).status_code == 200
    r = await admin_client.patch(f"/api/videos/{by_editor}", json={"title": "x"})
    assert r.status_code == 403

    await login(admin_client, "stranger")
    assert (await admin_client.get(f"/api/videos/{by_editor}/file")).status_code == 404

    # the game's owner can delete the video the editor saved on their game
    await login(admin_client, "owner")
    assert (await admin_client.delete(f"/api/videos/{by_editor}")).status_code == 204


async def test_deleting_a_user_or_game_removes_shares(admin_client, people):
    gid = people["game"]
    await login(admin_client, "admin")
    assert (await admin_client.delete(f"/api/admin/users/{people['viewer']}")).status_code == 204
    await login(admin_client, "owner")
    shares = (await admin_client.get(f"/api/games/{gid}/shares")).json()
    assert [s["user"]["name"] for s in shares] == ["Edu Editor"]
    assert (await admin_client.delete(f"/api/games/{gid}")).status_code == 204
    await login(admin_client, "editor")
    assert (await admin_client.get("/api/games", params={"scope": "shared"})).json() == []


async def test_user_directory(admin_client, people):
    await login(admin_client, "stranger")
    r = await admin_client.get("/api/users")
    assert r.status_code == 200
    names = [u["name"] for u in r.json()]
    assert names == sorted(names) and "Olga Owner" in names
    assert set(r.json()[0]) == {"id", "name", "username"}

    # accents and case do not matter; every word must match
    r = await admin_client.get("/api/users", params={"q": "JOSE"})
    assert [u["name"] for u in r.json()] == ["José Viewer"]
    r = await admin_client.get("/api/users", params={"q": "edu edit"})
    assert [u["name"] for u in r.json()] == ["Edu Editor"]
    r = await admin_client.get("/api/users", params={"q": "%"})
    assert r.json() == []
    r = await admin_client.get("/api/users", params={"limit": 2, "offset": 1})
    assert [u["name"] for u in r.json()] == names[1:3]

    # usernames are searched too, and inactive accounts are left out
    await login(admin_client, "admin")
    await admin_client.patch(f"/api/admin/users/{people['editor']}", json={"username": "domino.ed"})
    await admin_client.patch(f"/api/admin/users/{people['viewer']}", json={"is_active": False})
    r = await admin_client.get("/api/users", params={"q": "domino.ed"})
    assert [u["username"] for u in r.json()] == ["domino.ed"]
    assert "José Viewer" not in [u["name"] for u in (await admin_client.get("/api/users")).json()]
