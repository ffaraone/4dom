"""A blocked user's content is not available (specs/access-policy.md): the games they own and
those games' videos are hidden from everyone but admins; games they only edit stay."""

import pytest

from tests.helpers import deal, login, publish_video
from tests.test_publishing import save_video

pytestmark = pytest.mark.usefixtures("media")


async def _block(client, user_id: str, blocked: bool = True) -> None:
    await login(client, "admin")
    r = await client.patch(f"/api/admin/users/{user_id}", json={"is_active": not blocked})
    assert r.status_code == 200, r.text


async def test_a_blocked_owners_games_and_videos_are_hidden(admin_client, people):
    gid = people["game"]
    vid = await save_video(admin_client, gid, "Lesson")
    await publish_video(admin_client, vid)
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "public"})
    await login(admin_client, "viewer")
    assert (await admin_client.put(f"/api/games/{gid}/rating", json={"stars": 4})).is_success
    # the editor's own rating includes the game's while it is available
    await login(admin_client, "stranger")
    profile = (await admin_client.get(f"/api/users/{people['editor']}")).json()
    assert profile["rating"]["count"] == 1 and profile["published_games"] == 1

    await _block(admin_client, people["owner"])
    # an admin still sees everything, read-only
    assert (await admin_client.get(f"/api/games/{gid}")).json()["access"] == "view"
    assert (await admin_client.get(f"/api/videos/{vid}/file")).status_code == 200
    assert len((await admin_client.get("/api/games", params={"scope": "all"})).json()) == 1

    for who in ("editor", "viewer", "stranger"):
        await login(admin_client, who)
        for url in (
            f"/api/games/{gid}",
            f"/api/games/{gid}/videos",
            f"/api/videos/{vid}",
            f"/api/videos/{vid}/file",
        ):
            assert (await admin_client.get(url)).status_code == 404, (who, url)
        r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": "3-0"})
        assert r.status_code == 404
        assert (await admin_client.get("/api/explore/games")).json() == []
        assert (await admin_client.get("/api/explore/videos")).json() == []
        assert (await admin_client.get("/api/games", params={"scope": "shared"})).json() == []
    # their ratings stop counting for the editor too
    profile = (await admin_client.get(f"/api/users/{people['editor']}")).json()
    assert profile["rating"]["count"] == 0
    assert (profile["published_games"], profile["published_videos"]) == (0, 0)

    # unblocked: everything is back as it was
    await _block(admin_client, people["owner"], blocked=False)
    await login(admin_client, "stranger")
    assert (await admin_client.get(f"/api/games/{gid}")).status_code == 200
    assert [v["id"] for v in (await admin_client.get("/api/explore/videos")).json()] == [vid]
    profile = (await admin_client.get(f"/api/users/{people['editor']}")).json()
    assert profile["rating"]["count"] == 1


async def test_games_a_blocked_user_only_edits_stay(admin_client, people):
    gid = people["game"]
    await login(admin_client, "editor")
    vid = await save_video(admin_client, gid, "By the editor")
    await login(admin_client, "owner")
    await publish_video(admin_client, vid)
    # a game of their own, shared with the owner
    await login(admin_client, "editor")
    r = await admin_client.post("/api/games", json={"title": "Editor's own", "hands": deal()})
    theirs = r.json()["id"]
    r = await admin_client.put(
        f"/api/games/{theirs}/shares/{people['owner']}", json={"permission": "view"}
    )
    assert r.status_code == 200

    await _block(admin_client, people["editor"])
    await login(admin_client, "owner")
    assert (await admin_client.get(f"/api/games/{gid}")).status_code == 200
    # the video they saved belongs to the owner's game: it stays
    assert (await admin_client.get(f"/api/videos/{vid}/file")).status_code == 200
    assert (await admin_client.get(f"/api/games/{theirs}")).status_code == 404
    shared = (await admin_client.get("/api/games", params={"scope": "shared"})).json()
    assert shared == []
