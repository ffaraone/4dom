"""Publishing games and videos (F8.7–F8.11, F8.17, F8.18) and Explore."""

from io import BytesIO

import pytest
from PIL import Image

from tests.helpers import login, publish_video
from tests.test_videos import files, mp4

META = {"kind": "commentary", "range_from": 0, "range_to": 0, "language": "en"}


async def save_video(client, gid: str, title: str) -> str:
    r = await client.post(
        f"/api/games/{gid}/videos",
        params={**META, "title": title},
        content=mp4(),
        headers={"content-type": "video/mp4"},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def publish(client, what: str, item_id: str, public: bool = True):
    """Publish (a video: the owner asks, an admin accepts, then the owner is back) or
    unpublish."""
    if what == "videos" and public:
        return await publish_video(client, item_id)
    audience = "public" if public else "private"
    return await client.patch(f"/api/{what}/{item_id}", json={"audience": audience})


def jpeg(size=(1920, 1080)) -> bytes:
    out = BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "CameraMaker"
    Image.new("RGB", size, (10, 120, 40)).save(out, "JPEG", exif=exif.tobytes())
    return out.getvalue()


async def test_public_game_is_read_only_for_everyone(admin_client, people):
    gid = people["game"]
    await login(admin_client, "stranger")
    assert (await admin_client.get(f"/api/games/{gid}")).status_code == 404

    await login(admin_client, "owner")
    r = await publish(admin_client, "games", gid)
    assert r.status_code == 200, r.text
    published_at = r.json()["published_at"]
    assert r.json()["audience"] == "public" and published_at

    await login(admin_client, "stranger")
    r = await admin_client.get(f"/api/games/{gid}")
    assert r.status_code == 200 and r.json()["access"] == "view"
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": "3-0"})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "games.read_only"
    # not in their own lists: on Explore
    assert (await admin_client.get("/api/games", params={"scope": "shared"})).json() == []
    [card] = (await admin_client.get("/api/explore/games")).json()
    assert card["id"] == gid and card["status"] == "playing" and card["access"] == "view"
    assert card["owner"]["name"] == "Olga Owner"

    # publishing never takes an edit share away
    await login(admin_client, "editor")
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": "3-0"})
    assert r.status_code == 200, r.text
    # nor gives the editor the right to publish
    r = await publish(admin_client, "games", gid, public=False)
    assert r.status_code == 403 and r.json()["detail"]["code"] == "games.owner_only"

    # unpublished, and published again: the first date stays
    await login(admin_client, "owner")
    assert (await publish(admin_client, "games", gid, public=False)).json()["audience"] == "private"
    await login(admin_client, "stranger")
    assert (await admin_client.get(f"/api/games/{gid}")).status_code == 404
    assert (await admin_client.get("/api/explore/games")).json() == []
    await login(admin_client, "owner")
    assert (await publish(admin_client, "games", gid)).json()["published_at"] == published_at


@pytest.mark.usefixtures("media")
async def test_public_video_of_a_private_game(admin_client, people):
    gid = people["game"]
    vid = await save_video(admin_client, gid, "Lección uno")
    other = await save_video(admin_client, gid, "Private one")
    r = await publish(admin_client, "videos", vid)
    assert r.status_code == 200 and r.json()["audience"] == "public"

    await login(admin_client, "stranger")
    r = await admin_client.get(f"/api/videos/{vid}")
    assert r.status_code == 200
    body = r.json()
    assert body["access"] == "view" and body["game"] is None and not body["can_publish"]
    assert body["owner"]["name"] == "Olga Owner"
    assert (await admin_client.get(f"/api/videos/{vid}/file")).status_code == 200
    assert (await admin_client.get(f"/api/videos/{other}/file")).status_code == 404
    assert (await admin_client.get(f"/api/games/{gid}")).status_code == 404
    assert (await admin_client.get(f"/api/games/{gid}/videos")).status_code == 404
    [card] = (await admin_client.get("/api/explore/videos", params={"q": "leccion"})).json()
    assert card["id"] == vid
    assert (await admin_client.get("/api/explore/videos", params={"q": "zzz"})).json() == []

    # the viewer of the shared game sees the game in the video
    await login(admin_client, "viewer")
    r = await admin_client.get(f"/api/videos/{vid}")
    assert r.json()["game"] == {"id": gid, "title": "Shared hand"}

    # unpublished: the file goes away at once
    await login(admin_client, "owner")
    assert (await publish(admin_client, "videos", vid, public=False)).status_code == 200
    await login(admin_client, "stranger")
    assert (await admin_client.get(f"/api/videos/{vid}/file")).status_code == 404


@pytest.mark.usefixtures("media")
async def test_public_game_hides_its_private_videos(admin_client, people):
    gid = people["game"]
    private = await save_video(admin_client, gid, "Private")
    public = await save_video(admin_client, gid, "Public")
    await publish(admin_client, "videos", public)
    await publish(admin_client, "games", gid)

    await login(admin_client, "stranger")
    videos = (await admin_client.get(f"/api/games/{gid}/videos")).json()["videos"]
    assert [v["id"] for v in videos] == [public]
    await login(admin_client, "viewer")
    videos = (await admin_client.get(f"/api/games/{gid}/videos")).json()["videos"]
    assert {v["id"] for v in videos} == {private, public}


@pytest.mark.usefixtures("media")
async def test_only_the_games_owner_publishes_a_video(admin_client, people):
    gid = people["game"]
    await login(admin_client, "editor")
    vid = await save_video(admin_client, gid, "Editor's take")
    r = await admin_client.get(f"/api/videos/{vid}")
    assert r.json()["access"] == "edit" and not r.json()["can_publish"]
    r = await admin_client.post(f"/api/videos/{vid}/publication")
    assert r.status_code == 403 and r.json()["detail"]["code"] == "games.owner_only"

    await login(admin_client, "owner")
    r = await admin_client.get(f"/api/videos/{vid}")
    assert r.json()["access"] == "owner" and r.json()["can_publish"]
    assert (await publish(admin_client, "videos", vid)).status_code == 200
    # the editor cannot unpublish it either
    await login(admin_client, "editor")
    r = await publish(admin_client, "videos", vid, public=False)
    assert r.status_code == 403 and r.json()["detail"]["code"] == "games.owner_only"
    # admins unpublish anything (F8.18)
    await login(admin_client, "admin")
    r = await publish(admin_client, "videos", vid, public=False)
    assert r.status_code == 200 and r.json()["audience"] == "private"
    await login(admin_client, "owner")
    await publish(admin_client, "games", gid)
    await login(admin_client, "admin")
    assert (await publish(admin_client, "games", gid, public=False)).status_code == 200


async def test_poster(admin_client, people, media):
    gid = people["game"]
    vid = await save_video(admin_client, gid, "With a poster")
    r = await admin_client.put(
        f"/api/videos/{vid}/poster", content=jpeg(), headers={"content-type": "image/jpeg"}
    )
    assert r.status_code == 200, r.text
    assert r.json()["has_poster"]
    assert r.json()["poster_url"].startswith(f"/api/videos/{vid}/poster?v=")
    r = await admin_client.get(f"/api/videos/{vid}/poster")
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    assert b"CameraMaker" not in r.content
    with Image.open(BytesIO(r.content)) as img:
        assert img.size == (1280, 720)

    r = await admin_client.put(f"/api/videos/{vid}/poster", content=b"nope")
    assert r.status_code == 422 and r.json()["detail"]["code"] == "videos.poster_invalid"
    # the game's editors change it too, its viewers do not
    await login(admin_client, "editor")
    r = await admin_client.put(f"/api/videos/{vid}/poster", content=jpeg())
    assert r.status_code == 200, r.text
    await login(admin_client, "viewer")
    r = await admin_client.put(f"/api/videos/{vid}/poster", content=jpeg())
    assert r.status_code == 403
    await login(admin_client, "stranger")
    assert (await admin_client.get(f"/api/videos/{vid}/poster")).status_code == 404

    # deleting the video deletes both files
    await login(admin_client, "owner")
    assert len(files(media)) == 2
    assert (await admin_client.delete(f"/api/videos/{vid}")).status_code == 204
    assert files(media) == []


async def test_copy_a_game(admin_client, people):
    gid = people["game"]
    await admin_client.post(f"/api/games/{gid}/moves", json={"tile": "3-0"})
    await publish(admin_client, "games", gid)
    # seeing a game is not enough: neither a read-only share nor a published game allows a copy
    for who in ("viewer", "stranger"):
        await login(admin_client, who)
        r = await admin_client.post(f"/api/games/{gid}/copy")
        assert r.status_code == 403, who
        assert r.json()["detail"]["code"] == "games.read_only"

    await login(admin_client, "editor")
    r = await admin_client.post(f"/api/games/{gid}/copy")
    assert r.status_code == 201, r.text
    copy = r.json()
    assert copy["access"] == "owner" and copy["audience"] == "private"
    assert copy["owner"]["name"] == "Edu Editor"
    assert copy["copied_from"] == {"id": gid, "title": "Shared hand"}
    assert len(copy["moves"]) == 1 and copy["state"]["status"] == "playing"
    # it is theirs to change
    legal = copy["state"]["legal_moves"][0]
    r = await admin_client.post(f"/api/games/{copy['id']}/moves", json=legal)
    assert r.status_code == 200, r.text
    # and the original is untouched
    await login(admin_client, "owner")
    assert len((await admin_client.get(f"/api/games/{gid}")).json()["moves"]) == 1
    await login(admin_client, "editor")
    assert copy["id"] in {g["id"] for g in (await admin_client.get("/api/games")).json()}

    # the original no longer shared with them: the link is hidden, then gone with the original
    await login(admin_client, "owner")
    await publish(admin_client, "games", gid, public=False)
    r = await admin_client.delete(f"/api/games/{gid}/shares/{people['editor']}")
    assert r.status_code == 204
    await login(admin_client, "editor")
    assert (await admin_client.get(f"/api/games/{copy['id']}")).json()["copied_from"] is None
    await login(admin_client, "owner")
    assert (await admin_client.delete(f"/api/games/{gid}")).status_code == 204
    await login(admin_client, "editor")
    assert (await admin_client.get(f"/api/games/{copy['id']}")).status_code == 200


@pytest.mark.usefixtures("media")
async def test_explore_and_profile_counts(admin_client, people):
    gid = people["game"]
    await publish(admin_client, "games", gid)
    r = await admin_client.post("/api/games", json={"title": "Partida rápida"})
    second = r.json()["id"]
    await publish(admin_client, "games", second)
    vid = await save_video(admin_client, gid, "Clip")
    await publish(admin_client, "videos", vid)

    await login(admin_client, "stranger")
    games = (await admin_client.get("/api/explore/games")).json()
    assert [g["id"] for g in games] == [second, gid]  # newest first
    assert games[0]["status"] is None  # no hands yet: no state
    r = await admin_client.get("/api/explore/games", params={"q": "RAPIDA"})
    assert [g["id"] for g in r.json()] == [second]
    # the editor is a co-author of the shared game and its videos, the viewer is not
    r = await admin_client.get("/api/explore/games", params={"owner": people["editor"]})
    assert [g["id"] for g in r.json()] == [gid]
    r = await admin_client.get("/api/explore/videos", params={"owner": people["editor"]})
    assert [v["id"] for v in r.json()] == [vid]
    r = await admin_client.get("/api/explore/games", params={"owner": people["viewer"]})
    assert r.json() == []
    r = await admin_client.get("/api/explore/games", params={"limit": 1, "offset": 1})
    assert [g["id"] for g in r.json()] == [gid]
    r = await admin_client.get("/api/explore/videos", params={"owner": people["owner"]})
    assert [v["id"] for v in r.json()] == [vid]

    profile = (await admin_client.get(f"/api/users/{people['owner']}")).json()
    assert (profile["published_games"], profile["published_videos"]) == (2, 1)
    assert (await admin_client.get("/api/explore/games")).status_code == 200
    await admin_client.post("/api/auth/logout")
    assert (await admin_client.get("/api/explore/games")).status_code == 401
