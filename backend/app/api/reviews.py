"""Publication requests of videos, reviewed by admins (specs/access-policy.md).

The game's owner asks (``POST /videos/{id}/publication``); an admin accepts (the video becomes
public) or rejects it with a reason. Either way the game's owner is notified. Games are never
reviewed.
"""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, status
from sqlalchemy import select

from app.api.deps import DB, CurrentAdmin
from app.api.videos import video_out
from app.core.access import Access, get_video, video_access
from app.core.errors import ApiError
from app.core.notifications import notify
from app.models.audience import Audience
from app.models.notification import NotificationKind
from app.models.video import Video, VideoReview
from app.schemas.video import ReviewDecision, VideoOut

router = APIRouter(prefix="/admin/reviews", tags=["admin"])


@router.get("", response_model=list[VideoOut])
async def pending_reviews(db: DB, admin: CurrentAdmin) -> list[VideoOut]:
    """Videos waiting for a review, oldest request first."""
    query = (
        select(Video)
        .where(Video.review == VideoReview.pending)
        .order_by(Video.review_requested_at, Video.id)
    )
    out = []
    for video in (await db.execute(query)).scalars():
        access = await video_access(db, admin, video) or Access.view
        out.append(await video_out(db, admin, video, access))
    return out


@router.post("/{video_id}", response_model=VideoOut)
async def review_video(
    video_id: uuid.UUID, decision: ReviewDecision, db: DB, admin: CurrentAdmin
) -> VideoOut:
    video, game, access = await get_video(db, admin, video_id, Access.view)
    if video.review != VideoReview.pending:
        raise ApiError(
            status.HTTP_409_CONFLICT, "reviews.not_pending", "this video is not waiting for review"
        )
    if not decision.accept and decision.reason is None:
        raise ApiError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "reviews.reason_required",
            "a rejection needs a reason",
        )
    now = datetime.now(UTC)
    video.reviewed_at = now
    video.reviewed_by = admin.id
    if decision.accept:
        video.audience = Audience.public
        video.published_at = video.published_at or now
        video.review = None
        video.review_reason = None
        kind = NotificationKind.video_accepted
    else:
        video.review = VideoReview.rejected
        video.review_reason = decision.reason
        kind = NotificationKind.video_rejected
    notify(
        db,
        game.owner_id,
        kind,
        video_id=video.id,
        title=video.title,
        reason=video.review_reason,
    )
    await db.commit()
    await db.refresh(video)
    return await video_out(db, admin, video, access, game)
