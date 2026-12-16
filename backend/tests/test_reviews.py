"""Publishing a video goes through an admin's review; the owner is notified
(specs/access-policy.md)."""

import pytest

from tests.helpers import login, publish_video
from tests.test_publishing import jpeg, save_video

pytestmark = pytest.mark.usefixtures("media")


async def _request(client, vid: str):
    return await client.post(f"/api/videos/{vid}/publication")


async def _review(client, vid: str, accept: bool, reason: str | None = None):
    return await client.post(f"/api/admin/reviews/{vid}", json={"accept": accept, "reason": reason})


async def test_only_the_owner_requests_and_withdraws(admin_client, people):
    gid = people["game"]
    vid = await save_video(admin_client, gid, "Lesson")
    # publishing directly is refused: it is a request
    r = await admin_client.patch(f"/api/videos/{vid}", json={"audience": "public"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "videos.review_required"

    for who, code in (("editor", "games.owner_only"), ("viewer", "games.read_only")):
        await login(admin_client, who)
        r = await _request(admin_client, vid)
        assert r.status_code == 403 and r.json()["detail"]["code"] == code

    await login(admin_client, "owner")
    r = await _request(admin_client, vid)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["review"] == "pending" and body["audience"] == "private"
    assert body["can_withdraw"] and not body["can_publish"] and body["review_requested_at"]
    # asking again changes nothing
    assert (await _request(admin_client, vid)).json()["review_requested_at"] == (
        body["review_requested_at"]
    )
    # pending is still private: a stranger does not see it
    await login(admin_client, "stranger")
    assert (await admin_client.get(f"/api/videos/{vid}")).status_code == 404

    await login(admin_client, "editor")
    r = await admin_client.delete(f"/api/videos/{vid}/publication")
    assert r.status_code == 403
    await login(admin_client, "owner")
    r = await admin_client.delete(f"/api/videos/{vid}/publication")
    assert r.status_code == 200 and r.json()["review"] is None and r.json()["can_publish"]
    await login(admin_client, "admin")
    assert (await admin_client.get("/api/admin/reviews")).json() == []


async def test_admin_accepts_or_rejects_with_a_reason(admin_client, people):
    gid = people["game"]
    await login(admin_client, "editor")
    vid = await save_video(admin_client, gid, "Editor's take")
    await login(admin_client, "owner")
    other = await save_video(admin_client, gid, "Second")
    await _request(admin_client, vid)
    await _request(admin_client, other)

    # only admins review
    r = await admin_client.get("/api/admin/reviews")
    assert r.status_code == 403 and r.json()["detail"]["code"] == "auth.admin_only"
    assert (await _review(admin_client, vid, True)).status_code == 403

    await login(admin_client, "admin")
    pending = (await admin_client.get("/api/admin/reviews")).json()
    assert [v["id"] for v in pending] == [vid, other]  # oldest request first
    assert pending[0]["can_review"] and pending[0]["owner"]["name"] == "Edu Editor"
    r = await _review(admin_client, vid, False, "   ")
    assert r.status_code == 422 and r.json()["detail"]["code"] == "reviews.reason_required"
    r = await _review(admin_client, vid, False, "The sound is too low.")
    assert r.status_code == 200, r.text
    assert r.json()["review"] == "rejected" and r.json()["audience"] == "private"
    r = await _review(admin_client, vid, True)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "reviews.not_pending"
    r = await _review(admin_client, other, True)
    assert r.json()["audience"] == "public" and r.json()["review"] is None
    assert r.json()["published_at"]
    assert (await admin_client.get("/api/admin/reviews")).json() == []

    # the authors see the reason, a viewer does not
    for who in ("owner", "editor"):
        await login(admin_client, who)
        body = (await admin_client.get(f"/api/videos/{vid}")).json()
        assert body["review"] == "rejected" and body["review_reason"] == "The sound is too low."
    await login(admin_client, "viewer")
    body = (await admin_client.get(f"/api/videos/{vid}")).json()
    assert body["review"] is None and body["review_reason"] is None

    # the owner may ask again: the reason goes away
    await login(admin_client, "owner")
    r = await _request(admin_client, vid)
    assert r.json()["review"] == "pending" and r.json()["review_reason"] is None


async def test_the_owner_is_notified(admin_client, people):
    gid = people["game"]
    await login(admin_client, "editor")
    vid = await save_video(admin_client, gid, "Editor's take")
    await login(admin_client, "owner")
    other = await save_video(admin_client, gid, "Second")
    assert (await admin_client.get("/api/notifications")).json() == {"items": [], "unread": 0}
    await _request(admin_client, vid)
    await _request(admin_client, other)
    await login(admin_client, "admin")
    await _review(admin_client, vid, False, "Too dark.")
    await _review(admin_client, other, True)

    # the game's owner, not who saved it
    await login(admin_client, "editor")
    assert (await admin_client.get("/api/notifications")).json()["unread"] == 0
    await login(admin_client, "owner")
    body = (await admin_client.get("/api/notifications")).json()
    assert body["unread"] == 2
    accepted, rejected = body["items"]  # newest first
    assert accepted["kind"] == "video_accepted" and accepted["video_id"] == other
    assert accepted["data"] == {"title": "Second", "reason": None}
    assert rejected["kind"] == "video_rejected"
    assert rejected["data"] == {"title": "Editor's take", "reason": "Too dark."}

    r = await admin_client.post("/api/notifications/read", json={"ids": [rejected["id"]]})
    assert r.json()["unread"] == 1
    assert r.json()["items"][1]["read_at"] is not None
    # nobody else's are touched
    await login(admin_client, "editor")
    await admin_client.post("/api/notifications/read", json={})
    await login(admin_client, "owner")
    r = await admin_client.post("/api/notifications/read", json={})
    assert r.json()["unread"] == 0

    # a deleted video leaves its notification, with its title
    assert (await admin_client.delete(f"/api/videos/{other}")).status_code == 204
    items = (await admin_client.get("/api/notifications")).json()["items"]
    assert [n["data"]["title"] for n in items] == ["Second", "Editor's take"]


async def test_changing_a_published_video_sends_it_back_to_review(admin_client, people):
    gid = people["game"]
    vid = await save_video(admin_client, gid, "Lesson")
    await publish_video(admin_client, vid, back="editor")
    # the title is not reviewed
    r = await admin_client.patch(f"/api/videos/{vid}", json={"title": "Better title"})
    assert r.json()["audience"] == "public"
    # a new picture is
    r = await admin_client.put(
        f"/api/videos/{vid}/poster", content=jpeg(), headers={"content-type": "image/jpeg"}
    )
    assert r.status_code == 200, r.text
    assert r.json()["audience"] == "private" and r.json()["review"] == "pending"
    await login(admin_client, "stranger")
    assert (await admin_client.get(f"/api/videos/{vid}")).status_code == 404
    await login(admin_client, "admin")
    assert [v["id"] for v in (await admin_client.get("/api/admin/reviews")).json()] == [vid]


async def test_unpublishing_needs_no_review(admin_client, people):
    gid = people["game"]
    vid = await save_video(admin_client, gid, "Lesson")
    await publish_video(admin_client, vid)
    r = await admin_client.patch(f"/api/videos/{vid}", json={"audience": "private"})
    assert r.status_code == 200 and r.json()["audience"] == "private"
    assert r.json()["review"] is None and r.json()["can_publish"]
    r = await _request(admin_client, vid)
    assert r.json()["review"] == "pending"
    # an accepted video cannot be asked for again
    await login(admin_client, "admin")
    await _review(admin_client, vid, True)
    await login(admin_client, "owner")
    r = await _request(admin_client, vid)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "videos.already_public"
