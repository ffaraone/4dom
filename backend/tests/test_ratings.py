"""Co-authors (every editor, specs/access-policy.md) and star ratings (F8.26–F8.30)."""

import pytest

from tests.helpers import PASSWORD, deal, login
from tests.test_videos import upload


async def as_user(client, email: str) -> None:
    await client.post("/api/auth/logout")
    r = await client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text


async def raters(client, n: int) -> list[str]:
    """``n`` more users (as the admin); returns their e-mails. Logs out."""
    await login(client, "admin")
    emails = []
    for i in range(n):
        email = f"rater{i}@example.com"
        r = await client.post(
            "/api/admin/users", json={"email": email, "name": f"Rater {i}", "password": PASSWORD}
        )
        assert r.status_code == 201, r.text
        emails.append(email)
    return emails


async def new_game(client, title: str, public: bool = True) -> str:
    r = await client.post("/api/games", json={"title": title, "hands": deal()})
    gid = r.json()["id"]
    if public:
        await client.patch(f"/api/games/{gid}", json={"audience": "public"})
    return gid


async def rate(client, gid: str, stars: int, kind: str = "games"):
    return await client.put(f"/api/{kind}/{gid}/rating", json={"stars": stars})


async def test_editors_are_co_authors(admin_client, people):
    gid, share = people["game"], f"/api/games/{people['game']}/shares"
    game = (await admin_client.get(f"/api/games/{gid}")).json()
    assert [a["name"] for a in game["authors"]] == ["Olga Owner", "Edu Editor"]
    [summary] = (await admin_client.get("/api/games")).json()
    assert [a["name"] for a in summary["authors"]] == ["Olga Owner", "Edu Editor"]
    # there is no separate flag to set
    r = await admin_client.put(
        f"{share}/{people['viewer']}", json={"permission": "edit", "co_author": False}
    )
    assert r.status_code == 422
    # a view share is not an author
    r = await admin_client.put(f"{share}/{people['editor']}", json={"permission": "view"})
    assert r.status_code == 200 and "co_author" not in r.json()
    game = (await admin_client.get(f"/api/games/{gid}")).json()
    assert [a["name"] for a in game["authors"]] == ["Olga Owner"]

    # an editor who leaves is no longer one
    await admin_client.put(f"{share}/{people['editor']}", json={"permission": "edit"})
    await login(admin_client, "editor")
    assert (await admin_client.delete(f"{share}/{people['editor']}")).status_code == 204
    await login(admin_client, "owner")
    game = (await admin_client.get(f"/api/games/{gid}")).json()
    assert [a["name"] for a in game["authors"]] == ["Olga Owner"]


async def test_who_may_rate_a_game(admin_client, people):
    gid = people["game"]
    game = (await admin_client.get(f"/api/games/{gid}")).json()
    assert game["rating"] == {"average": None, "count": 0, "mine": None, "can_rate": False}

    # a private game cannot be rated, even by someone it is shared with
    await login(admin_client, "viewer")
    r = await rate(admin_client, gid, 4)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "ratings.not_public"

    await login(admin_client, "owner")
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "public"})
    for who in ("owner", "editor"):
        await login(admin_client, who)
        assert not (await admin_client.get(f"/api/games/{gid}")).json()["rating"]["can_rate"]
        r = await rate(admin_client, gid, 5)
        assert r.status_code == 403 and r.json()["detail"]["code"] == "ratings.own_content"

    await login(admin_client, "viewer")
    assert (await admin_client.get(f"/api/games/{gid}")).json()["rating"]["can_rate"]
    for stars in (0, 6):
        assert (await rate(admin_client, gid, stars)).status_code == 422
    r = await rate(admin_client, gid, 3)
    assert r.status_code == 200, r.text
    assert r.json()["rating"] == {"average": 3.0, "count": 1, "mine": 3, "can_rate": True}
    r = await rate(admin_client, gid, 5)  # changed, not added
    assert r.json()["rating"]["count"] == 1 and r.json()["rating"]["mine"] == 5

    await login(admin_client, "stranger")
    r = await rate(admin_client, gid, 2)
    assert r.json()["rating"] == {"average": 3.5, "count": 2, "mine": 2, "can_rate": True}
    await login(admin_client, "admin")
    r = await rate(admin_client, gid, 4)
    assert r.json()["rating"]["count"] == 3

    await login(admin_client, "stranger")
    r = await admin_client.delete(f"/api/games/{gid}/rating")
    assert r.json()["rating"] == {"average": 4.5, "count": 2, "mine": None, "can_rate": True}
    assert (await admin_client.delete(f"/api/games/{gid}/rating")).status_code == 200


@pytest.mark.usefixtures("media")
async def test_becoming_an_editor_removes_their_ratings(admin_client, people):
    gid, share = people["game"], f"/api/games/{people['game']}/shares"
    video = (await upload(admin_client, gid)).json()["id"]
    await admin_client.patch(f"/api/videos/{video}", json={"audience": "public"})
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "public"})
    await admin_client.put(f"{share}/{people['editor']}", json={"permission": "view"})
    await login(admin_client, "editor")
    assert (await rate(admin_client, gid, 5)).status_code == 200
    assert (await rate(admin_client, video, 4, "videos")).status_code == 200
    await login(admin_client, "owner")
    await admin_client.put(f"{share}/{people['editor']}", json={"permission": "edit"})
    assert (await admin_client.get(f"/api/games/{gid}")).json()["rating"]["count"] == 0
    assert (await admin_client.get(f"/api/videos/{video}")).json()["rating"]["count"] == 0
    # no longer an editor: they may rate again
    await admin_client.put(f"{share}/{people['editor']}", json={"permission": "view"})
    await login(admin_client, "editor")
    assert (await rate(admin_client, gid, 4)).status_code == 200
    assert (await rate(admin_client, video, 4, "videos")).status_code == 200


