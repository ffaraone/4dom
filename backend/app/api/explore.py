"""Published games and videos, for everyone (F8.9, F8.15): newest first, searchable by title,
optionally one user's only (their profile)."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Query
from sqlalchemy import Select

from app.api.deps import DB, CurrentUser
from app.api.games import summaries
from app.api.videos import video_out
from app.core.access import (
    Access,
    authored_by,
    game_access,
    public_games,
    public_videos,
    video_access,
    videos_authored_by,
)
from app.core.ratings import best_rated
from app.core.search import fold
from app.models.game import Game
from app.models.video import Video
from app.schemas.game import GameSummary
from app.schemas.video import VideoOut

router = APIRouter(prefix="/explore", tags=["explore"])

Q = Annotated[str, Query(max_length=100)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


Sort = Literal["newest", "rating"]


async def _listed(
    db: DB,
    query: Select,
    model: type[Game] | type[Video],
    q: str,
    owner: uuid.UUID | None,
    sort: Sort,
    picked: bool,
) -> Select:
    for word in fold(q).split():
        query = query.where(model.title_search.contains(word, autoescape=True))
    if owner is not None:
        query = query.where(authored_by(owner) if model is Game else videos_authored_by(owner))
    if picked:
        query = query.where(model.picked_at.is_not(None))
    order = []
    if sort == "rating":
        (agg, on), order = await best_rated(db, model)
        query = query.outerjoin(agg, on)
    return query.order_by(*order, model.published_at.desc(), model.id)


@router.get("/games", response_model=list[GameSummary])
async def explore_games(
    db: DB,
    user: CurrentUser,
    q: Q = "",
    owner: uuid.UUID | None = None,
    sort: Sort = "newest",
    picked: bool = False,
    limit: Limit = 24,
    offset: Offset = 0,
) -> list[GameSummary]:
    """``owner``: the games they own or edit (their authors); ``sort=rating``: best rated
    first; ``picked``: Capicúa Picks only (Explore shows the best rated ones on top)."""
    query = await _listed(db, public_games(), Game, q, owner, sort, picked)
    query = query.limit(limit).offset(offset)
    rows = []
    for game in (await db.execute(query)).scalars():
        rows.append((game, await game_access(db, user, game) or Access.view))
    return await summaries(db, rows, user, with_state=True)


@router.get("/videos", response_model=list[VideoOut])
async def explore_videos(
    db: DB,
    user: CurrentUser,
    q: Q = "",
    owner: uuid.UUID | None = None,
    sort: Sort = "newest",
    picked: bool = False,
    limit: Limit = 24,
    offset: Offset = 0,
) -> list[VideoOut]:
    query = await _listed(db, public_videos(), Video, q, owner, sort, picked)
    query = query.limit(limit).offset(offset)
    out = []
    for video in (await db.execute(query)).scalars():
        access = await video_access(db, user, video) or Access.view
        out.append(await video_out(db, user, video, access))
    return out
