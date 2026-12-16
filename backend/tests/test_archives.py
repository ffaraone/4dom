"""Exporting a game to a ZIP file and importing it (``api/archives.py``)."""

import io
import json
import zipfile

from PIL import Image

from tests.helpers import deal, login, publish_video
from tests.test_videos import META, files, mp4, upload


def jpeg() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (64, 36), (10, 120, 40)).save(out, "JPEG")
    return out.getvalue()


async def export(client, gid: str):
    return await client.get(f"/api/games/{gid}/export")


async def import_zip(client, data: bytes):
    return await client.post(
        "/api/games/import", content=data, headers={"content-type": "application/zip"}
    )


def read_zip(data: bytes) -> tuple[dict, dict, zipfile.ZipFile]:
    z = zipfile.ZipFile(io.BytesIO(data))
    return json.loads(z.read("manifest.json")), json.loads(z.read("game.json")), z


def make_zip(entries: dict[str, bytes | str | dict]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for name, content in entries.items():
            if isinstance(content, dict):
                content = json.dumps(content)
            z.writestr(name, content)
    return out.getvalue()


GAME = {"title": "Imported", "hands": deal(), "players": ["A", "B", "C", "D"]}


async def enable(client, people, *who: str, on: bool = True) -> None:
    """An admin switches import and export on (or off) for these users. Leaves the client
    logged in as the admin."""
    await login(client, "admin")
    for name in who:
        r = await client.patch(f"/api/admin/users/{people[name]}", json={"can_import_export": on})
        assert r.status_code == 200, r.text
        assert r.json()["can_import_export"] is on


def manifest(**extra) -> dict:
    return {"format": "capicua-game", "version": 1, "game": "game.json", **extra}


async def test_export_and_import(admin_client, people, media):
    client, gid = admin_client, people["game"]
    await enable(client, people, "owner", "stranger")
    await login(client, "owner")
    r = await client.post(f"/api/games/{gid}/moves", json={"tile": [0, 0], "thinking": "M"})
    assert r.status_code == 200, r.text
    # the owner publishes the game and one video, so the import shows nothing stays public
    v1 = (await upload(client, gid, mp4(seconds=20.0, audio=True), title="Lección")).json()
    r = await client.put(
        f"/api/videos/{v1['id']}/poster", content=jpeg(), headers={"content-type": "image/jpeg"}
    )
    assert r.status_code == 200, r.text
    await publish_video(client, v1["id"])
    # a video saved by an editor is the game's too
    await login(client, "editor")
    v2 = (await upload(client, gid, title="Editor's cut", range_to=1)).json()
    await login(client, "owner")
    r = await client.patch(f"/api/games/{gid}", json={"audience": "public"})
    assert r.status_code == 200, r.text
    original = r.json()

    r = await export(client, gid)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/zip"
    assert r.headers["content-disposition"] == 'attachment; filename="shared-hand.zip"'
    data = r.content
    man, game, z = read_zip(data)
    assert man["format"] == "capicua-game" and man["version"] == 1
    assert man["game"] == "game.json"
    entries = {v["title"]: v for v in man["videos"]}
    assert entries.keys() == {"Lección", "Editor's cut"}
    lesson, cut = entries["Lección"], entries["Editor's cut"]
    assert lesson["poster"] and cut["poster"] is None and cut["range_to"] == 1
    assert z.read(lesson["file"]) == mp4(seconds=20.0, audio=True)
    assert z.read(cut["file"]) == mp4()
    assert game["moves"] == original["moves"] and len(game["moves"]) == 1
    assert game["hands"] == original["hands"] and game["players"] == original["players"]
    # nothing about people or audience
    text = json.dumps([man, game])
    for leak in ("owner", "audience", "public", "@example.com", people["owner"]):
        assert leak not in text
    # no temporary file is left behind
    assert not list((media / "exports").glob("*"))

    # a stranger imports it: a private game of theirs, with private videos
    await login(client, "stranger")
    r = await import_zip(client, data)
    assert r.status_code == 201, r.text
    copy = r.json()
    assert copy["id"] != gid and copy["owner_id"] == people["stranger"]
    assert copy["access"] == "owner" and copy["audience"] == "private"
    assert copy["published_at"] is None and copy["shared_count"] == 0
    assert copy["copied_from"] is None
    assert copy["moves"] == original["moves"] and copy["title"] == original["title"]
    assert copy["state"] == original["state"]
    listing = (await client.get(f"/api/games/{copy['id']}/videos")).json()
    videos = listing["videos"]
    assert {v["title"] for v in videos} == {"Editor's cut", "Lección"}
    assert {v["created_at"] for v in videos} == {v1["created_at"], v2["created_at"]}
    for v in videos:
        assert v["audience"] == "private" and v["review"] is None
        assert v["owner_id"] == people["stranger"] and v["access"] == "owner"
    imported = next(v for v in videos if v["title"] == "Lección")
    assert imported["has_poster"] and imported["has_audio"] and imported["duration"] == 20.0
    assert listing["usage"] == len(mp4(seconds=20.0, audio=True)) + len(mp4())
    r = await client.get(f"/api/videos/{imported['id']}/file")
    assert r.content == mp4(seconds=20.0, audio=True)
    # the original's videos are untouched, and no upload is left behind
    assert v2["audience"] == "private"
    assert not list((media / "imports").glob("*"))


async def test_who_exports(people, admin_client, media):
    """The game's owner, once an admin switched it on for them, and any admin."""
    gid = people["game"]
    await enable(admin_client, people, "owner", "editor", "viewer", "stranger")
    for who, code in (("editor", 403), ("viewer", 403), ("stranger", 404), ("owner", 200)):
        await login(admin_client, who)
        r = await export(admin_client, gid)
        assert r.status_code == code, (who, r.text)
    r = await export(admin_client, gid)
    assert r.status_code == 200
    # an admin exports a game they have no role on, private and unshared with them
    await login(admin_client, "admin")
    r = await export(admin_client, gid)
    assert r.status_code == 200, r.text
    assert read_zip(r.content)[1]["title"] == "Shared hand"

    # switched off: the owner cannot export any more
    await enable(admin_client, people, "owner", on=False)
    await login(admin_client, "owner")
    r = await export(admin_client, gid)
    assert r.status_code == 403
    assert r.json()["detail"]["code"] == "archives.not_enabled"


async def test_import_needs_activation(people, admin_client, media):
    data = make_zip({"manifest.json": manifest(), "game.json": GAME})
    await login(admin_client, "viewer")
    me = (await admin_client.get("/api/auth/me")).json()
    assert me["can_import_export"] is False  # off by default
    r = await import_zip(admin_client, data)
    assert r.status_code == 403
    assert r.json()["detail"]["code"] == "archives.not_enabled"

    await enable(admin_client, people, "viewer")
    for who in ("viewer", "admin"):  # admins always may
        await login(admin_client, who)
        r = await import_zip(admin_client, data)
        assert r.status_code == 201, r.text
        assert r.json()["audience"] == "private" and r.json()["title"] == "Imported"
        assert r.json()["state"] is not None
    await login(admin_client, "viewer")
    assert (await admin_client.get("/api/auth/me")).json()["can_import_export"] is True


async def test_only_admins_switch_it_on(people, admin_client, media):
    await login(admin_client, "owner")
    r = await admin_client.patch(
        f"/api/admin/users/{people['owner']}", json={"can_import_export": True}
    )
    assert r.status_code == 403, r.text
    r = await admin_client.patch("/api/auth/me", json={"can_import_export": True})
    assert (await admin_client.get("/api/auth/me")).json()["can_import_export"] is False


async def test_round_trip_keeps_setup_and_display(admin_client, media):
    layout = {"table": {"w": 30, "h": 16}, "visible_hands": [True, False, True, False]}
    r = await admin_client.post(
        "/api/games",
        json={**GAME, "description": "**Why** it matters", "first_seat": 2, "layout": layout},
    )
    gid = r.json()["id"]
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": deal()[2][0]})
    assert r.status_code == 200, r.text
    before = r.json()
    r = await import_zip(admin_client, (await export(admin_client, gid)).content)
    assert r.status_code == 201, r.text
    after = r.json()
    for key in ("title", "description", "players", "hands", "first_seat", "rules", "layout"):
        assert after[key] == before[key], key
    assert after["moves"] == before["moves"] and after["state"] == before["state"]


async def test_import_refuses_bad_archives(admin_client, media):
    cases = [
        (b"not a zip", 422, "archives.not_archive"),
        (make_zip({"game.json": GAME}), 422, "archives.invalid_archive"),
        (make_zip({"manifest.json": {"format": "other"}, "game.json": GAME}), 422,
         "archives.not_archive"),
        (make_zip({"manifest.json": "{oops", "game.json": GAME}), 422, "archives.invalid_archive"),
        (make_zip({"manifest.json": manifest(version=2), "game.json": GAME}), 422,
         "archives.unsupported_version"),
        (make_zip({"manifest.json": manifest()}), 422, "archives.invalid_archive"),
        (make_zip({"manifest.json": manifest(), "game.json": {**GAME, "title": ""}}), 422,
         "archives.invalid_archive"),
        # east cannot open when south does
        (make_zip({"manifest.json": manifest(),
                   "game.json": {**GAME, "moves": [{"seat": 1, "tile": deal()[1][0]}]}}),
         422, "archives.invalid_game"),
        # a video the manifest names but the archive lacks
        (make_zip({"manifest.json": manifest(videos=[{**META, "file": "videos/1.mp4"}]),
                   "game.json": GAME}), 422, "archives.invalid_archive"),
    ]  # fmt: skip
    for data, code, error in cases:
        r = await import_zip(admin_client, data)
        assert r.status_code == code, r.text
        assert r.json()["detail"]["code"] == error, r.text
    r = await import_zip(admin_client, make_zip({"manifest.json": manifest(version=7)}))
    assert r.json()["detail"]["params"] == {"version": "7"}
    assert (await admin_client.get("/api/games")).json() == []


async def test_import_of_a_bad_video_leaves_nothing(admin_client, media):
    videos = [{**META, "file": "a.mp4"}, {**META, "file": "b.mp4", "poster": "b.jpg"}]
    data = make_zip(
        {
            "manifest.json": manifest(videos=videos),
            "game.json": GAME,
            "a.mp4": mp4(),
            "b.mp4": b"<html>not a video</html>",
            "b.jpg": jpeg(),
        }
    )
    r = await import_zip(admin_client, data)
    assert r.status_code == 422, r.text
    assert r.json()["detail"] == {
        "code": "archives.invalid_video",
        "message": "b.mp4 is not a valid video or picture",
        "params": {"file": "b.mp4"},
    }
    assert files(media) == []
    assert (await admin_client.get("/api/games")).json() == []

    # a bad poster too
    data = make_zip(
        {
            "manifest.json": manifest(videos=videos),
            "game.json": GAME,
            "a.mp4": mp4(),
            "b.mp4": mp4(),
            "b.jpg": b"not a picture",
        }
    )
    r = await import_zip(admin_client, data)
    assert r.json()["detail"]["code"] == "archives.invalid_video", r.text
    assert files(media) == []


async def test_import_limits(admin_client, media):
    from app.core.config import get_settings

    settings = get_settings()
    settings.video_max_mb = 1
    big = make_zip(
        {
            "manifest.json": manifest(videos=[{**META, "file": "v.mp4"}]),
            "game.json": GAME,
            "v.mp4": mp4(total=1024 * 1024 + 1),
        }
    )
    r = await import_zip(admin_client, big)
    assert r.status_code == 413, r.text
    assert r.json()["detail"]["code"] == "archives.too_large"
    assert r.json()["detail"]["params"] == {"file": "v.mp4", "max_mb": 1}

    # the videos must fit in the importer's quota
    settings.video_max_mb, settings.video_quota_mb = 300, 1
    gid = (await admin_client.post("/api/games", json=GAME)).json()["id"]
    assert (await upload(admin_client, gid, mp4(total=600 * 1024))).status_code == 201
    data = make_zip(
        {
            "manifest.json": manifest(videos=[{**META, "file": "v.mp4"}]),
            "game.json": GAME,
            "v.mp4": mp4(total=600 * 1024),
        }
    )
    r = await import_zip(admin_client, data)
    assert r.status_code == 413, r.text
    assert r.json()["detail"]["code"] == "videos.quota_exceeded"
    assert len(files(media)) == 1  # the video saved before
    assert len((await admin_client.get("/api/games")).json()) == 1


async def test_forced_thinking_is_dropped(admin_client, media):
    """A thinking time on a move the player had no choice about is not kept: the editor
    never records one. After south opens 0-0, east's only tile that fits is 4-0."""
    moves = [
        {"seat": 0, "tile": [0, 0], "end": None, "thinking": "S"},
        {"seat": 1, "tile": [4, 0], "end": 0, "thinking": "L"},
    ]
    game = {**GAME, "moves": moves}
    r = await import_zip(admin_client, make_zip({"manifest.json": manifest(), "game.json": game}))
    assert r.status_code == 201, r.text
    assert [m["thinking"] for m in r.json()["moves"]] == ["S", "N"]