async def test_unpublishing_hides_ratings(admin_client, people):
    gid = people["game"]
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "public"})
    await login(admin_client, "viewer")
    await rate(admin_client, gid, 4)
    await login(admin_client, "owner")
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "private"})
    # the author and admins still see them; others do not, and cannot rate
    assert (await admin_client.get(f"/api/games/{gid}")).json()["rating"]["count"] == 1
    await login(admin_client, "viewer")
    rating = (await admin_client.get(f"/api/games/{gid}")).json()["rating"]
    assert rating == {"average": None, "count": 0, "mine": 4, "can_rate": False}
    assert (await rate(admin_client, gid, 5)).status_code == 409
    await login(admin_client, "admin")
    assert (await admin_client.get(f"/api/games/{gid}")).json()["rating"]["count"] == 1
    # back when it is published again
    await login(admin_client, "owner")
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "public"})
    await login(admin_client, "viewer")
    assert (await admin_client.get(f"/api/games/{gid}")).json()["rating"]["average"] == 4.0


@pytest.mark.usefixtures("media")
async def test_user_rating_pools_games_and_videos(admin_client, people):
    gid = people["game"]
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "public"})
    private = await new_game(admin_client, "Not published", public=False)
    await login(admin_client, "editor")
    video = (await upload(admin_client, gid)).json()["id"]
    await login(admin_client, "owner")
    await admin_client.patch(f"/api/videos/{video}", json={"audience": "public"})
    # the video's authors are its game's: the owner and the editor, whoever saved it
    for who in ("owner", "editor"):
        await login(admin_client, who)
        r = await rate(admin_client, video, 5, "videos")
        assert r.status_code == 403 and r.json()["detail"]["code"] == "ratings.own_content"

    for who, game_stars, video_stars in (("viewer", 4, 2), ("stranger", 5, 3)):
        await login(admin_client, who)
        assert (await rate(admin_client, gid, game_stars)).status_code == 200
        r = await rate(admin_client, video, video_stars, "videos")
        assert r.json()["rating"]["mine"] == video_stars and r.json()["rating"]["can_rate"]

    # both authors get the game's ratings (4, 5) and the video's (2, 3), in full; the private
    # game counts for nobody
    users = {u["name"]: u["rating"] for u in (await admin_client.get("/api/users")).json()}
    assert users["Olga Owner"] == {"average": 3.5, "count": 4}
    assert users["Edu Editor"] == {"average": 3.5, "count": 4}
    assert users["José Viewer"] == {"average": None, "count": 0}
    profile = (await admin_client.get(f"/api/users/{people['editor']}")).json()
    assert profile["rating"] == {"average": 3.5, "count": 4}
    # co-authored games and their videos are on the editor's profile
    assert profile["published_games"] == 1 and profile["published_videos"] == 1
    r = await admin_client.get("/api/explore/games", params={"owner": people["editor"]})
    assert [g["id"] for g in r.json()] == [gid]
    assert private not in [g["id"] for g in (await admin_client.get("/api/explore/games")).json()]

    # unpublishing the game takes its ratings out of both authors' ratings; the video stays
    await login(admin_client, "owner")
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "private"})
    users = {u["name"]: u["rating"] for u in (await admin_client.get("/api/users")).json()}
    assert users["Olga Owner"] == {"average": 2.5, "count": 2}
    assert users["Edu Editor"] == {"average": 2.5, "count": 2}


async def test_best_rated_order(admin_client, people):
    emails = await raters(admin_client, 6)
    await login(admin_client, "owner")
    one_vote = await new_game(admin_client, "One perfect vote")
    many = await new_game(admin_client, "Many good votes")
    await new_game(admin_client, "Nobody rated")
    low = await new_game(admin_client, "Low")
    await as_user(admin_client, emails[0])
    await rate(admin_client, one_vote, 5)
    for email, stars in zip(emails, (5, 5, 4, 5, 5, 5), strict=True):
        await as_user(admin_client, email)
        await rate(admin_client, many, stars)
    for email in emails[:3]:
        await as_user(admin_client, email)
        await rate(admin_client, low, 2)

    def titles(r):
        return [g["title"] for g in r.json() if g["title"] != "Shared hand"]

    r = await admin_client.get("/api/explore/games", params={"sort": "rating"})
    assert titles(r) == ["Many good votes", "One perfect vote", "Low", "Nobody rated"]
    # the averages shown stay plain averages
    shown = {g["title"]: g["rating"]["average"] for g in r.json()}
    assert shown["One perfect vote"] == 5.0 and shown["Many good votes"] == 4.83
    r = await admin_client.get("/api/explore/games")
    assert titles(r)[0] == "Low"  # newest first by default
    assert (await admin_client.get("/api/explore/games", params={"sort": "x"})).status_code == 422


async def test_deleting_removes_ratings(admin_client, people):
    gid = people["game"]
    await admin_client.patch(f"/api/games/{gid}", json={"audience": "public"})
    other = await new_game(admin_client, "Other")
    for who in ("viewer", "stranger"):
        await login(admin_client, who)
        await rate(admin_client, gid, 5)
        await rate(admin_client, other, 1)
    await login(admin_client, "admin")
    assert (await admin_client.delete(f"/api/admin/users/{people['stranger']}")).status_code == 204
    owner = (await admin_client.get(f"/api/users/{people['owner']}")).json()
    assert owner["rating"] == {"average": 3.0, "count": 2}
    await login(admin_client, "owner")
    assert (await admin_client.delete(f"/api/games/{other}")).status_code == 204
    owner = (await admin_client.get(f"/api/users/{people['owner']}")).json()
    assert owner["rating"] == {"average": 5.0, "count": 1}
