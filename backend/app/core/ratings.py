"""Star ratings (F8.26–F8.30): averages of games, videos and users, and the *Best rated*
order of Explore.

Everything is computed with SQL aggregates when it is read; nothing is stored but the
ratings themselves. A rating counts only while its game or video is public and available
(its game's owner is not blocked).
"""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass

from sqlalchemy import ColumnElement, Float, and_, case, func, literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access import available_games, available_videos
from app.models.audience import Audience
from app.models.game import Game
from app.models.rating import GameRating, VideoRating
from app.models.share import GameShare, SharePermission
from app.models.video import Video
from app.schemas.rating import RatingSummary

# Best rated: an item needs about this many votes before its own average outweighs the mean
# of all items (a Bayesian average), so one 5-star vote does not beat forty 4.8s.
RATING_PRIOR_VOTES = 5


@dataclass
class Tally:
    total: int = 0
    count: int = 0

    def summary(self) -> RatingSummary:
        if not self.count:
            return RatingSummary()
        return RatingSummary(average=round(self.total / self.count, 2), count=self.count)


_KINDS = {
    Game: (GameRating, GameRating.game_id),
    Video: (VideoRating, VideoRating.video_id),
}


async def tallies(
    db: AsyncSession, model: type[Game] | type[Video], ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, Tally]:
    """Sum and number of ratings per game (or video)."""
    ids = list(ids)
    if not ids:
        return {}
    rating, key = _KINDS[model]
    query = select(key, func.sum(rating.stars), func.count()).where(key.in_(ids)).group_by(key)
    return {item: Tally(int(total), n) for item, total, n in (await db.execute(query)).all()}


async def mine(
    db: AsyncSession, model: type[Game] | type[Video], ids: Iterable[uuid.UUID], user_id: uuid.UUID
) -> dict[uuid.UUID, int]:
    """The user's own stars per game (or video)."""
    ids = list(ids)
    if not ids:
        return {}
    rating, key = _KINDS[model]
    query = select(key, rating.stars).where(key.in_(ids), rating.user_id == user_id)
    return dict((await db.execute(query)).all())


def _received():  # noqa: ANN202 - a subquery
    """(author, stars) for every rating of public content, once per author (F8.28): a game's
    owner and each of its editors get every rating of the game, and of its videos, in full."""
    editor = GameShare.permission == SharePermission.edit
    public_game = and_(
        Game.id == GameRating.game_id, Game.audience == Audience.public, available_games()
    )
    game_by_owner = (
        select(Game.owner_id.label("user_id"), GameRating.stars)
        .select_from(GameRating)
        .join(Game, public_game)
    )
    game_by_editor = (
        select(GameShare.user_id.label("user_id"), GameRating.stars)
        .select_from(GameRating)
        .join(Game, public_game)
        .join(GameShare, and_(GameShare.game_id == GameRating.game_id, editor))
    )
    public_video = and_(
        Video.id == VideoRating.video_id, Video.audience == Audience.public, available_videos()
    )
    video_by_owner = (
        select(Game.owner_id.label("user_id"), VideoRating.stars)
        .select_from(VideoRating)
        .join(Video, public_video)
        .join(Game, Game.id == Video.game_id)
    )
    video_by_editor = (
        select(GameShare.user_id.label("user_id"), VideoRating.stars)
        .select_from(VideoRating)
        .join(Video, public_video)
        .join(GameShare, and_(GameShare.game_id == Video.game_id, editor))
    )
    return union_all(game_by_owner, game_by_editor, video_by_owner, video_by_editor).subquery()


async def user_ratings(
    db: AsyncSession, user_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, RatingSummary]:
    ids = list(user_ids)
    if not ids:
        return {}
    received = _received()
    query = (
        select(received.c.user_id, func.sum(received.c.stars), func.count())
        .where(received.c.user_id.in_(ids))
        .group_by(received.c.user_id)
    )
    return {
        uid: Tally(int(total), n).summary() for uid, total, n in (await db.execute(query)).all()
    }


async def best_rated(
    db: AsyncSession, model: type[Game] | type[Video]
) -> tuple[object, list[ColumnElement]]:
    """What to join to a list of public games (or videos) and how to order it, best rated
    first: by the Bayesian score, then by more ratings; unrated items last."""
    rating, key = _KINDS[model]
    mean_query = (
        select(func.avg(rating.stars))
        .select_from(rating)
        .join(model, model.id == key)
        .where(
            model.audience == Audience.public,
            available_games() if model is Game else available_videos(),
        )
    )
    mean = float(await db.scalar(mean_query) or 0)
    agg = (
        select(key.label("item"), func.sum(rating.stars).label("total"), func.count().label("n"))
        .group_by(key)
        .subquery()
    )
    prior = literal(RATING_PRIOR_VOTES * mean, Float)
    score = (prior + agg.c.total) / (RATING_PRIOR_VOTES + agg.c.n)
    unrated = case((agg.c.n.is_(None), 1), else_=0)
    return (agg, agg.c.item == model.id), [unrated, score.desc(), agg.c.n.desc()]
