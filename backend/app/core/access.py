"""Who may see or change a game or a video: the rules of ``specs/access-policy.md``.

Every router asks here, for single items and for lists, so a new way to reach content (a
published game, later a paid channel) changes this module and nothing else.

Levels are ordered: ``owner`` includes ``edit``, which includes ``view``.

- A game's owner (its creator) is ``owner``; a share gives ``view`` or ``edit``. Those are
  *grants*. Editors are the game's co-authors: its authors are its owner and its editors.
- A public game is ``view`` for everyone else: publishing never grants ``edit``.
- Admins are ``view`` on every game and video they hold no grant on. They never change a game;
  they *moderate*: delete and unpublish games, unpublish and delete videos. Routers ask for
  that with ``moderation=True``.
- A video follows its game: a grant on the game is the same level on its videos. A public game
  does not open its private videos: without a grant, a video is seen only when it is public
  itself (or by an admin).
- Only the game's owner publishes its videos; editors record and change them; the owner (or
  an admin) unpublishes and deletes them.
- Ratings: only public items are rated, never by their authors (the game's owner and
  editors, for the game and for its videos). The ratings of a private item are seen only by
  its authors and admins.
- Capicúa Picks: an admin picks a public game or video (their own too); any admin takes a
  pick back. A pick is shown only while its item is public.
- A blocked user's content is not available: the games they own, and those games' videos,
  are hidden from everyone but admins, whatever their audience or shares. Games they only
  edit stay where they are. Unblocking brings everything back.

No access at all answers 404, as if the item did not exist; too little access answers 403.
"""

import enum
import uuid

from fastapi import status
from sqlalchemy import ColumnElement, Select, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.models.audience import Audience
from app.models.game import Game
from app.models.share import GameShare, SharePermission
from app.models.user import User, UserRole
from app.models.video import Video


class Access(enum.IntEnum):
    view = 1
    edit = 2  # setup, moves, title, description, display, videos
    owner = 3  # share, publish, delete


_SHARE_ACCESS = {SharePermission.view: Access.view, SharePermission.edit: Access.edit}


def is_admin(user: User) -> bool:
    return user.role == UserRole.admin


def available_games() -> ColumnElement[bool]:
    """A condition on games: their owner is not blocked (for every list but admins')."""
    # never correlated: the outer query often selects from users or games too
    return Game.owner_id.in_(select(User.id).where(User.is_active.is_(True)).correlate(None))


def available_videos() -> ColumnElement[bool]:
    """A condition on videos: their game's owner is not blocked."""
    return Video.game_id.in_(select(Game.id).where(available_games()).correlate(None))


async def _hidden(db: AsyncSession, user: User, game: Game) -> bool:
    """The game's owner is blocked, and the user is not an admin."""
    if is_admin(user):
        return False
    owner = await db.get(User, game.owner_id)
    return owner is None or not owner.is_active


async def _game_grant(db: AsyncSession, user: User, game: Game) -> Access | None:
    """What the user holds on the game in their own right: ownership or a share."""
    if game.owner_id == user.id:
        return Access.owner
    share = await db.get(GameShare, (game.id, user.id))
    if share is not None:
        return _SHARE_ACCESS[share.permission]
    return None


async def game_access(db: AsyncSession, user: User, game: Game) -> Access | None:
    if await _hidden(db, user, game):
        return None
    grant = await _game_grant(db, user, game)
    if grant is not None:
        return grant
    if game.audience == Audience.public or is_admin(user):
        return Access.view
    return None


async def video_access(
    db: AsyncSession, user: User, video: Video, game: Game | None = None
) -> Access | None:
    game = game or await db.get(Game, video.game_id)
    if game is None or await _hidden(db, user, game):
        return None
    grant = await _game_grant(db, user, game)
    if grant is not None:
        return grant
    if video.audience == Audience.public or is_admin(user):
        return Access.view
    return None


def may_import_export(user: User) -> bool:
    """Export games to files and import them: an admin switched it on for the user, or the
    user is an admin."""
    return user.can_import_export or is_admin(user)


def check_may_import_export(user: User) -> None:
    if not may_import_export(user):
        raise ApiError(
            status.HTTP_403_FORBIDDEN,
            "archives.not_enabled",
            "import and export are not enabled for this account",
        )


def may_moderate(user: User, access: Access | None = None) -> bool:
    """Delete or unpublish: the game's owner, or an admin."""
    return access == Access.owner or is_admin(user)


async def is_game_author(db: AsyncSession, user: User, game: Game) -> bool:
    """The owner or an editor: the authors of the game and of its videos."""
    return await _game_grant(db, user, game) in (Access.owner, Access.edit)


def _not_public() -> ApiError:
    return ApiError(
        status.HTTP_409_CONFLICT, "ratings.not_public", "only published content can be rated"
    )


def _own_content() -> ApiError:
    return ApiError(
        status.HTTP_403_FORBIDDEN, "ratings.own_content", "authors cannot rate their own content"
    )


async def check_may_rate_game(db: AsyncSession, user: User, game: Game) -> None:
    if game.audience != Audience.public:
        raise _not_public()
    if await is_game_author(db, user, game):
        raise _own_content()


