import os

# sqlite in memory by default; `FOURDOM_TEST_DATABASE_URL` points the suite at a real
# PostgreSQL (the `app_test` compose service uses the throw-away `test_db`)
TEST_DATABASE_URL = os.environ.get("FOURDOM_TEST_DATABASE_URL", "sqlite+aiosqlite:///:memory:")
os.environ["FOURDOM_DATABASE_URL"] = TEST_DATABASE_URL
# forced, not defaulted: `make test` loads the real .env, and the fixtures log in with these
os.environ["FOURDOM_ADMIN_EMAIL"] = "admin@example.com"
os.environ["FOURDOM_ADMIN_PASSWORD"] = "admin1234"
os.environ["FOURDOM_COOKIE_SECURE"] = "false"  # the test client talks plain http
os.environ["FOURDOM_GEOIP_DB"] = ""  # no places, even with `make geoip` done; see test_logins
os.environ["FOURDOM_SECRET_KEY"] = "test-secret-key-that-is-long-enough-for-hs256"

import pytest  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402
from sqlalchemy.pool import NullPool, StaticPool  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.db import session as session_module  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app.main import app  # noqa: E402
from tests.helpers import PASSWORD, PEOPLE, deal, login  # noqa: E402


@pytest.fixture
async def client():
    if TEST_DATABASE_URL.startswith("sqlite"):
        engine = create_async_engine(
            TEST_DATABASE_URL,
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
    else:
        # a fresh connection per session: nothing is shared between tests
        engine = create_async_engine(TEST_DATABASE_URL, poolclass=NullPool)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, expire_on_commit=False)

    async def override_db():
        async with maker() as s:
            yield s

    app.dependency_overrides[get_db] = override_db
    # the lifespan bootstrap uses the module-level SessionLocal
    session_module.SessionLocal = maker  # type: ignore[assignment]

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        from app.bootstrap import ensure_bootstrap_admin

        async with maker() as s:
            await ensure_bootstrap_admin(s)
        yield c
    app.dependency_overrides.clear()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest.fixture
async def admin_client(client):
    r = await client.post(
        "/api/auth/login", json={"email": "admin@example.com", "password": "admin1234"}
    )
    assert r.status_code == 200, r.text
    return client


@pytest.fixture
def media(tmp_path):
    """Saved files go to a temporary directory; the video limits are restored after."""
    settings = get_settings()
    saved = settings.media_dir, settings.video_max_mb, settings.video_quota_mb
    settings.media_dir = tmp_path
    yield tmp_path
    settings.media_dir, settings.video_max_mb, settings.video_quota_mb = saved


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
