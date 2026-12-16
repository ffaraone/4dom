"""Saved videos (F4.13): upload, list, play, download, rename, delete, limits, clean-up."""

import os
import struct
import time

import pytest

from app.cli import prune_media_files
from app.core.config import get_settings
from app.core.mp4 import NotMp4, read_mp4
from tests.helpers import deal
from tests.helpers import login as login_as

MB = 1024 * 1024


def box(kind: bytes, payload: bytes) -> bytes:
    return struct.pack(">I4s", 8 + len(payload), kind) + payload


def trak(handler: bytes, width: int = 0, height: int = 0) -> bytes:
    tkhd = bytes(76) + struct.pack(">II", width << 16, height << 16)
    hdlr = bytes(8) + handler + bytes(12) + b"\0"
    return box(b"trak", box(b"tkhd", tkhd) + box(b"mdia", box(b"hdlr", hdlr)))


def mp4(
    seconds: float = 12.5,
    size: tuple[int, int] = (1920, 1080),
    audio: bool = False,
    total: int = 4096,
) -> bytes:
    """A file with the boxes the server reads (fast start: moov before mdat), padded."""
    mvhd = struct.pack(">IIIII", 0, 0, 0, 1000, int(seconds * 1000)) + bytes(80)
    tracks = trak(b"vide", *size) + (trak(b"soun") if audio else b"")
    head = box(b"ftyp", b"isom\0\0\2\0isomiso2avc1mp41") + box(b"moov", box(b"mvhd", mvhd) + tracks)
    return head + box(b"mdat", bytes(max(0, total - len(head) - 8)))


META = {"kind": "export", "title": "Lesson 1", "range_from": 0, "range_to": 12, "language": "en"}


def files(root) -> list:
    return sorted(p for p in root.rglob("*") if p.is_file())


async def new_game(client) -> str:
    r = await client.post("/api/games", json={"title": "Video game", "hands": deal()})
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def upload(client, gid, body: bytes | None = None, ctype="video/mp4", **meta):
    return await client.post(
        f"/api/games/{gid}/videos",
        params={**META, **meta},
        content=mp4() if body is None else body,
        headers={"content-type": ctype},
    )


async def login(client, email, password):
    await client.post("/api/auth/logout")
    r = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text


async def other_user(client) -> None:
    r = await client.post(
        "/api/admin/users",
        json={"email": "other@example.com", "name": "Other", "password": "other-pass"},
    )
    assert r.status_code == 201, r.text


def test_read_mp4():
    info = read_mp4_bytes(mp4(seconds=61.25, size=(1080, 1920), audio=True))
    assert info.duration == pytest.approx(61.25)
    assert (info.width, info.height) == (1080, 1920)
    assert info.has_video and info.has_audio
    with pytest.raises(NotMp4):
        read_mp4_bytes(b"\0\0\0\x10moovxxxxxxxx")
    with pytest.raises(NotMp4):
        read_mp4_bytes(box(b"ftyp", b"isom") + box(b"mdat", bytes(64)))  # no moov
    with pytest.raises(NotMp4):
        read_mp4_bytes(box(b"ftyp", b"isom")[:-2])  # truncated
    with pytest.raises(NotMp4):
        read_mp4_bytes(b"")


def read_mp4_bytes(data: bytes):
    import tempfile
    from pathlib import Path

    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / "x.mp4"
        path.write_bytes(data)
        return read_mp4(path)


async def test_upload_list_and_play(admin_client, media):
    gid = await new_game(admin_client)
    body = mp4(seconds=42.0, audio=True)
    r = await upload(admin_client, gid, body, kind="commentary", has_camera="true")
    assert r.status_code == 201, r.text
    video = r.json()
    # read from the file, not from the browser
    assert video["duration"] == pytest.approx(42.0)
    assert (video["width"], video["height"]) == (1920, 1080)
    assert video["has_audio"] is True
    assert video["has_camera"] is True
    assert video["size"] == len(body)
    assert video["kind"] == "commentary"
    assert [p.name for p in files(media)] == [f"{video['id']}.mp4"]

    r = await upload(admin_client, gid, title="Second")
    assert r.status_code == 201
    r = await admin_client.get(f"/api/games/{gid}/videos")
    assert r.status_code == 200
    listing = r.json()
    assert {v["title"] for v in listing["videos"]} == {"Second", "Lesson 1"}
    assert listing["usage"] == len(body) + len(mp4())
    assert listing["quota"] == 2048 * MB
    assert listing["max_size"] == 300 * MB

    r = await admin_client.get(f"/api/videos/{video['id']}")
    assert r.json()["title"] == "Lesson 1"


