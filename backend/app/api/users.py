"""People (F8.12–F8.16): the directory, profiles and profile photos.

Everything here is for every signed-in user and never shows e-mail, role or status. Admins
get the same answers, plus inactive accounts.
"""

import uuid
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, File, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select

from app.api.auth import user_out
from app.api.deps import DB, CurrentUser
from app.api.media import delete_files
from app.core.access import (
    authored_by,
    available_games,
    available_videos,
    is_admin,
    videos_authored_by,
)
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.images import NotAnImage, avatar_webp
from app.core.ratings import user_ratings
from app.core.search import fold
from app.core.storage import get_storage
from app.models.audience import Audience
from app.models.game import Game
from app.models.user import User
from app.models.video import Video
from app.schemas.rating import RatingSummary
from app.schemas.user import UserOut, UserProfile, UserSummary

router = APIRouter(prefix="/users", tags=["users"])
me_router = APIRouter(prefix="/auth/me", tags=["auth"])

MB = 1024 * 1024


def avatar_key(user_id: uuid.UUID) -> str:
    return f"avatars/{user_id}.webp"


def _not_found() -> ApiError:
    return ApiError(status.HTTP_404_NOT_FOUND, "users.not_found", "user not found")


async def _visible_user(db: DB, viewer: User, user_id: uuid.UUID) -> User:
    user = await db.get(User, user_id)
    if user is None or (not user.is_active and not is_admin(viewer)):
        raise _not_found()
    return user


@router.get("", response_model=list[UserSummary])
async def list_users(
    db: DB,
    _user: CurrentUser,
    q: Annotated[str, Query(max_length=100)] = "",
    country: Annotated[str | None, Query(pattern=r"^[A-Za-z]{2}$")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[UserSummary]:
    """Active users sorted by name; ``q`` matches the name or the username, ignoring case
    and accents; ``country`` keeps the users of one country (F8.22)."""
    query = select(User).where(User.is_active.is_(True))
    if country:
        query = query.where(User.country == country.upper())
    for word in fold(q).split():
        query = query.where(User.name_search.contains(word, autoescape=True))
    query = query.order_by(User.name, User.id).limit(limit).offset(offset)
    users = [UserSummary.model_validate(u) for u in (await db.execute(query)).scalars()]
    ratings = await user_ratings(db, [u.id for u in users])
    for u in users:
        u.rating = ratings.get(u.id, RatingSummary())
    return users


@router.get("/{user_id}", response_model=UserProfile)
async def get_profile(user_id: uuid.UUID, db: DB, viewer: CurrentUser) -> UserProfile:
    user = await _visible_user(db, viewer, user_id)
    out = UserProfile.model_validate(user)
    # the games they own or edit, and those games' videos: they are their authors
    games = select(func.count()).where(
        authored_by(user.id), Game.audience == Audience.public, available_games()
    )
    out.published_games = await db.scalar(games) or 0
    videos = select(func.count()).where(
        videos_authored_by(user.id), Video.audience == Audience.public, available_videos()
    )
    out.published_videos = await db.scalar(videos) or 0
    out.rating = (await user_ratings(db, [user.id])).get(user.id, RatingSummary())
    return out


@router.get("/{user_id}/avatar")
async def get_avatar(user_id: uuid.UUID, db: DB, viewer: CurrentUser) -> FileResponse:
    """The photo. Its URL changes with every new photo (``?v=``), so it is cached for good."""
    user = await _visible_user(db, viewer, user_id)
    path = get_storage().path(user.avatar_key) if user.avatar_key else None
    if path is None or not path.is_file():
        raise _not_found()
    return FileResponse(
        path,
        media_type="image/webp",
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


async def _chunks(data: bytes) -> AsyncIterator[bytes]:
    yield data


def _too_large(max_mb: int) -> ApiError:
    return ApiError(
        status.HTTP_413_CONTENT_TOO_LARGE,
        "avatar.too_large",
        f"the photo is larger than {max_mb} MB",
        max_mb=max_mb,
    )


@me_router.put("/avatar", response_model=UserOut)
async def put_avatar(
    request: Request, file: Annotated[UploadFile, File()], db: DB, user: CurrentUser
) -> UserOut:
    """A new profile photo: JPEG, PNG or WebP, cropped square and stored as a WebP."""
    max_mb = get_settings().avatar_max_mb
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > max_mb * MB + 64 * 1024:  # room for the form
        raise _too_large(max_mb)
    data = await file.read(max_mb * MB + 1)
    if len(data) > max_mb * MB:
        raise _too_large(max_mb)
    try:
        webp = avatar_webp(data)
    except NotAnImage as exc:
        raise ApiError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "avatar.invalid_image",
            f"not a JPEG, PNG or WebP picture: {exc}",
        ) from exc

    storage = get_storage()
    key = avatar_key(user.id)
    temp = await storage.save(key, _chunks(webp), len(webp))
    storage.commit(temp, key)
    user.avatar_key = key
    user.avatar_version += 1
    await db.commit()
    await db.refresh(user)
    return user_out(user)


@me_router.delete("/avatar", response_model=UserOut)
async def delete_avatar(db: DB, user: CurrentUser) -> UserOut:
    """Back to initials."""
    key = user.avatar_key
    user.avatar_key = None
    user.avatar_version += 1
    await db.commit()
    await db.refresh(user)
    if key:
        delete_files([key])
    return user_out(user)
