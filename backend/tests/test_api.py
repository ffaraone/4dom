from tests.helpers import deal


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


async def test_visible_hands_saved_and_validated(admin_client):
    hidden = [True, False, True, False]
    r = await admin_client.post(
        "/api/games", json={"title": "V", "hands": deal(), "layout": {"visible_hands": hidden}}
    )
    assert r.status_code == 201
    gid = r.json()["id"]
    assert r.json()["layout"]["visible_hands"] == hidden
    # hiding hands is a display setting: the owner still gets every hand
    assert all(len(h) == 7 for h in r.json()["hands"])

    await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [3, 0]})
    r = await admin_client.patch(
        f"/api/games/{gid}", json={"layout": {"visible_hands": [False] * 4}}
    )
    assert r.status_code == 200
    r = await admin_client.get(f"/api/games/{gid}")
    assert r.json()["layout"]["visible_hands"] == [False] * 4

    for bad in ([True, False], [1, 0, 1, 0], "all", None):
        r = await admin_client.patch(f"/api/games/{gid}", json={"layout": {"visible_hands": bad}})
        assert r.status_code == 422, bad
    r = await admin_client.post(
        "/api/games", json={"title": "V", "layout": {"visible_hands": [True] * 3}}
    )
    assert r.status_code == 422


async def test_thinking_level_recorded_and_editable(admin_client):
    r = await admin_client.post("/api/games", json={"title": "T", "hands": deal()})
    gid = r.json()["id"]
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [3, 0], "thinking": "L"})
    assert r.status_code == 200, r.text
    assert r.json()["state"]["placed"][0]["thinking"] == "L"
    assert r.json()["moves"][0]["thinking"] == "L"
    # default is N
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [4, 3], "end": 0})
    assert r.json()["moves"][1]["thinking"] == "N"
    # invalid level
    r = await admin_client.post(
        f"/api/games/{gid}/moves", json={"tile": [4, 4], "end": 0, "thinking": "X"}
    )
    assert r.status_code == 422
    # edit afterwards
    r = await admin_client.patch(f"/api/games/{gid}/moves/2", json={"thinking": "M"})
    assert r.status_code == 200
    assert r.json()["state"]["placed"][1]["thinking"] == "M"
    assert (
        await admin_client.patch(f"/api/games/{gid}/moves/9", json={"thinking": "M"})
    ).status_code == 404


async def test_no_thinking_time_on_a_forced_move(admin_client):
    r = await admin_client.post("/api/games", json={"title": "F", "hands": deal()})
    gid = r.json()["id"]
    for move in ({"tile": [3, 0]}, {"tile": [3, 1], "end": 0}, {"tile": [5, 0], "end": 1}):
        assert (await admin_client.post(f"/api/games/{gid}/moves", json=move)).status_code == 200
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [6, 1], "end": 0})
    # south has nothing that fits: the pass is the only move
    assert r.json()["state"]["forced"] is True
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"thinking": "M"})
    assert r.status_code == 422
    assert r.json()["detail"]["code"] == "games.forced_thinking"
    assert r.json()["detail"]["params"] == {"move": 5}
    r = await admin_client.post(f"/api/games/{gid}/moves", json={})
    assert r.status_code == 200
    assert r.json()["state"]["forced_moves"] == [4]
    # nor afterwards; a move with a choice still takes one
    r = await admin_client.patch(f"/api/games/{gid}/moves/5", json={"thinking": "S"})
    assert r.status_code == 422
    assert (
        await admin_client.patch(f"/api/games/{gid}/moves/2", json={"thinking": "S"})
    ).status_code == 200


