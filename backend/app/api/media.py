"""Clean-up of stored files when the rows that own them go (games, users, videos).

The database deletes video rows by cascade, but it cannot delete files: callers collect the
keys before the commit and delete the files after it.
"""

import uuid
from collections.abc import Iterable

from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.storage import get_storage
from app.models.game import Game
from app.models.rating import VideoRating
from app.models.video import Video, video_keys


def delete_files(keys: Iterable[str]) -> None:
    storage = get_storage()
    for key in keys:
        storage.delete(key)


async def _take(db: AsyncSession, which) -> list[str]:  # noqa: ANN001 - a SQL condition
    videos = (await db.execute(select(Video).where(which))).scalars()
    keys = [key for v in videos for key in video_keys(v)]
    # the database cascades too; deleting here also covers SQLite, which does not by default
    await db.execute(
        delete(VideoRating).where(VideoRating.video_id.in_(select(Video.id).where(which)))
    )
    await db.execute(delete(Video).where(which))
    return keys


async def take_game_videos(db: AsyncSession, game_id: uuid.UUID) -> list[str]:
    """Delete the rows of a game's videos (not committed) and return their file keys."""
    return await _take(db, Video.game_id == game_id)


async def take_user_videos(db: AsyncSession, user_id: uuid.UUID) -> list[str]:
    """The same for the videos a user saved and every video of their games."""
    games = select(Game.id).where(Game.owner_id == user_id)
    return await _take(db, or_(Video.owner_id == user_id, Video.game_id.in_(games)))
