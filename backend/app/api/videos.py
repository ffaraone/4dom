"""Saved videos of a game (F4.13).

The browser makes the MP4 (WebCodecs) and uploads it as the raw request body; the server
checks the container, stores the file and keeps its metadata. A video is seen by whoever can
see its game: the game's owner and admins.
"""

import re
import unicodedata
import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser
from app.api.games import _get_owned
from app.api.media import delete_files
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.mp4 import NotMp4, read_mp4
from app.core.storage import TooLarge, get_storage
from app.models.user import User
from app.models.video import Video, video_key
from app.schemas.video import VideoList, VideoMeta, VideoOut, VideoUpdate

router = APIRouter(tags=["videos"])

MB = 1024 * 1024


def _key(video: Video) -> str:
    return video_key(video.owner_id, video.id)


def _limits() -> tuple[int, int]:
    settings = get_settings()
    return settings.video_max_mb * MB, settings.video_quota_mb * MB


async def _usage(db: DB, user: User) -> int:
    total = await db.scalar(select(func.sum(Video.size)).where(Video.owner_id == user.id))
    return int(total or 0)


async def _get_video(video_id: uuid.UUID, db: DB, user: User) -> Video:
    video = await db.get(Video, video_id)
    if video is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "videos.not_found", "video not found")
    try:
        await _get_owned(video.game_id, db, user)
    except ApiError as exc:
        # someone else's game: the video does not exist for this user
        raise ApiError(status.HTTP_404_NOT_FOUND, "videos.not_found", "video not found") from exc
    return video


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
    game = await _get_owned(game_id, db, user)
    query = select(Video).where(Video.game_id == game.id).order_by(Video.created_at.desc())
    videos = (await db.execute(query)).scalars().all()
    max_size, quota = _limits()
    return VideoList(
        videos=[VideoOut.model_validate(v) for v in videos],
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
    game = await _get_owned(game_id, db, user)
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
    )
    db.add(video)
    try:
        await db.commit()
    except BaseException:
        storage.delete(key)
        raise
    await db.refresh(video)
    return VideoOut.model_validate(video)


@router.get("/videos/{video_id}", response_model=VideoOut)
async def get_video(video_id: uuid.UUID, db: DB, user: CurrentUser) -> VideoOut:
    return VideoOut.model_validate(await _get_video(video_id, db, user))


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
    video = await _get_video(video_id, db, user)
    path = get_storage().path(_key(video))
    if not path.is_file():
        raise ApiError(status.HTTP_404_NOT_FOUND, "videos.not_found", "video file missing")
    return FileResponse(
        path,
        media_type="video/mp4",
        filename=_file_name(video.title),
        content_disposition_type="attachment" if download else "inline",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.patch("/videos/{video_id}", response_model=VideoOut)
async def rename_video(
    video_id: uuid.UUID, payload: VideoUpdate, db: DB, user: CurrentUser
) -> VideoOut:
    video = await _get_video(video_id, db, user)
    video.title = payload.title
    await db.commit()
    await db.refresh(video)
    return VideoOut.model_validate(video)


@router.delete("/videos/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_video(video_id: uuid.UUID, db: DB, user: CurrentUser) -> None:
    video = await _get_video(video_id, db, user)
    key = _key(video)
    await db.delete(video)
    await db.commit()
    delete_files([key])