async def test_cover_metadata(admin_client, media):
    """F4.15, F4.16: the cover's kind and a generated cover's background are kept."""
    gid = await new_game(admin_client)
    r = await upload(admin_client, gid)
    assert r.status_code == 201, r.text
    # videos made without a cover, and before covers, start on the table
    assert (r.json()["cover"], r.json()["cover_background"]) == ("none", None)

    r = await upload(admin_client, gid, cover="generated", cover_background="tiles-on-felt-2")
    assert r.status_code == 201, r.text
    assert (r.json()["cover"], r.json()["cover_background"]) == ("generated", "tiles-on-felt-2")

    # a background only means something for a generated cover
    r = await upload(admin_client, gid, cover="upload", cover_background="tiles-on-felt-2")
    assert r.status_code == 201, r.text
    assert (r.json()["cover"], r.json()["cover_background"]) == ("upload", None)

    for bad in ({"cover": "photo"}, {"cover": "generated", "cover_background": "../x"}):
        r = await upload(admin_client, gid, **bad)
        assert r.status_code == 422, bad


async def test_download_many_times_and_seek(admin_client, media):
    gid = await new_game(admin_client)
    body = mp4(total=10_000)
    vid = (await upload(admin_client, gid, body)).json()["id"]
    for _ in range(2):  # a saved video can be downloaded again
        r = await admin_client.get(f"/api/videos/{vid}/file")
        assert r.status_code == 200
        assert r.content == body
        assert r.headers["content-type"] == "video/mp4"
        assert r.headers["accept-ranges"] == "bytes"
        assert r.headers["content-disposition"].startswith("inline")
    r = await admin_client.get(f"/api/videos/{vid}/file", headers={"range": "bytes=100-199"})
    assert r.status_code == 206
    assert r.content == body[100:200]
    r = await admin_client.get(f"/api/videos/{vid}/file", params={"download": "1"})
    assert r.headers["content-disposition"] == 'attachment; filename="lesson-1.mp4"'


async def test_videos_of_another_users_game(admin_client, media):
    await other_user(admin_client)
    gid = await new_game(admin_client)
    vid = (await upload(admin_client, gid)).json()["id"]

    await login(admin_client, "other@example.com", "other-pass")
    for r in [
        await admin_client.get(f"/api/games/{gid}/videos"),
        await upload(admin_client, gid),
    ]:
        assert r.status_code == 404
        assert r.json()["detail"]["code"] == "games.not_found"
    for r in [
        await admin_client.get(f"/api/videos/{vid}"),
        await admin_client.get(f"/api/videos/{vid}/file"),
        await admin_client.patch(f"/api/videos/{vid}", json={"title": "Mine"}),
        await admin_client.delete(f"/api/videos/{vid}"),
    ]:
        assert r.status_code == 404
        assert r.json()["detail"]["code"] == "videos.not_found"

    # an admin sees the videos of every game and deletes them, but does not save any
    own = await new_game(admin_client)
    other_vid = (await upload(admin_client, own)).json()["id"]
    await login(admin_client, "admin@example.com", "admin1234")
    assert (await admin_client.get(f"/api/videos/{other_vid}/file")).status_code == 200
    r = await upload(admin_client, own, title="By the admin")
    assert r.status_code == 403 and r.json()["detail"]["code"] == "games.read_only"
    listing = (await admin_client.get(f"/api/games/{own}/videos")).json()
    # the usage shown is the admin's own: the video they saved on their own game above
    assert len(listing["videos"]) == 1 and listing["usage"] == len(mp4())
    assert (await admin_client.delete(f"/api/videos/{other_vid}")).status_code == 204


async def test_too_large(admin_client, media):
    get_settings().video_max_mb = 1
    gid = await new_game(admin_client)
    big = mp4(total=MB + 1)
    r = await upload(admin_client, gid, big)  # declared in Content-Length
    assert r.status_code == 413
    assert r.json()["detail"] == {
        "code": "videos.too_large",
        "message": "the video is larger than the limit",
        "params": {"max_mb": 1},
    }

    async def chunks():  # no Content-Length: stopped while it streams
        for i in range(0, len(big), 64 * 1024):
            yield big[i : i + 64 * 1024]

    r = await admin_client.post(
        f"/api/games/{gid}/videos",
        params=META,
        content=chunks(),
        headers={"content-type": "video/mp4"},
    )
    assert r.status_code == 413
    assert r.json()["detail"]["code"] == "videos.too_large"
    assert files(media) == []  # nothing left behind
    assert (await upload(admin_client, gid, mp4(total=MB))).status_code == 201