async def check_may_rate_video(db: AsyncSession, user: User, video: Video) -> None:
    if video.audience != Audience.public:
        raise _not_public()
    game = await db.get(Game, video.game_id)
    if game is not None and await is_game_author(db, user, game):
        raise _own_content()


def _admin_only() -> ApiError:
    return ApiError(status.HTTP_403_FORBIDDEN, "auth.admin_only", "admin only")


def check_may_pick(user: User, item: Game | Video) -> None:
    """An admin picks a public game or video, their own too."""
    if not is_admin(user):
        raise _admin_only()
    if item.audience != Audience.public:
        raise ApiError(
            status.HTTP_409_CONFLICT, "picks.not_public", "only published content can be picked"
        )


def check_may_unpick(user: User) -> None:
    if not is_admin(user):
        raise _admin_only()


def shows_pick(item: Game | Video) -> bool:
    """The seal is shown while the item is public."""
    return item.picked_at is not None and item.audience == Audience.public


def pick_fields(user: User, item: Game | Video) -> dict:
    """What a game or video's output says about its pick, as ``user`` sees it: the seal
    (``pick``) while it is public; the date for that, and for admins always (to take back
    the pick of an item that is no longer public); what an admin may do."""
    admin = is_admin(user)
    public = item.audience == Audience.public
    return {
        "pick": shows_pick(item),
        "picked_at": item.picked_at if public or admin else None,
        "can_pick": admin and public and item.picked_at is None,
        "can_unpick": admin and item.picked_at is not None,
    }


def public_games() -> Select:
    return select(Game).where(Game.audience == Audience.public, available_games())


def public_videos() -> Select:
    return select(Video).where(Video.audience == Audience.public, available_videos())


def _not_found() -> ApiError:
    return ApiError(status.HTTP_404_NOT_FOUND, "games.not_found", "game not found")


def too_little(have: Access) -> ApiError:
    """The 403 for an action above the caller's level."""
    if have == Access.view:
        return ApiError(status.HTTP_403_FORBIDDEN, "games.read_only", "you can only view this game")
    return ApiError(
        status.HTTP_403_FORBIDDEN, "games.owner_only", "only the game's owner can do this"
    )


async def get_game(
    db: AsyncSession,
    user: User,
    game_id: uuid.UUID,
    need: Access,
    *,
    lock: bool = False,
    moderation: bool = False,
) -> tuple[Game, Access]:
    """The game and the user's level on it, or the error to answer. ``moderation`` lets an
    admin through whatever ``need`` is (deleting, unpublishing). ``lock`` holds the row until
    the commit (Postgres; SQLite ignores it), so two moves cannot be appended at once."""
    game = await db.get(Game, game_id, with_for_update=lock)
    access = None if game is None else await game_access(db, user, game)
    if game is None or access is None:
        raise _not_found()
    if access < need and not (moderation and is_admin(user)):
        raise too_little(access)
    return game, access


async def get_video(
    db: AsyncSession, user: User, video_id: uuid.UUID, need: Access, *, moderation: bool = False
) -> tuple[Video, Game, Access]:
    """The video, its game and the user's level on it (see ``get_game``)."""
    video = await db.get(Video, video_id)
    game = None if video is None else await db.get(Game, video.game_id)
    access = None if video is None or game is None else await video_access(db, user, video, game)
    if video is None or game is None or access is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "videos.not_found", "video not found")
    if access < need and not (moderation and is_admin(user)):
        raise too_little(access)
    return video, game, access


def games_shared_with(user: User) -> Select:
    """Games shared with ``user``, with the share's permission as a second column."""
    return (
        select(Game, GameShare.permission)
        .join(GameShare, GameShare.game_id == Game.id)
        .where(GameShare.user_id == user.id, available_games())
    )


async def grants(db: AsyncSession, user: User, games: list[Game]) -> dict[uuid.UUID, Access]:
    """``game_access`` for many games in one query: their owner, a share, or else ``view``
    (public games, or any game for an admin)."""
    shares = {}
    ids = [g.id for g in games if g.owner_id != user.id]
    if ids:
        query = select(GameShare.game_id, GameShare.permission).where(
            GameShare.user_id == user.id, GameShare.game_id.in_(ids)
        )
        shares = {gid: _SHARE_ACCESS[p] for gid, p in (await db.execute(query)).all()}
    return {
        g.id: Access.owner if g.owner_id == user.id else shares.get(g.id, Access.view)
        for g in games
    }


def edited_by(user_id: uuid.UUID) -> Select:
    """Ids of the games ``user_id`` holds an edit share on."""
    return select(GameShare.game_id).where(
        GameShare.user_id == user_id, GameShare.permission == SharePermission.edit
    )


def authored_by(user_id: uuid.UUID) -> ColumnElement[bool]:
    """A condition on games: the user owns or edits it (its authors)."""
    return or_(Game.owner_id == user_id, Game.id.in_(edited_by(user_id)))


def videos_authored_by(user_id: uuid.UUID) -> ColumnElement[bool]:
    """A condition on videos: their game is owned or edited by the user."""
    return Video.game_id.in_(select(Game.id).where(authored_by(user_id)))


def share_access(permission: SharePermission) -> Access:
    return _SHARE_ACCESS[permission]