async def test_username_login_and_owner_only_account_creation(admin_client):
    # the bootstrap admin is the owner and creates an admin with a username
    r = await admin_client.post(
        "/api/admin/users",
        json={
            "email": "second@example.com",
            "username": "Second.Admin",
            "name": "Second",
            "role": "admin",
            "password": "second-pass",
        },
    )
    assert r.status_code == 201, r.text
    assert r.json()["username"] == "second.admin"
    assert r.json()["is_owner"] is False
    second_id = r.json()["id"]
    me = (await admin_client.get("/api/auth/me")).json()
    assert me["is_owner"] is True

    # usernames are unique and validated
    r = await admin_client.post(
        "/api/admin/users",
        json={"email": "x@example.com", "username": "second.admin", "name": "x"},
    )
    assert r.status_code == 409
    r = await admin_client.post(
        "/api/admin/users", json={"email": "y@example.com", "username": "a b", "name": "y"}
    )
    assert r.status_code == 422

    # login with the username instead of the e-mail
    await admin_client.post("/api/auth/logout")
    r = await admin_client.post(
        "/api/auth/login", json={"identifier": "SECOND.ADMIN", "password": "second-pass"}
    )
    assert r.status_code == 200, r.text
    assert r.json()["id"] == second_id
    r = await admin_client.post(
        "/api/auth/login", json={"username": "second.admin", "password": "wrong"}
    )
    assert r.status_code == 401

    # a second admin can see accounts but cannot add, promote or delete them
    assert (await admin_client.get("/api/admin/users")).status_code == 200
    r = await admin_client.post(
        "/api/admin/users", json={"email": "third@example.com", "name": "Third"}
    )
    assert r.status_code == 403
    users = (await admin_client.get("/api/admin/users")).json()
    owner = next(u for u in users if u["is_owner"])
    assert (await admin_client.delete(f"/api/admin/users/{owner['id']}")).status_code == 403
    r = await admin_client.patch(f"/api/admin/users/{owner['id']}", json={"role": "user"})
    assert r.status_code == 403
    # but can still fix their own name
    r = await admin_client.patch(f"/api/admin/users/{second_id}", json={"name": "Second A."})
    assert r.status_code == 200


async def test_errors_have_code_message_and_params(admin_client):
    r = await admin_client.get("/api/games/00000000-0000-0000-0000-000000000000")
    assert r.status_code == 404
    assert r.json()["detail"] == {
        "code": "games.not_found",
        "message": "game not found",
        "params": {},
    }

    gid = (await admin_client.post("/api/games", json={"title": "E", "hands": deal()})).json()["id"]
    await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [3, 0]})
    # east does not hold the 6-6
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [6, 6], "end": 0})
    assert r.status_code == 422
    detail = r.json()["detail"]
    assert detail["code"] == "domino.not_held"
    assert detail["params"] == {"seat": 1, "tile": [6, 6], "move": 2}
    assert detail["message"] == "move 2: east does not hold 6-6"

    r = await admin_client.patch(f"/api/games/{gid}", json={"first_seat": 2})
    assert r.status_code == 409
    assert r.json()["detail"]["code"] == "games.locked"


async def test_incomplete_setup_reports_error_code(admin_client):
    r = await admin_client.post("/api/games", json={"title": "Draft"})
    body = r.json()
    assert body["state_error_code"] == "domino.hand_size"
    assert body["state_error_params"] == {"seat": 0, "expected": 7, "actual": 0}


async def test_user_language(admin_client):
    r = await admin_client.get("/api/auth/me")
    assert r.json()["language"] is None

    r = await admin_client.patch("/api/auth/me", json={"language": "es-ES"})
    assert r.status_code == 200, r.text
    assert r.json()["language"] == "es-ES"
    assert (await admin_client.get("/api/auth/me")).json()["language"] == "es-ES"

    # unsupported languages are refused
    assert (await admin_client.patch("/api/auth/me", json={"language": "fr"})).status_code == 422
    # an empty body changes nothing; null goes back to following the browser
    assert (await admin_client.patch("/api/auth/me", json={})).json()["language"] == "es-ES"
    r = await admin_client.patch("/api/auth/me", json={"language": None})
    assert r.json()["language"] is None

    # admins can set it on accounts they create
    r = await admin_client.post(
        "/api/admin/users",
        json={"email": "lang@example.com", "name": "Lang", "language": "es-ES"},
    )
    assert r.status_code == 201, r.text
    assert r.json()["language"] == "es-ES"


