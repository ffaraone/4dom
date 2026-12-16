"""Saved videos of a game (F4.13).

The browser makes the MP4 (WebCodecs) and uploads it as the raw request body; the server
checks the container, stores the file and keeps its metadata. A video follows its game
(``core.access``): the game's owner and editors save and change it, whoever holds the game
(and admins) sees it, and everyone once it is published (F8.8). Only the game's owner asks
for it to be published, and an admin accepts or rejects the request (``api/reviews.py``);
the owner or an admin unpublishes and deletes it. Changing a public or pending video sends it
back to review. A video counts in the quota of
the user who saved it. A poster (F8.11) is a still the browser takes from the video after
saving it.
"""

import re
import unicodedata
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Query, Request, status
from fastapi.responses import FileResponse
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import DB, CurrentUser
from app.api.media import delete_files
from app.core.access import (
    Access,
    check_may_rate_video,
    game_access,
    get_game,
    get_video,
    is_admin,
    may_moderate,
    too_little,
    video_access,
)
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.images import NotAnImage, poster_jpeg
from app.core.mp4 import NotMp4, read_mp4
from app.core.ratings import Tally, mine, tallies
from app.core.storage import TooLarge, get_storage
from app.models.audience import Audience
from app.models.game import Game
from app.models.rating import VideoRating
from app.models.user import User
from app.models.video import Video, VideoCover, VideoReview, poster_key, video_key, video_keys
from app.schemas.game import GameRef
from app.schemas.rating import ItemRating, RatingIn, RatingSummary
from app.schemas.user import UserCard
from app.schemas.video import CoverChange, VideoList, VideoMeta, VideoOut, VideoUpdate

router = APIRouter(tags=["videos"])

MB = 1024 * 1024
POSTER_MAX = 5 * MB


async def _chunks(data: bytes) -> AsyncIterator[bytes]:
    yield data


def _key(video: Video) -> str:
    return video_key(video.owner_id, video.id)


def _limits() -> tuple[int, int]:
    settings = get_settings()
    return settings.video_max_mb * MB, settings.video_quota_mb * MB


async def _usage(db: DB, user: User | uuid.UUID) -> int:
    """Bytes of the videos a user saved: what counts in their quota."""
    owner_id = user if isinstance(user, uuid.UUID) else user.id
    total = await db.scalar(select(func.sum(Video.size)).where(Video.owner_id == owner_id))
    return int(total or 0)


async def video_out(
    db: AsyncSession, user: User, video: Video, access: Access, game: Game | None = None
) -> VideoOut:
    """The video as ``user`` sees it: what they may do, who saved it, and its game when they
    may open it. ``access`` is the user's level on it (``video_access``)."""
    out = VideoOut.model_validate(video)
    public = video.audience == Audience.public
    out.access = access.name  # type: ignore[assignment]
    pending = video.review == VideoReview.pending
    out.can_publish = access == Access.owner and not public and not pending
    out.can_unpublish = public and may_moderate(user, access)
    out.can_delete = may_moderate(user, access)
    out.can_withdraw = access == Access.owner and pending
    out.can_review = is_admin(user) and pending
    if access < Access.edit and not is_admin(user):
        # the review is the authors' business (and the admins')
        out.review = out.review_reason = out.review_requested_at = None
    if video.has_poster:
        # a new cover (F4.18) is a new picture at a new URL, so no page shows the old one
        out.poster_url = f"/api/videos/{video.id}/poster?v={video.size}"
    owner = await db.get(User, video.owner_id)
    out.owner = None if owner is None else UserCard.model_validate(owner)
    game = game or await db.get(Game, video.game_id)
    if game is not None and await game_access(db, user, game) is not None:
        out.game = GameRef.model_validate(game)
    # ratings (F8.27): of a private video, only its authors (the game's owner and editors)
    # and admins see them (F8.30); authors never rate it
    author = access >= Access.edit
    tally = (await tallies(db, Video, [video.id])).get(video.id, Tally())
    summary = tally.summary() if public or author or is_admin(user) else RatingSummary()
    out.rating = ItemRating(
        **summary.model_dump(),
        mine=(await mine(db, Video, [video.id], user.id)).get(video.id),
        can_rate=public and not author,
    )
    return out


def request_review(video: Video) -> None:
    """Ask the admins to publish the video: private until one accepts."""
    video.audience = Audience.private
    video.review = VideoReview.pending
    video.review_reason = None
    video.review_requested_at = datetime.now(UTC)


