"""Capicúa Picks: admins pick public games and videos; Explore lists the best rated picks."""

from tests.helpers import deal, login, publish_video
from tests.test_videos import upload


async def publish(client, gid: str) -> None:
    r = await client.patch(f"/api/games/{gid}", json={"audience": "public"})
    assert r.status_code == 200, r.text


async def new_public_game(client, title: str) -> str:
    r = await client.post("/api/games", json={"title": title, "hands": deal()})
    assert r.status_code == 201, r.text
    await publish(client, r.json()["id"])
    return r.json()["id"]


async def test_admin_picks_a_public_game(people, admin_client):
    client, gid = admin_client, people["game"]
    await publish(client, gid)
    game = (await client.get(f"/api/games/{gid}")).json()
    assert game["pick"] is False and game["can_pick"] is False  # the owner is no admin

    # only admins pick, and take picks back
    for method in ("put", "delete"):
        r = await getattr(client, method)(f"/api/games/{gid}/pick")
        assert r.status_code == 403 and r.json()["detail"]["code"] == "auth.admin_only"

    await login(client, "admin")
    assert (await client.get(f"/api/games/{gid}")).json()["can_pick"] is True
    r = await client.put(f"/api/games/{gid}/pick")
    assert r.status_code == 200, r.text
    picked = r.json()
    assert picked["pick"] is True and picked["picked_at"] is not None
    assert picked["can_pick"] is False and picked["can_unpick"] is True
    # again: nothing changes
    r = await client.put(f"/api/games/{gid}/pick")
    assert r.json()["picked_at"] == picked["picked_at"]

    # everyone sees the seal, on the game and in lists
    for who in ("owner", "stranger"):
        await login(client, who)
        game = (await client.get(f"/api/games/{gid}")).json()
        assert game["pick"] is True and game["can_unpick"] is False
        [listed] = (await client.get("/api/explore/games")).json()
        assert listed["pick"] is True
    # the owner is told, once
    await login(client, "owner")
    notes = (await client.get("/api/notifications")).json()["items"]
    assert [(n["kind"], n["data"]) for n in notes] == [
        ("game_picked", {"game_id": gid, "title": "Shared hand"})
    ]

    await login(client, "admin")
    r = await client.delete(f"/api/games/{gid}/pick")
    assert r.status_code == 200, r.text
    assert r.json()["pick"] is False and r.json()["picked_at"] is None
    assert r.json()["can_pick"] is True


async def test_only_public_content_their_own_too(people, admin_client):
    client, gid = admin_client, people["game"]
    await login(client, "admin")
    r = await client.put(f"/api/games/{gid}/pick")  # private
    assert r.status_code == 409 and r.json()["detail"]["code"] == "picks.not_public"
    own = await new_public_game(client, "The admin's hand")
    assert (await client.get(f"/api/games/{own}")).json()["can_pick"] is True
    r = await client.put(f"/api/games/{own}/pick")
    assert r.status_code == 200, r.text
    assert r.json()["pick"] is True
    # nobody to tell: the admin picked their own game
    assert (await client.get("/api/notifications")).json()["items"] == []


async def test_unpublishing_hides_the_seal(people, admin_client):
    client, gid = admin_client, people["game"]
    await publish(client, gid)
    await login(client, "admin")
    assert (await client.put(f"/api/games/{gid}/pick")).status_code == 200
    await login(client, "owner")
    r = await client.patch(f"/api/games/{gid}", json={"audience": "private"})
    game = r.json()
    assert game["pick"] is False and game["picked_at"] is None
    # admins still see it, and may take it back
    await login(client, "admin")
    game = (await client.get(f"/api/games/{gid}")).json()
    assert game["pick"] is False and game["picked_at"] is not None and game["can_unpick"]
    # published again: the seal is back
    await login(client, "owner")
    await publish(client, gid)
    assert (await client.get(f"/api/games/{gid}")).json()["pick"] is True


async def test_explore_lists_the_best_rated_picks(people, admin_client):
    client = admin_client
    gids = {t: await new_public_game(client, t) for t in ("Good", "Better", "Not picked")}
    for who, stars in (("viewer", {"Good": 3, "Better": 5, "Not picked": 5}),):
        await login(client, who)
        for title, n in stars.items():
            r = await client.put(f"/api/games/{gids[title]}/rating", json={"stars": n})
            assert r.status_code == 200, r.text
    await login(client, "admin")
    for title in ("Good", "Better"):
        assert (await client.put(f"/api/games/{gids[title]}/pick")).status_code == 200

    r = await client.get("/api/explore/games", params={"picked": True, "sort": "rating"})
    assert [g["title"] for g in r.json()] == ["Better", "Good"]
    assert all(g["pick"] for g in r.json())
    r = await client.get("/api/explore/games", params={"picked": True, "limit": 1})
    assert len(r.json()) == 1
    # without the filter, every public game, picks marked
    listed = {g["title"]: g["pick"] for g in (await client.get("/api/explore/games")).json()}
    assert listed == {"Good": True, "Better": True, "Not picked": False}


async def test_videos(people, admin_client, media):
    client, gid = admin_client, people["game"]
    video = (await upload(client, gid)).json()
    await login(client, "admin")
    r = await client.put(f"/api/videos/{video['id']}/pick")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "picks.not_public"
    await login(client, "owner")
    await publish_video(client, video["id"], back="admin")
    r = await client.put(f"/api/videos/{video['id']}/pick")
    assert r.status_code == 200, r.text
    assert r.json()["pick"] is True and r.json()["can_unpick"] is True

    await login(client, "stranger")
    [listed] = (await client.get("/api/explore/videos", params={"picked": True})).json()
    assert listed["id"] == video["id"] and listed["pick"] is True
    assert (await client.put(f"/api/videos/{video['id']}/pick")).status_code == 403

    await login(client, "owner")
    notes = (await client.get("/api/notifications")).json()["items"]
    assert notes[0]["kind"] == "video_picked" and notes[0]["video_id"] == video["id"]

    # a changed video goes back to review: no longer public, so no seal
    r = await client.put(
        f"/api/videos/{video['id']}/poster", content=_jpeg(), headers={"content-type": "image/jpeg"}
    )
    assert r.json()["pick"] is False
    await login(client, "admin")
    r = await client.delete(f"/api/videos/{video['id']}/pick")
    assert r.status_code == 200 and r.json()["picked_at"] is None


def _jpeg() -> bytes:
    from tests.test_archives import jpeg

    return jpeg()
