"""Capicúa Picks: games and videos an admin chose (specs/access-policy.md).

An admin picks a public game or video, their own too (``PUT .../pick``); any admin takes
a pick back (``DELETE .../pick``), whatever the item's audience. The pick stays when the item
is unpublished, but its seal is shown only while the item is public. The game's owner is told
when their game, or one of its videos, is picked (unless they picked it themselves). Explore
lists the best rated picks first (``/explore/...?picked=true&sort=rating``).
"""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter

from app.api.deps import DB, CurrentUser
from app.api.games import to_out
from app.api.videos import video_out
from app.core.access import Access, check_may_pick, check_may_unpick, get_game, get_video
from app.core.notifications import notify
from app.models.notification import NotificationKind
from app.schemas.game import GameOut
from app.schemas.video import VideoOut

router = APIRouter(tags=["picks"])


@router.put("/games/{game_id}/pick", response_model=GameOut)
async def pick_game(game_id: uuid.UUID, db: DB, user: CurrentUser) -> GameOut:
    """Make a public game a Capicúa Pick. Picking it again changes nothing."""
    game, access = await get_game(db, user, game_id, Access.view)
    check_may_pick(user, game)
    if game.picked_at is None:
        game.picked_at, game.picked_by = datetime.now(UTC), user.id
        if game.owner_id != user.id:
            kind = NotificationKind.game_picked
            notify(db, game.owner_id, kind, game_id=str(game.id), title=game.title)
        await db.commit()
        await db.refresh(game)
    return await to_out(db, game, access, user)


@router.delete("/games/{game_id}/pick", response_model=GameOut)
async def unpick_game(game_id: uuid.UUID, db: DB, user: CurrentUser) -> GameOut:
    game, access = await get_game(db, user, game_id, Access.view)
    check_may_unpick(user)
    if game.picked_at is not None:
        game.picked_at = game.picked_by = None
        await db.commit()
        await db.refresh(game)
    return await to_out(db, game, access, user)


@router.put("/videos/{video_id}/pick", response_model=VideoOut)
async def pick_video(video_id: uuid.UUID, db: DB, user: CurrentUser) -> VideoOut:
    """Make a public video a Capicúa Pick. Picking it again changes nothing."""
    video, game, access = await get_video(db, user, video_id, Access.view)
    check_may_pick(user, video)
    if video.picked_at is None:
        video.picked_at, video.picked_by = datetime.now(UTC), user.id
        if game.owner_id != user.id:
            kind = NotificationKind.video_picked
            notify(db, game.owner_id, kind, video_id=video.id, title=video.title)
        await db.commit()
        await db.refresh(video)
    return await video_out(db, user, video, access, game)


@router.delete("/videos/{video_id}/pick", response_model=VideoOut)
async def unpick_video(video_id: uuid.UUID, db: DB, user: CurrentUser) -> VideoOut:
    video, game, access = await get_video(db, user, video_id, Access.view)
    check_may_unpick(user)
    if video.picked_at is not None:
        video.picked_at = video.picked_by = None
        await db.commit()
        await db.refresh(video)
    return await video_out(db, user, video, access, game)