async def test_language_requires_login(client):
    r = await client.patch("/api/auth/me", json={"language": "en"})
    assert r.status_code == 401
    assert r.json()["detail"]["code"] == "auth.not_authenticated"


REPLAY = {
    "durations": {"N": 0.5, "S": 1.5, "M": 3, "L": 10},
    "uniform": True,
    "move_time": 1.2,
    "speed": 1.5,
}


async def test_user_replay_settings(admin_client):
    r = await admin_client.get("/api/auth/me")
    assert r.json()["replay"] is None

    r = await admin_client.patch("/api/auth/me", json={"replay": REPLAY})
    assert r.status_code == 200, r.text
    assert r.json()["replay"] == REPLAY
    assert (await admin_client.get("/api/auth/me")).json()["replay"] == REPLAY

    # changing the language leaves the replay settings alone, and the other way round
    r = await admin_client.patch("/api/auth/me", json={"language": "es-ES"})
    assert r.json()["replay"] == REPLAY
    r = await admin_client.patch("/api/auth/me", json={"replay": {**REPLAY, "speed": 4}})
    assert r.json()["language"] == "es-ES"
    assert r.json()["replay"]["speed"] == 4

    bad = [
        {**REPLAY, "durations": {"N": 1, "S": 2, "M": 4}},  # a level is missing
        {**REPLAY, "durations": {**REPLAY["durations"], "L": -1}},
        {**REPLAY, "durations": {**REPLAY["durations"], "L": 31}},
        {**REPLAY, "durations": {**REPLAY["durations"], "X": 1}},
        {**REPLAY, "move_time": 0.1},
        {**REPLAY, "move_time": 3.5},
        {**REPLAY, "speed": 3},
        {**REPLAY, "colour": "red"},
    ]
    for payload in bad:
        r = await admin_client.patch("/api/auth/me", json={"replay": payload})
        assert r.status_code == 422, payload

    # missing keys take the defaults; null goes back to the defaults
    r = await admin_client.patch("/api/auth/me", json={"replay": {"speed": 2}})
    assert r.json()["replay"] == {
        "durations": {"N": 1, "S": 2, "M": 4, "L": 8},
        "uniform": False,
        "move_time": 0.6,
        "speed": 2,
    }
    r = await admin_client.patch("/api/auth/me", json={"replay": None})
    assert r.json()["replay"] is None


VIDEO = {
    "orientation": "portrait",
    "title_card": False,
    "end_card": True,
    "captions": True,
    "countdown": False,
    "pip_shape": "circle",
    "pip_size": "l",
    "pip_corner": "tl",
    "camera": False,
    "pause_mark": False,
}


async def test_user_video_settings(admin_client):
    r = await admin_client.get("/api/auth/me")
    assert r.json()["video"] is None

    r = await admin_client.patch("/api/auth/me", json={"video": VIDEO})
    assert r.status_code == 200, r.text
    assert r.json()["video"] == VIDEO
    assert (await admin_client.get("/api/auth/me")).json()["video"] == VIDEO

    # the replay settings and the video settings are saved apart
    r = await admin_client.patch("/api/auth/me", json={"replay": REPLAY})
    assert r.json()["video"] == VIDEO
    r = await admin_client.patch("/api/auth/me", json={"video": {**VIDEO, "captions": False}})
    assert r.json()["replay"] == REPLAY
    assert r.json()["video"]["captions"] is False

    bad = [
        {**VIDEO, "orientation": "square"},
        {**VIDEO, "pip_corner": "middle"},
        {**VIDEO, "pip_size": "xl"},
        {**VIDEO, "pip_shape": "star"},
        {**VIDEO, "fps": 60},
        {**VIDEO, "pause_mark": "maybe"},
    ]
    for payload in bad:
        r = await admin_client.patch("/api/auth/me", json={"video": payload})
        assert r.status_code == 422, payload

    # missing keys take the defaults; null goes back to the defaults
    r = await admin_client.patch("/api/auth/me", json={"video": {"orientation": "portrait"}})
    assert r.json()["video"] == {
        "orientation": "portrait",
        "title_card": True,
        "end_card": True,
        "captions": False,
        "countdown": True,
        "pip_shape": "rect",
        "pip_size": "m",
        "pip_corner": "br",
        "camera": True,
        "pause_mark": True,
    }
    r = await admin_client.patch("/api/auth/me", json={"video": None})
    assert r.json()["video"] is None