async def test_quota(admin_client, media):
    get_settings().video_quota_mb = 1
    gid = await new_game(admin_client)
    assert (await upload(admin_client, gid, mp4(total=600 * 1024))).status_code == 201
    r = await upload(admin_client, gid, mp4(total=600 * 1024))
    assert r.status_code == 413
    assert r.json()["detail"]["code"] == "videos.quota_exceeded"
    assert r.json()["detail"]["params"] == {"used_mb": 1, "quota_mb": 1}
    assert len(files(media)) == 1
    # deleting a video frees its space
    vid = (await admin_client.get(f"/api/games/{gid}/videos")).json()["videos"][0]["id"]
    assert (await admin_client.delete(f"/api/videos/{vid}")).status_code == 204
    assert (await upload(admin_client, gid, mp4(total=600 * 1024))).status_code == 201


async def test_not_mp4(admin_client, media):
    gid = await new_game(admin_client)
    for body, ctype in [
        (mp4(), "video/webm"),
        (b"<html>not a video</html>", "video/mp4"),
        (box(b"ftyp", b"isom") + box(b"mdat", bytes(100)), "video/mp4"),
        (box(b"ftyp", b"isom") + box(b"moov", box(b"mvhd", bytes(100))), "video/mp4"),  # no track
    ]:
        r = await upload(admin_client, gid, body, ctype=ctype)
        assert r.status_code == 415, body[:16]
        assert r.json()["detail"]["code"] == "videos.not_mp4"
    assert files(media) == []


async def test_bad_metadata(admin_client, media):
    gid = await new_game(admin_client)
    for meta in [{"kind": "film"}, {"range_from": 8, "range_to": 4}, {"title": ""}]:
        r = await upload(admin_client, gid, **meta)
        assert r.status_code == 422, meta
    assert files(media) == []


async def test_rename_and_delete(admin_client, media):
    gid = await new_game(admin_client)
    vid = (await upload(admin_client, gid)).json()["id"]
    r = await admin_client.patch(f"/api/videos/{vid}", json={"title": "Endgame, explained"})
    assert r.status_code == 200
    assert r.json()["title"] == "Endgame, explained"
    r = await admin_client.get(f"/api/videos/{vid}/file", params={"download": "true"})
    assert 'filename="endgame-explained.mp4"' in r.headers["content-disposition"]
    assert (await admin_client.patch(f"/api/videos/{vid}", json={"title": ""})).status_code == 422

    assert (await admin_client.delete(f"/api/videos/{vid}")).status_code == 204
    assert files(media) == []
    assert (await admin_client.get(f"/api/videos/{vid}")).status_code == 404


async def test_deleting_a_game_or_a_user_deletes_the_files(admin_client, media):
    gid = await new_game(admin_client)
    await upload(admin_client, gid)
    await upload(admin_client, gid)
    keep = await new_game(admin_client)
    await upload(admin_client, keep)
    assert len(files(media)) == 3
    assert (await admin_client.delete(f"/api/games/{gid}")).status_code == 204
    assert len(files(media)) == 1

    admin_id = (await admin_client.get("/api/auth/me")).json()["id"]
    await other_user(admin_client)
    await login(admin_client, "other@example.com", "other-pass")
    theirs = await new_game(admin_client)
    await upload(admin_client, theirs)
    r = await admin_client.put(
        f"/api/games/{theirs}/shares/{admin_id}", json={"permission": "edit"}
    )
    assert r.status_code == 200, r.text
    await login(admin_client, "admin@example.com", "admin1234")
    await upload(admin_client, theirs)  # the admin's video on their game, as its editor
    assert len(files(media)) == 3
    users = (await admin_client.get("/api/admin/users")).json()
    other = next(u for u in users if u["email"] == "other@example.com")
    assert (await admin_client.delete(f"/api/admin/users/{other['id']}")).status_code == 204
    assert len(files(media)) == 1
    listing = (await admin_client.get(f"/api/games/{keep}/videos")).json()
    assert len(listing["videos"]) == 1
    assert listing["usage"] == len(mp4())