def _changed(video: Video) -> None:
    """A public or pending video whose picture or file changed goes back to review: accepted
    content is never replaced by unreviewed content."""
    if video.audience == Audience.public or video.review == VideoReview.pending:
        request_review(video)


def _not_mp4(reason: str) -> ApiError:
    return ApiError(
        status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "videos.not_mp4", f"not an MP4 video: {reason}"
    )


def _too_large(max_size: int) -> ApiError:
    return ApiError(
        status.HTTP_413_CONTENT_TOO_LARGE,
        "videos.too_large",
        "the video is larger than the limit",
        max_mb=max_size // MB,
    )


def _quota_exceeded(usage: int, quota: int) -> ApiError:
    return ApiError(
        status.HTTP_413_CONTENT_TOO_LARGE,
        "videos.quota_exceeded",
        "there is not enough space left for this video",
        used_mb=round(usage / MB),
        quota_mb=quota // MB,
    )


@router.get("/games/{game_id}/videos", response_model=VideoList)
async def list_videos(game_id: uuid.UUID, db: DB, user: CurrentUser) -> VideoList:
    game, _ = await get_game(db, user, game_id, Access.view)
    query = select(Video).where(Video.game_id == game.id).order_by(Video.created_at.desc())
    videos = (await db.execute(query)).scalars().all()
    max_size, quota = _limits()
    out = []
    for v in videos:
        # a public game does not show its private videos to users without a grant
        access = await video_access(db, user, v, game)
        if access is not None:
            out.append(await video_out(db, user, v, access, game))
    return VideoList(
        videos=out,
        usage=await _usage(db, user),
        quota=quota,
        max_size=max_size,
    )


@router.post(
    "/games/{game_id}/videos", response_model=VideoOut, status_code=status.HTTP_201_CREATED
)
async def upload_video(
    game_id: uuid.UUID,
    meta: Annotated[VideoMeta, Query()],
    request: Request,
    db: DB,
    user: CurrentUser,
) -> VideoOut:
    """Save a video to the game. The body is the MP4 itself (``Content-Type: video/mp4``),
    the metadata is in the query string."""
    game, access = await get_game(db, user, game_id, Access.edit)
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type != "video/mp4":
        raise _not_mp4(f"content type {content_type or 'missing'}")

    max_size, quota = _limits()
    usage = await _usage(db, user)
    room = max(0, quota - usage)
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit():
        if int(declared) > max_size:
            raise _too_large(max_size)
        if int(declared) > room:
            raise _quota_exceeded(usage, quota)

    video_id = uuid.uuid4()
    key = video_key(user.id, video_id)
    storage = get_storage()
    limit = min(max_size, room)
    try:
        temp = await storage.save(key, request.stream(), limit)
    except TooLarge as exc:
        raise (
            _too_large(max_size) if limit == max_size else _quota_exceeded(usage, quota)
        ) from exc
    try:
        info = read_mp4(temp)
        if not info.has_video:
            raise NotMp4("no video track")
    except NotMp4 as exc:
        temp.unlink(missing_ok=True)
        raise _not_mp4(str(exc)) from exc

    size = storage.commit(temp, key)
    video = Video(
        id=video_id,
        game_id=game.id,
        owner_id=user.id,
        kind=meta.kind,
        title=meta.title,
        size=size,
        duration=round(info.duration, 3),
        width=info.width,
        height=info.height,
        has_audio=info.has_audio,
        has_camera=meta.has_camera,
        range_from=meta.range_from,
        range_to=meta.range_to,
        language=meta.language,
        cover=meta.cover,
        cover_background=meta.cover_background,
    )
    db.add(video)
    try:
        await db.commit()
    except BaseException:
        storage.delete(key)
        raise
    await db.refresh(video)
    return await video_out(db, user, video, access, game)


@router.get("/videos/{video_id}", response_model=VideoOut)
async def read_video(video_id: uuid.UUID, db: DB, user: CurrentUser) -> VideoOut:
    video, game, access = await get_video(db, user, video_id, Access.view)
    return await video_out(db, user, video, access, game)


def _file_name(title: str) -> str:
    ascii_title = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^A-Za-z0-9]+", "-", ascii_title).strip("-").lower()
    return f"{slug or 'video'}.mp4"


