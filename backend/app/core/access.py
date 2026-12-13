"""Who may see or change a game or a video (F8.20).

Every router asks here, for single items and for lists, so a new way to reach content (a
published game, later a paid channel) changes this module and nothing else.

Levels are ordered: ``owner`` includes ``edit``, which includes ``view``.

- Admins are ``owner`` of everything (F8.19).
- A game's owner is ``owner``; a share gives ``view`` or ``edit`` (F8.1). Those are *grants*.
- A public game is ``view`` for everyone else (F8.7): publishing never grants ``edit``.
- A video is ``owner`` for the user who saved it and for its game's owner; anyone with a
  grant on the game can watch it (``view``). A public game does not open its private videos:
  a video is seen without a grant only when it is public itself (F8.8).
- Publishing a video is for the user who saved it (their face and voice) and admins.

No access at all answers 404, as if the item did not exist; too little access answers 403.
"""

import enum
import uuid

from fastapi import status
from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.models.audience import Audience
from app.models.game import Game
from app.models.share import GameShare, SharePermission
from app.models.user import User, UserRole
from app.models.video import Video


class Access(enum.IntEnum):
    view = 1
    edit = 2
    owner = 3  # delete, rename, share, publish


_SHARE_ACCESS = {SharePermission.view: Access.view, SharePermission.edit: Access.edit}


def is_admin(user: User) -> bool:
    return user.role == UserRole.admin


async def _game_grant(db: AsyncSession, user: User, game: Game) -> Access | None:
    """What the user holds on the game in their own right: ownership, admin or a share."""
    if is_admin(user) or game.owner_id == user.id:
        return Access.owner
    share = await db.get(GameShare, (game.id, user.id))
    if share is not None:
        return _SHARE_ACCESS[share.permission]
    return None


async def game_access(db: AsyncSession, user: User, game: Game) -> Access | None:
    grant = await _game_grant(db, user, game)
    if grant is not None:
        return grant
    if game.audience == Audience.public:
        return Access.view
    return None


async def video_access(
    db: AsyncSession, user: User, video: Video, game: Game | None = None
) -> Access | None:
    if is_admin(user) or video.owner_id == user.id:
        return Access.owner
    game = game or await db.get(Game, video.game_id)
    grant = None if game is None else await _game_grant(db, user, game)
    if grant is not None:
        return Access.owner if grant == Access.owner else Access.view
    if video.audience == Audience.public:
        return Access.view
    return None


def may_publish_video(user: User, video: Video) -> bool:
    return is_admin(user) or video.owner_id == user.id


def public_games() -> Select:
    return select(Game).where(Game.audience == Audience.public)


def public_videos() -> Select:
    return select(Video).where(Video.audience == Audience.public)


def _not_found() -> ApiError:
    return ApiError(status.HTTP_404_NOT_FOUND, "games.not_found", "game not found")


def _too_little(have: Access, need: Access) -> ApiError:
    if have == Access.view:
        return ApiError(status.HTTP_403_FORBIDDEN, "games.read_only", "you can only view this game")
    return ApiError(
        status.HTTP_403_FORBIDDEN, "games.owner_only", "only the game's owner can do this"
    )


async def get_game(
    db: AsyncSession, user: User, game_id: uuid.UUID, need: Access, *, lock: bool = False
) -> tuple[Game, Access]:
    """The game and the user's level on it, or the error to answer. ``lock`` holds the row
    until the commit (Postgres; SQLite ignores it), so two moves cannot be appended at once."""
    game = await db.get(Game, game_id, with_for_update=lock)
    access = None if game is None else await game_access(db, user, game)
    if game is None or access is None:
        raise _not_found()
    if access < need:
        raise _too_little(access, need)
    return game, access


async def get_video(
    db: AsyncSession, user: User, video_id: uuid.UUID, need: Access
) -> tuple[Video, Access]:
    video = await db.get(Video, video_id)
    access = None if video is None else await video_access(db, user, video)
    if video is None or access is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "videos.not_found", "video not found")
    if access < need:
        raise ApiError(
            status.HTTP_403_FORBIDDEN, "videos.owner_only", "only the video's owner can do this"
        )
    return video, access


def games_shared_with(user: User) -> Select:
    """Games shared with ``user``, with the share's permission as a second column."""
    return (
        select(Game, GameShare.permission)
        .join(GameShare, GameShare.game_id == Game.id)
        .where(GameShare.user_id == user.id)
    )


def share_access(permission: SharePermission) -> Access:
    return _SHARE_ACCESS[permission]
