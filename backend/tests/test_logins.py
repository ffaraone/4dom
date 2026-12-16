"""Login tracking (specs/access-policy.md): the last login's time, address and place, for
admins only. The place comes from a local GeoIP database, faked here."""

from pathlib import Path

import pytest
from starlette.requests import Request

from app.core import geoip
from app.core.config import get_settings
from tests.helpers import PASSWORD, login

ADMIN = {"email": "admin@example.com", "password": "admin1234"}
FIELDS = ("last_login_at", "last_login_ip", "last_login_country")


class FakeReader:
    def get(self, ip: str):
        if ip == "81.2.69.160":
            return {
                "country": {"iso_code": "gb"},
                "subdivisions": [{"names": {"en": "England", "es": "Inglaterra"}}],
                "city": {"names": {"en": "London"}},
            }
        return None


@pytest.fixture
def geo(monkeypatch, tmp_path: Path):
    db = tmp_path / "city.mmdb"
    db.write_bytes(b"fake")
    monkeypatch.setattr(get_settings(), "geoip_db", db)
    monkeypatch.setattr(geoip, "_reader", lambda path: FakeReader())


def _request(peer: str, *forwarded: str) -> Request:
    headers = [(b"x-forwarded-for", f.encode()) for f in forwarded]
    return Request({"type": "http", "headers": headers, "client": (peer, 1234)})


def test_forwarded_for_is_believed_only_from_our_proxies():
    assert geoip.client_ip(_request("81.2.69.160")) == "81.2.69.160"
    # someone on the internet cannot pretend to be elsewhere
    assert geoip.client_ip(_request("81.2.69.160", "8.8.8.8")) == "81.2.69.160"
    # behind our proxy: the first untrusted hop from the right
    assert geoip.client_ip(_request("127.0.0.1", "8.8.8.8, 81.2.69.160")) == "81.2.69.160"
    assert geoip.client_ip(_request("172.18.0.3", "81.2.69.160", "10.0.0.2")) == "81.2.69.160"
    # a client on the local network
    assert geoip.client_ip(_request("127.0.0.1", "192.168.1.20")) == "192.168.1.20"
    assert geoip.client_ip(_request("127.0.0.1")) == "127.0.0.1"
    # garbage stops the walk at the last good address
    assert geoip.client_ip(_request("127.0.0.1", "nonsense, 10.0.0.2")) == "10.0.0.2"
    assert geoip.client_ip(_request("::ffff:81.2.69.160")) == "81.2.69.160"


@pytest.mark.usefixtures("geo")
def test_places_come_from_the_local_database():
    place = geoip.locate("81.2.69.160")
    assert (place.country, place.region, place.city) == ("GB", "England", "London")
    assert geoip.locate("8.8.8.8") == geoip.Place()
    # private and broken addresses are not looked up
    assert geoip.locate("192.168.1.20") == geoip.Place()
    assert geoip.locate("nonsense") == geoip.Place()
    assert geoip.locate(None) == geoip.Place()


def test_no_database_no_place(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(get_settings(), "geoip_db", tmp_path / "missing.mmdb")
    assert geoip.locate("81.2.69.160") == geoip.Place()
    monkeypatch.setattr(get_settings(), "geoip_db", None)
    assert geoip.locate("81.2.69.160") == geoip.Place()


@pytest.mark.usefixtures("geo")
async def test_the_last_login_is_kept_for_admins_only(admin_client, people):
    await login(admin_client, "owner")
    me = (await admin_client.get("/api/auth/me")).json()
    # never shown to the user themselves, nor on their profile
    assert not set(FIELDS) & set(me)
    await login(admin_client, "stranger")
    profile = (await admin_client.get(f"/api/users/{people['owner']}")).json()
    assert not set(FIELDS) & set(profile)

    # a second login, from London through our proxy: only the last one is kept
    await admin_client.post("/api/auth/logout")
    r = await admin_client.post(
        "/api/auth/login",
        json={"email": me["email"], "password": PASSWORD},
        headers={"X-Forwarded-For": "81.2.69.160"},
    )
    assert r.status_code == 200, r.text
    assert not set(FIELDS) & set(r.json())

    await admin_client.post("/api/auth/logout")
    assert (await admin_client.post("/api/auth/login", json=ADMIN)).is_success
    users = {u["id"]: u for u in (await admin_client.get("/api/admin/users")).json()}
    owner = users[people["owner"]]
    assert owner["last_login_ip"] == "81.2.69.160"
    assert (owner["last_login_country"], owner["last_login_region"]) == ("GB", "England")
    assert owner["last_login_city"] == "London"
    assert owner["last_login_at"] is not None
    # the admin's own login, from the test client's loopback address: no place
    admin = next(u for u in users.values() if u["email"] == ADMIN["email"])
    assert admin["last_login_ip"] == "127.0.0.1" and admin["last_login_country"] is None
    # someone who never logged in
    assert users[people["viewer"]]["last_login_at"] is None


async def test_a_failed_login_is_not_recorded(admin_client, people):
    await admin_client.post("/api/auth/logout")
    r = await admin_client.post(
        "/api/auth/login", json={"email": "viewer@example.com", "password": "wrong"}
    )
    assert r.status_code == 401
    assert (await admin_client.post("/api/auth/login", json=ADMIN)).is_success
    users = {u["id"]: u for u in (await admin_client.get("/api/admin/users")).json()}
    assert users[people["viewer"]]["last_login_at"] is None
