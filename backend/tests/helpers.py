"""Helpers shared by the API tests: a deal, a cast of users and logging in as one of them."""

from app.domino.tiles import all_tiles


def deal() -> list[list[list[int]]]:
    """South holds 0-0 .. 3-0, and so on: the first seven tiles each."""
    tiles = all_tiles()
    return [[list(t) for t in tiles[i * 7 : (i + 1) * 7]] for i in range(4)]


PEOPLE = {
    "owner": ("owner@example.com", "Olga Owner"),
    "editor": ("editor@example.com", "Edu Editor"),
    "viewer": ("viewer@example.com", "José Viewer"),
    "stranger": ("stranger@example.com", "Sam Stranger"),
}
PASSWORD = "secret-pass"


async def login(client, who: str) -> None:
    await client.post("/api/auth/logout")
    email = "admin@example.com" if who == "admin" else PEOPLE[who][0]
    password = "admin1234" if who == "admin" else PASSWORD
    r = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text


async def publish_video(client, video_id: str, back: str = "owner"):
    """Publish a video the way it is done: the game's owner (logged in) asks, an admin
    accepts. Logs in as ``back`` after; returns the admin's answer."""
    r = await client.post(f"/api/videos/{video_id}/publication")
    assert r.status_code == 200, r.text
    await login(client, "admin")
    r = await client.post(f"/api/admin/reviews/{video_id}", json={"accept": True})
    assert r.status_code == 200, r.text
    await login(client, back)
    return r
