"""Profiles (F8.12–F8.16): name and bio, profile photos, the directory and profile pages."""

import importlib.util
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image

from app.cli import prune_media_files
from app.core.config import get_settings
from app.core.images import AVATAR_SIZE
from tests.helpers import login
from tests.test_videos import files


def picture(fmt="JPEG", size=(800, 600), mode="RGB", exif_gps=False) -> bytes:
    img = Image.new(mode, size, (200, 30, 30, 128) if mode == "RGBA" else (200, 30, 30))
    out = BytesIO()
    if exif_gps:
        exif = Image.Exif()
        exif[0x010F] = "PhoneMaker"  # Make
        exif[0x8825] = {1: "N", 2: (40.0, 25.0, 0.0)}  # GPS IFD: latitude
        img.save(out, fmt, exif=exif.tobytes())
    else:
        img.save(out, fmt)
    return out.getvalue()


async def put_avatar(client, data: bytes, ctype="image/jpeg"):
    return await client.put("/api/auth/me/avatar", files={"file": ("me.jpg", data, ctype)})


async def test_edit_name_and_bio(admin_client, people):
    r = await admin_client.patch("/api/auth/me", json={"name": "  Olga   Ruiz ", "bio": " Hi! "})
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "Olga Ruiz" and r.json()["bio"] == "Hi!"
    # the directory search follows the new name
    r = await admin_client.get("/api/users", params={"q": "ruiz"})
    assert [u["name"] for u in r.json()] == ["Olga Ruiz"]
    assert r.json()[0]["bio"] == "Hi!"

    r = await admin_client.patch("/api/auth/me", json={"bio": "   "})
    assert r.json()["bio"] is None
    r = await admin_client.patch("/api/auth/me", json={"name": "   "})
    assert r.status_code == 422
    r = await admin_client.patch("/api/auth/me", json={"bio": "x" * 501})
    assert r.status_code == 422
    # the username stays with the admins
    r = await admin_client.patch("/api/auth/me", json={"username": "olga"})
    assert r.status_code == 200 and r.json()["username"] is None


async def test_profile_page(admin_client, people):
    await admin_client.patch("/api/auth/me", json={"bio": "Teacher"})
    await login(admin_client, "viewer")
    r = await admin_client.get(f"/api/users/{people['owner']}")
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "Olga Owner" and body["bio"] == "Teacher"
    assert set(body) == {
        "id",
        "name",
        "username",
        "avatar_url",
        "bio",
        "city",
        "country",
        "rating",
        "created_at",
        "published_games",
        "published_videos",
    }
    assert (await admin_client.get(f"/api/users/{people['game']}")).status_code == 404

    # an inactive account is gone for users, still there for admins
    await login(admin_client, "admin")
    await admin_client.patch(f"/api/admin/users/{people['owner']}", json={"is_active": False})
    assert (await admin_client.get(f"/api/users/{people['owner']}")).status_code == 200
    await login(admin_client, "viewer")
    r = await admin_client.get(f"/api/users/{people['owner']}")
    assert r.status_code == 404 and r.json()["detail"]["code"] == "users.not_found"


@pytest.mark.usefixtures("media")
async def test_avatar_is_reencoded_without_metadata(admin_client, people):
    original = picture(size=(1200, 800), exif_gps=True)
    assert b"PhoneMaker" in original
    r = await put_avatar(admin_client, original)
    assert r.status_code == 200, r.text
    url = r.json()["avatar_url"]
    assert url == f"/api/users/{people['owner']}/avatar?v=1"

    # every user sees it, through the URL the API gives
    await login(admin_client, "stranger")
    r = await admin_client.get(url)
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/webp"
    assert "immutable" in r.headers["cache-control"]
    assert b"PhoneMaker" not in r.content
    with Image.open(BytesIO(r.content)) as img:
        assert img.format == "WEBP"
        assert img.size == (AVATAR_SIZE, AVATAR_SIZE)
        assert not img.getexif()
    [card] = (await admin_client.get("/api/users", params={"q": "olga"})).json()
    assert card["avatar_url"] == url
    profile = (await admin_client.get(f"/api/users/{people['owner']}")).json()
    assert profile["avatar_url"] == url


