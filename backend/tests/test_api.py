from app.domino.tiles import all_tiles


def deal():
    tiles = all_tiles()
    return [[list(t) for t in tiles[i * 7 : (i + 1) * 7]] for i in range(4)]


async def test_health(client):
    r = await client.get("/api/health")
    assert r.status_code == 200


async def test_requires_auth(client):
    assert (await client.get("/api/games")).status_code == 401
    assert (await client.get("/api/auth/me")).status_code == 401


async def test_login_and_me(admin_client):
    r = await admin_client.get("/api/auth/me")
    assert r.status_code == 200
    assert r.json()["role"] == "admin"


async def test_backoffice_creates_user_and_social_only_accounts(admin_client):
    r = await admin_client.post(
        "/api/admin/users", json={"email": "Author@Example.com", "name": "Author"}
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["email"] == "author@example.com"
    assert body["has_password"] is False

    # duplicate
    r = await admin_client.post(
        "/api/admin/users", json={"email": "author@example.com", "name": "x"}
    )
    assert r.status_code == 409

    # set a password and log in as that user
    r = await admin_client.patch(f"/api/admin/users/{body['id']}", json={"password": "secret-pass"})
    assert r.status_code == 200
    await admin_client.post("/api/auth/logout")
    r = await admin_client.post(
        "/api/auth/login", json={"email": "author@example.com", "password": "secret-pass"}
    )
    assert r.status_code == 200
    assert (await admin_client.get("/api/admin/users")).status_code == 403


async def test_game_lifecycle(admin_client):
    r = await admin_client.post(
        "/api/games",
        json={
            "title": "Example 1",
            "hands": deal(),
            "first_seat": 0,
            "players": ["A", "B", "C", "D"],
        },
    )
    assert r.status_code == 201, r.text
    game = r.json()
    assert game["state"]["status"] == "playing"
    assert game["state"]["current_seat"] == 0
    gid = game["id"]

    # open with 3-0 (south holds 0-0 .. 3-0), accepts string tiles too
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": "0-3"})
    assert r.status_code == 200, r.text
    state = r.json()["state"]
    assert state["ends"] == [3, 0]
    assert state["placed"][0]["outer"] == 3

    # illegal tile
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [4, 1], "end": 0})
    assert r.status_code == 422

    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [4, 3], "end": 0})
    assert r.status_code == 200
    assert r.json()["state"]["ends"] == [4, 0]

    # setup is frozen while moves exist
    r = await admin_client.patch(f"/api/games/{gid}", json={"first_seat": 1})
    assert r.status_code == 409

    r = await admin_client.delete(f"/api/games/{gid}/moves/last")
    assert r.status_code == 200 and len(r.json()["moves"]) == 1

    r = await admin_client.post(f"/api/games/{gid}/moves/reset")
    assert r.status_code == 200 and r.json()["moves"] == []

    r = await admin_client.get("/api/games")
    assert r.status_code == 200 and r.json()[0]["title"] == "Example 1"

    assert (await admin_client.delete(f"/api/games/{gid}")).status_code == 204
    assert (await admin_client.get(f"/api/games/{gid}")).status_code == 404


async def test_incomplete_setup_reports_error(admin_client):
    r = await admin_client.post("/api/games", json={"title": "Draft"})
    assert r.status_code == 201
    assert r.json()["state"] is None
    assert "must hold 7 tiles" in r.json()["state_error"]


async def test_layout_can_change_after_moves(admin_client):
    r = await admin_client.post("/api/games", json={"title": "L", "hands": deal()})
    gid = r.json()["id"]
    await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [3, 0]})
    r = await admin_client.patch(
        f"/api/games/{gid}", json={"layout": {"table": {"w": 20, "h": 12}}}
    )
    assert r.status_code == 200
    assert r.json()["layout"]["table"] == {"w": 20, "h": 12}