async def test_auto_pass_and_undo_together(admin_client):
    r = await admin_client.post("/api/games", json={"title": "A", "hands": deal()})
    gid = r.json()["id"]
    url = f"/api/games/{gid}/moves"
    for move in ({"tile": [3, 0]}, {"tile": [3, 1], "end": 0}, {"tile": [5, 0], "end": 1}):
        assert (await admin_client.post(url, json={**move, "auto_pass": True})).status_code == 200
    # west plays 6-1: south and east hold nothing that fits and pass at once
    r = await admin_client.post(url, json={"tile": [6, 1], "end": 0, "auto_pass": True})
    assert r.status_code == 200
    body = r.json()
    assert [m["tile"] for m in body["moves"][4:]] == [None, None]
    assert body["state"]["current_seat"] == 2
    assert body["state"]["forced_moves"] == [4, 5]
    # undo takes back the passes with the move that caused them
    r = await admin_client.delete(f"{url}/last", params={"auto_pass": True})
    assert len(r.json()["moves"]) == 3
    assert r.json()["state"]["current_seat"] == 3
    # without auto_pass, one move at a time
    await admin_client.post(url, json={"tile": [6, 1], "end": 0, "auto_pass": True})
    r = await admin_client.delete(f"{url}/last")
    assert len(r.json()["moves"]) == 5


async def test_undo_takes_back_the_automatic_plays(admin_client):
    # east and north each have a single possible move after south opens
    hands = [[[6, 6], [0, 0]], [[6, 5], [1, 0]], [[5, 5], [2, 2]], [[3, 3]]]
    r = await admin_client.post(
        "/api/games",
        json={"title": "F", "hands": hands, "rules": {"require_full_hands": False}},
    )
    gid = r.json()["id"]
    url = f"/api/games/{gid}/moves"
    r = await admin_client.post(url, json={"tile": [6, 6]})
    assert r.json()["state"]["forced"] is True
    r = await admin_client.post(url, json={"tile": [6, 5], "end": 1})
    assert r.status_code == 200, r.text
    r = await admin_client.post(url, json={"tile": [5, 5], "end": 1})
    assert r.status_code == 200, r.text
    assert r.json()["state"]["forced_moves"][:2] == [1, 2]
    # without auto_play, a single move goes
    r = await admin_client.delete(f"{url}/last", params={"auto_pass": True})
    assert len(r.json()["moves"]) == 2
    await admin_client.post(url, json={"tile": [5, 5], "end": 1})
    # with it, the forced plays go with the move that led to them
    r = await admin_client.delete(f"{url}/last", params={"auto_pass": True, "auto_play": True})
    assert r.json()["moves"] == []


async def test_closed_game_shows_the_result_at_once(admin_client):
    hands = [[[1, 1], [6, 6]], [[5, 5]], [[4, 4], [2, 2]], [[3, 3]]]
    r = await admin_client.post(
        "/api/games",
        json={"title": "C", "hands": hands, "rules": {"require_full_hands": False}},
    )
    gid = r.json()["id"]
    r = await admin_client.post(f"/api/games/{gid}/moves", json={"tile": [1, 1]})
    state = r.json()["state"]
    assert state["status"] == "finished"
    assert state["result"]["kind"] == "blocked"
    assert state["result"]["winner_pair"] == 1
    r = await admin_client.post(f"/api/games/{gid}/moves", json={})
    assert r.status_code == 422
    assert r.json()["detail"]["code"] == "domino.finished"