@pytest.mark.usefixtures("media")
async def test_avatar_formats_and_limits(admin_client, people):
    # PNG with transparency and WebP are fine; a new photo gets a new URL
    r = await put_avatar(admin_client, picture("PNG", mode="RGBA"), "image/png")
    assert r.status_code == 200, r.text
    assert r.json()["avatar_url"].endswith("?v=1")
    r = await put_avatar(admin_client, picture("WEBP", size=(100, 300)), "image/webp")
    assert r.status_code == 200, r.text
    assert r.json()["avatar_url"].endswith("?v=2")

    for data in [b"not a picture", picture("GIF"), picture(size=(5000, 100))]:
        r = await put_avatar(admin_client, data)
        assert r.status_code == 422, r.text
        assert r.json()["detail"]["code"] == "avatar.invalid_image"

    settings = get_settings()
    saved = settings.avatar_max_mb
    settings.avatar_max_mb = 1
    try:
        r = await put_avatar(admin_client, b"\0" * (1024 * 1024 + 10))
    finally:
        settings.avatar_max_mb = saved
    assert r.status_code == 413
    assert r.json()["detail"] == {
        "code": "avatar.too_large",
        "message": "the photo is larger than 1 MB",
        "params": {"max_mb": 1},
    }
    # the photo that was there is still there
    me = (await admin_client.get("/api/auth/me")).json()
    assert me["avatar_url"].endswith("?v=2")


async def test_avatar_removed_with_photo_or_account(admin_client, people, media):
    assert (await put_avatar(admin_client, picture())).status_code == 200
    [path] = files(media)
    r = await admin_client.delete("/api/auth/me/avatar")
    assert r.status_code == 200 and r.json()["avatar_url"] is None
    assert files(media) == []
    assert (await admin_client.get(f"/api/users/{people['owner']}/avatar")).status_code == 404

    await login(admin_client, "viewer")
    assert (await put_avatar(admin_client, picture())).status_code == 200
    assert len(files(media)) == 1
    await login(admin_client, "admin")
    assert (await admin_client.delete(f"/api/admin/users/{people['viewer']}")).status_code == 204
    assert files(media) == []
    assert path.name == f"{people['owner']}.webp"


async def test_prune_keeps_avatars_in_use(admin_client, people, media):
    assert (await put_avatar(admin_client, picture())).status_code == 200
    stray = media / "avatars" / "nobody.webp"
    stray.write_bytes(b"old")
    removed = await prune_media_files(min_age=0)
    assert removed == ["avatars/nobody.webp"]
    assert [p.name for p in files(media)] == [f"{people['owner']}.webp"]


async def test_people_need_login(client):
    assert (await client.get("/api/users")).status_code == 401
    r = await client.put("/api/auth/me/avatar", files={"file": ("a.jpg", picture(), "image/jpeg")})
    assert r.status_code == 401


async def test_city_and_country(admin_client, people):
    r = await admin_client.patch("/api/auth/me", json={"city": "  San   Juan ", "country": "pr"})
    assert r.status_code == 200, r.text
    assert (r.json()["city"], r.json()["country"]) == ("San Juan", "PR")
    for bad in ("XX", "PRI", "12"):
        r = await admin_client.patch("/api/auth/me", json={"country": bad})
        assert r.status_code == 422, bad
    r = await admin_client.patch("/api/auth/me", json={"city": "x" * 101})
    assert r.status_code == 422

    # everyone sees it, on the profile and in the directory, which filters by country
    await login(admin_client, "editor")
    await admin_client.patch("/api/auth/me", json={"city": "Madrid", "country": "ES"})
    await login(admin_client, "viewer")
    profile = (await admin_client.get(f"/api/users/{people['owner']}")).json()
    assert (profile["city"], profile["country"]) == ("San Juan", "PR")
    r = await admin_client.get("/api/users", params={"country": "es"})
    assert [u["name"] for u in r.json()] == ["Edu Editor"]
    assert r.json()[0]["city"] == "Madrid"
    assert (await admin_client.get("/api/users", params={"country": "ESP"})).status_code == 422

    # empty values clear them
    await login(admin_client, "owner")
    r = await admin_client.patch("/api/auth/me", json={"city": " ", "country": ""})
    assert (r.json()["city"], r.json()["country"]) == (None, None)
    r = await admin_client.patch("/api/auth/me", json={"city": "Ponce", "country": "PR"})
    r = await admin_client.patch("/api/auth/me", json={"city": None, "country": None})
    assert (r.json()["city"], r.json()["country"]) == (None, None)


def test_frontend_countries_are_up_to_date():
    script = Path(__file__).resolve().parents[1] / "scripts" / "export_countries.py"
    spec = importlib.util.spec_from_file_location("export_countries", script)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    if not module.TARGET.exists():  # the backend alone, without the frontend checkout
        return
    assert module.TARGET.read_text(encoding="utf-8") == module.render(), (
        "run `uv run python scripts/export_countries.py`"
    )