async def test_prune_media(admin_client, media):
    gid = await new_game(admin_client)
    vid = (await upload(admin_client, gid)).json()["id"]
    owner = (await admin_client.get("/api/auth/me")).json()["id"]
    folder = media / "videos" / owner
    orphan = folder / "00000000-0000-0000-0000-000000000000.mp4"
    part = folder / ".x.mp4.abc.part"
    fresh = folder / "11111111-1111-1111-1111-111111111111.mp4"
    for path in (orphan, part, fresh):
        path.write_bytes(b"x")
    old = time.time() - 2 * 3600
    os.utime(orphan, (old, old))
    os.utime(part, (old, old))
    os.utime(folder / f"{vid}.mp4", (old, old))

    assert sorted(await prune_media_files(dry_run=True)) == sorted(
        [f"videos/{owner}/{orphan.name}", f"videos/{owner}/{part.name}"]
    )
    assert len(files(media)) == 4
    await prune_media_files()
    # the saved video and the file younger than an hour (an upload in progress) stay
    assert {p.name for p in files(media)} == {f"{vid}.mp4", fresh.name}


async def replace(client, vid, body: bytes, ctype="video/mp4", **change):
    return await client.put(
        f"/api/videos/{vid}/file",
        params={"cover": "upload", **change},
        content=body,
        headers={"content-type": ctype},
    )


async def test_change_cover(admin_client, media):
    """F4.18: the browser sends the whole file with a new first 3 s; the same video only."""
    gid = await new_game(admin_client)
    r = await upload(admin_client, gid, cover="generated", cover_background="black-tiles")
    vid = r.json()["id"]
    assert (await upload(admin_client, gid)).status_code == 201  # no cover

    new = mp4(seconds=12.53, audio=True, total=5000)  # a frame longer, a new head
    r = await replace(admin_client, vid, new)
    assert r.status_code == 200, r.text
    video = r.json()
    assert (video["cover"], video["cover_background"]) == ("upload", None)
    assert video["size"] == 5000 and video["duration"] == pytest.approx(12.53)
    assert video["has_audio"] is True
    # replaced in place: no second file, no temporary file left
    assert len(files(media)) == 2
    r = await admin_client.get(f"/api/videos/{vid}/file")
    assert r.content == new
    listing = (await admin_client.get(f"/api/games/{gid}/videos")).json()
    assert listing["usage"] == 5000 + len(mp4())

    r = await replace(admin_client, vid, mp4(), cover="generated", cover_background="coloured-pips")
    assert r.status_code == 200
    assert (r.json()["cover"], r.json()["cover_background"]) == ("generated", "coloured-pips")

    # not the same video: refused, the file is kept
    for body in (mp4(seconds=15), mp4(size=(1080, 1920))):
        r = await replace(admin_client, vid, body)
        assert r.status_code == 422, r.text
        assert r.json()["detail"]["code"] == "videos.not_same_video"
    r = await replace(admin_client, vid, b"<html>", ctype="video/mp4")
    assert r.status_code == 415
    r = await replace(admin_client, vid, mp4(), ctype="video/webm")
    assert r.status_code == 415
    # a cover is a cover: "none" cannot be asked for
    assert (await replace(admin_client, vid, mp4(), cover="none")).status_code == 422
    assert (await admin_client.get(f"/api/videos/{vid}/file")).content == mp4()
    assert len(files(media)) == 2

    # a video saved without a cover has no 3 s to replace
    plain = next(v for v in listing["videos"] if v["id"] != vid)
    r = await replace(admin_client, plain["id"], mp4())
    assert r.status_code == 409 and r.json()["detail"]["code"] == "videos.no_cover"


async def test_change_cover_who_and_quota(admin_client, people, media):
    gid = people["game"]
    # the game's owner saves one, an editor another
    mine = (await upload(admin_client, gid, cover="generated", cover_background="x")).json()["id"]
    await login_as(admin_client, "editor")
    theirs = (await upload(admin_client, gid, cover="upload")).json()["id"]

    # an editor changes the owner's video too; a viewer does not; a stranger does not see it
    assert (await replace(admin_client, mine, mp4())).status_code == 200
    await login_as(admin_client, "viewer")
    assert (await replace(admin_client, theirs, mp4())).status_code == 403
    await login_as(admin_client, "stranger")
    assert (await replace(admin_client, mine, mp4())).status_code == 404

    # the game's owner may: the new file counts in the quota of who saved it (the editor)
    get_settings().video_quota_mb = 1
    await login_as(admin_client, "owner")
    big = mp4(total=900 * 1024)
    assert (await replace(admin_client, theirs, big)).status_code == 200
    # the old file's bytes are given back: a file just as large fits again
    assert (await replace(admin_client, theirs, big)).status_code == 200
    r = await replace(admin_client, theirs, mp4(total=MB + 1024))
    assert r.status_code == 413 and r.json()["detail"]["code"] == "videos.quota_exceeded"
    await login_as(admin_client, "editor")
    usage = (await admin_client.get(f"/api/games/{gid}/videos")).json()["usage"]
    assert usage == 900 * 1024
