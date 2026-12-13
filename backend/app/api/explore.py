"""Published games and videos, for everyone (F8.9, F8.15): newest first, searchable by title,
optionally one user's only (their profile)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import Select

from app.api.deps import DB, CurrentUser
from app.api.games import summaries
from app.api.videos import video_out
from app.core.access import Access, game_access, public_games, public_videos, video_access
from app.core.search import fold
from app.models.game import Game
from app.models.video import Video
from app.schemas.game import GameSummary
from app.schemas.video import VideoOut

router = APIRouter(prefix="/explore", tags=["explore"])

Q = Annotated[str, Query(max_length=100)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


def _filter(query: Select, model: type[Game] | type[Video], q: str, owner: uuid.UUID | None):
    for word in fold(q).split():
        query = query.where(model.title_search.contains(word, autoescape=True))
    if owner is not None:
        query = query.where(model.owner_id == owner)
    return query.order_by(model.published_at.desc(), model.id)


@router.get("/games", response_model=list[GameSummary])
async def explore_games(
    db: DB,
    user: CurrentUser,
    q: Q = "",
    owner: uuid.UUID | None = None,
    limit: Limit = 24,
    offset: Offset = 0,
) -> list[GameSummary]:
    query = _filter(public_games(), Game, q, owner).limit(limit).offset(offset)
    rows = []
    for game in (await db.execute(query)).scalars():
        rows.append((game, await game_access(db, user, game) or Access.view))
    return await summaries(db, rows, with_state=True)


@router.get("/videos", response_model=list[VideoOut])
async def explore_videos(
    db: DB,
    user: CurrentUser,
    q: Q = "",
    owner: uuid.UUID | None = None,
    limit: Limit = 24,
    offset: Offset = 0,
) -> list[VideoOut]:
    query = _filter(public_videos(), Video, q, owner).limit(limit).offset(offset)
    out = []
    for video in (await db.execute(query)).scalars():
        access = await video_access(db, user, video) or Access.view
        out.append(await video_out(db, user, video, access))
    return out