@router.get("/videos/{video_id}/file")
async def video_file(
    video_id: uuid.UUID, db: DB, user: CurrentUser, download: bool = False
) -> FileResponse:
    """The MP4. Answers ``Range`` requests, so a player can seek; ``?download=1`` asks the
    browser to save it."""
    video, _, _ = await get_video(db, user, video_id, Access.view)
    path = get_storage().path(_key(video))
    if not path.is_file():
        raise ApiError(status.HTTP_404_NOT_FOUND, "videos.not_found", "video file missing")
    return FileResponse(
        path,
        media_type="video/mp4",
        filename=_file_name(video.title),
        content_disposition_type="attachment" if download else "inline",
        # revalidated on every use: unpublishing (or a share taken away) applies at once
        headers={"Cache-Control": "private, no-cache"},
    )


@router.put("/videos/{video_id}/poster", response_model=VideoOut)
async def put_poster(video_id: uuid.UUID, request: Request, db: DB, user: CurrentUser) -> VideoOut:
    """The video's poster: the request body is a JPEG, PNG or WebP still (at most 5 MB),
    stored as a JPEG at most 1280 pixels wide. The game's owner and editors set it (they may
    also change its cover, F4.18)."""
    video, game, access = await get_video(db, user, video_id, Access.edit)
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > POSTER_MAX:
            raise ApiError(
                status.HTTP_413_CONTENT_TOO_LARGE,
                "videos.poster_invalid",
                "the poster is larger than 5 MB",
            )
    try:
        jpeg = poster_jpeg(bytes(data))
    except NotAnImage as exc:
        raise ApiError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "videos.poster_invalid",
            f"not a JPEG, PNG or WebP picture: {exc}",
        ) from exc
    storage = get_storage()
    key = poster_key(video.owner_id, video.id)
    storage.commit(await storage.save(key, _chunks(jpeg), len(jpeg)), key)
    video.has_poster = True
    _changed(video)
    await db.commit()
    await db.refresh(video)
    return await video_out(db, user, video, access, game)


# a new cover changes the first 3 s only: the length may move by a frame or so, no more
SAME_DURATION = 0.1


@router.put("/videos/{video_id}/file", response_model=VideoOut)
async def replace_file(
    video_id: uuid.UUID,
    change: Annotated[CoverChange, Query()],
    request: Request,
    db: DB,
    user: CurrentUser,
) -> VideoOut:
    """Change a saved video's cover (F4.18): the body is the whole new MP4, made in the
    browser from the old one (a new first 3 s, the rest copied). It must be the same video:
    same frame size, same length. It replaces the old file in one step; the quota of whoever
    saved it counts the difference. Send the new poster after it."""
    video, game, access = await get_video(db, user, video_id, Access.edit)
    if video.cover == VideoCover.none:
        raise ApiError(
            status.HTTP_409_CONFLICT,
            "videos.no_cover",
            "this video was saved without a cover: there are no 3 seconds to replace",
        )
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type != "video/mp4":
        raise _not_mp4(f"content type {content_type or 'missing'}")

    max_size, quota = _limits()
    usage = await _usage(db, video.owner_id)
    # the old file's bytes are given back when the new one takes its place
    room = max(0, quota - usage + video.size)
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit():
        if int(declared) > max_size:
            raise _too_large(max_size)
        if int(declared) > room:
            raise _quota_exceeded(usage, quota)

    key = _key(video)
    storage = get_storage()
    limit = min(max_size, room)
    try:
        temp = await storage.save(key, request.stream(), limit)
    except TooLarge as exc:
        raise (
            _too_large(max_size) if limit == max_size else _quota_exceeded(usage, quota)
        ) from exc
    try:
        info = read_mp4(temp)
        if not info.has_video:
            raise NotMp4("no video track")
    except NotMp4 as exc:
        temp.unlink(missing_ok=True)
        raise _not_mp4(str(exc)) from exc
    if (info.width, info.height) != (video.width, video.height) or abs(
        info.duration - video.duration
    ) > SAME_DURATION:
        temp.unlink(missing_ok=True)
        raise ApiError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "videos.not_same_video",
            "the new file is not the same video: its size or its length differs",
        )

    video.size = storage.commit(temp, key)
    video.duration = round(info.duration, 3)
    video.has_audio = info.has_audio
    video.cover = change.cover
    video.cover_background = change.cover_background
    _changed(video)
    await db.commit()
    await db.refresh(video)
    return await video_out(db, user, video, access, game)


