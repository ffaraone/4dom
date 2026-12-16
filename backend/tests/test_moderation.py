"""Admins moderate but never edit (specs/access-policy.md): they see every game and video,
delete and unpublish games, unpublish and delete videos, block users but not admins."""

import pytest

from tests.helpers import login
from tests.test_videos import mp4

META = {"kind": "export", "title": "Lesson", "range_from": 0, "range_to": 0, "language": "en"}


async def _video(client, gid: str) -> str:
    r = await client.post(
        f"/api/games/{gid}/videos",
        params=META,
        content=mp4(),
        headers={"content-type": "video/mp4"},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def test_admin_sees_a_private_game_but_cannot_change_it(admin_client, people):
    gid = people["game"]
    await login(admin_client, "admin")
    r = await admin_client.get(f"/api/games/{gid}")
    assert r.status_code == 200
    body = r.json()
    assert body["access"] == "view" and body["can_delete"] is True
    assert body["can_unpublish"] is False  # it is not public
    attempts = [
        admin_client.post(f"/api/games/{gid}/moves", json={"tile": "3-0"}),
        admin_client.patch(f"/api/games/{gid}", json={"title": "Moderated"}),
        admin_client.patch(f"/api/games/{gid}", json={"description": "x"}),
        admin_client.patch(f"/api/games/{gid}", json={"layout": {"show_hands": False}}),
        admin_client.patch(f"/api/games/{gid}", json={"audience": "public"}),
        admin_client.post(f"/api/games/{gid}/moves/reset"),
        admin_client.post(f"/api/games/{gid}/copy"),
        admin_client.post(
            f"/api/games/{gid}/videos",
            params=META,
            content=mp4(),
            headers={"content-type": "video/mp4"},
        ),
    ]
    for attempt in attempts:
        r = await attempt
        assert r.status_code == 403, r.text
        assert r.json()["detail"]["code"] == "games.read_only"
    for r in [
        await admin_client.get(f"/api/games/{gid}/shares"),
        await admin_client.put(
            f"/api/games/{gid}/shares/{people['stranger']}", json={"permission": "view"}
        ),
    ]:
        assert r.status_code == 403, r.text


async def test_admin_unpublishes_and_deletes_a_game(admin_client, people):
    gid = people["game"]
    r = await admin_client.patch(f"/api/games/{gid}", json={"audience": "public"})
    assert r.status_code == 200 and r.json()["can_unpublish"] is True

    await login(admin_client, "admin")
    assert (await admin_client.get(f"/api/games/{gid}")).json()["can_unpublish"] is True
    # unpublishing with another change is still editing
    r = await admin_client.patch(f"/api/games/{gid}", json={"audience": "private", "title": "x"})
    assert r.status_code == 403
    r = await admin_client.patch(f"/api/games/{gid}", json={"audience": "private"})
    assert r.status_code == 200, r.text
    assert r.json()["audience"] == "private" and r.json()["title"] == "Shared hand"

    # an editor can neither unpublish nor delete
    await login(admin_client, "owner")
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "public"})
    await login(admin_client, "editor")
    r = await admin_client.patch(f"/api/games/{gid}", json={"audience": "private"})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "games.owner_only"

    await login(admin_client, "admin")
    assert (await admin_client.delete(f"/api/games/{gid}")).status_code == 204
    await login(admin_client, "owner")
    assert (await admin_client.get(f"/api/games/{gid}")).status_code == 404


@pytest.mark.usefixtures("media")
async def test_admin_unpublishes_and_deletes_videos(admin_client, people):
    gid = people["game"]
    vid = await _video(admin_client, gid)
    other = await _video(admin_client, gid)

    # a private video of a private game: admins see it, read-only
    await login(admin_client, "admin")
    r = await admin_client.get(f"/api/videos/{vid}")
    assert r.status_code == 200
    body = r.json()
    assert body["access"] == "view" and body["can_delete"] is True
    assert body["can_publish"] is False
    assert (await admin_client.get(f"/api/videos/{vid}/file")).status_code == 200
    for r in [
        await admin_client.patch(f"/api/videos/{vid}", json={"title": "x"}),
        await admin_client.patch(f"/api/videos/{vid}", json={"audience": "public"}),
    ]:
        assert r.status_code == 403 and r.json()["detail"]["code"] == "games.read_only"

    await login(admin_client, "owner")
    r = await admin_client.patch(f"/api/videos/{vid}", json={"audience": "public"})
    assert r.status_code == 200 and r.json()["can_unpublish"] is True
    await login(admin_client, "admin")
    r = await admin_client.patch(f"/api/videos/{vid}", json={"audience": "private"})
    assert r.status_code == 200 and r.json()["audience"] == "private"
    assert (await admin_client.delete(f"/api/videos/{other}")).status_code == 204
    await login(admin_client, "owner")
    [left] = (await admin_client.get(f"/api/games/{gid}/videos")).json()["videos"]
    assert left["id"] == vid


async def test_an_admin_cannot_block_another_admin(admin_client, people):
    await login(admin_client, "admin")
    r = await admin_client.post(
        "/api/admin/users",
        json={
            "email": "second@example.com",
            "name": "Second Admin",
            "password": "secret-pass",
            "role": "admin",
        },
    )
    assert r.status_code == 201, r.text
    second = r.json()["id"]
    r = await admin_client.patch(f"/api/admin/users/{second}", json={"is_active": False})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "users.cannot_block_admin"
    # demoted first, they can be blocked
    r = await admin_client.patch(
        f"/api/admin/users/{second}", json={"role": "user", "is_active": False}
    )
    assert r.status_code == 200 and r.json()["is_active"] is False

    # promoted again, they block users like any admin
    r = await admin_client.patch(
        f"/api/admin/users/{second}", json={"role": "admin", "is_active": True}
    )
    assert r.status_code == 200
    await admin_client.post("/api/auth/logout")
    r = await admin_client.post(
        "/api/auth/login", json={"email": "second@example.com", "password": "secret-pass"}
    )
    assert r.status_code == 200
    r = await admin_client.patch(f"/api/admin/users/{people['viewer']}", json={"is_active": False})
    assert r.status_code == 200 and r.json()["is_active"] is False