@router.get("/videos/{video_id}/poster")
async def get_poster(video_id: uuid.UUID, db: DB, user: CurrentUser) -> FileResponse:
    video, _, _ = await get_video(db, user, video_id, Access.view)
    path = get_storage().path(poster_key(video.owner_id, video.id))
    if not video.has_poster or not path.is_file():
        raise ApiError(status.HTTP_404_NOT_FOUND, "videos.not_found", "no poster")
    return FileResponse(
        path, media_type="image/jpeg", headers={"Cache-Control": "private, no-cache"}
    )


@router.patch("/videos/{video_id}", response_model=VideoOut)
async def update_video(
    video_id: uuid.UUID, payload: VideoUpdate, db: DB, user: CurrentUser
) -> VideoOut:
    """Rename (the game's owner and editors) or unpublish (the game's owner, or an admin; no
    review needed). Publishing is a request: ``POST /videos/{id}/publication``."""
    video, game, access = await get_video(db, user, video_id, Access.view)
    if payload.title is not None and payload.title != video.title and access < Access.edit:
        raise too_little(access)
    if payload.audience == Audience.public and video.audience != Audience.public:
        raise ApiError(
            status.HTTP_409_CONFLICT,
            "videos.review_required",
            "a video is published by asking an admin to review it",
        )
    if payload.audience == Audience.private and video.audience == Audience.public:
        if not may_moderate(user, access):
            raise too_little(access)
        video.audience = Audience.private
    if payload.title is not None:
        video.title = payload.title
    await db.commit()
    await db.refresh(video)
    return await video_out(db, user, video, access, game)


@router.post("/videos/{video_id}/publication", response_model=VideoOut)
async def request_publication(video_id: uuid.UUID, db: DB, user: CurrentUser) -> VideoOut:
    """The game's owner asks the admins to publish the video. Asking again while it waits
    changes nothing; after a rejection it is a new request."""
    video, game, access = await get_video(db, user, video_id, Access.owner)
    if video.audience == Audience.public:
        raise ApiError(status.HTTP_409_CONFLICT, "videos.already_public", "already published")
    if video.review != VideoReview.pending:
        request_review(video)
        await db.commit()
        await db.refresh(video)
    return await video_out(db, user, video, access, game)


@router.delete("/videos/{video_id}/publication", response_model=VideoOut)
async def withdraw_publication(video_id: uuid.UUID, db: DB, user: CurrentUser) -> VideoOut:
    """The game's owner withdraws a pending request; anything else is left as it is."""
    video, game, access = await get_video(db, user, video_id, Access.owner)
    if video.review == VideoReview.pending:
        video.review = None
        video.review_requested_at = None
        await db.commit()
        await db.refresh(video)
    return await video_out(db, user, video, access, game)


@router.delete("/videos/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_video(video_id: uuid.UUID, db: DB, user: CurrentUser) -> None:
    """The game's owner deletes a video, or an admin (moderation); not its editors."""
    video, _, _ = await get_video(db, user, video_id, Access.owner, moderation=True)
    keys = video_keys(video)
    # the database cascades too; this also covers SQLite
    await db.execute(delete(VideoRating).where(VideoRating.video_id == video.id))
    await db.delete(video)
    await db.commit()
    delete_files(keys)


@router.put("/videos/{video_id}/rating", response_model=VideoOut)
async def rate_video(video_id: uuid.UUID, payload: RatingIn, db: DB, user: CurrentUser) -> VideoOut:
    """Rate a public video from 1 to 5 stars, or change your rating (F8.26)."""
    video, game, access = await get_video(db, user, video_id, Access.view)
    await check_may_rate_video(db, user, video)
    rating = await db.get(VideoRating, (video.id, user.id))
    if rating is None:
        db.add(VideoRating(video_id=video.id, user_id=user.id, stars=payload.stars))
    else:
        rating.stars = payload.stars
    await db.commit()
    await db.refresh(video)
    return await video_out(db, user, video, access, game)


@router.delete("/videos/{video_id}/rating", response_model=VideoOut)
async def unrate_video(video_id: uuid.UUID, db: DB, user: CurrentUser) -> VideoOut:
    video, game, access = await get_video(db, user, video_id, Access.view)
    await db.execute(
        delete(VideoRating).where(VideoRating.video_id == video.id, VideoRating.user_id == user.id)
    )
    await db.commit()
    await db.refresh(video)
    return await video_out(db, user, video, access, game)
