import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text, event, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.search import fold
from app.db.base import Base
from app.models.audience import AUDIENCE_TYPE, Audience


class Game(Base):
    """A single hand of international domino for pairs, authored move by move.

    Seats are numbered 0..3 = south, east, north, west (counter-clockwise order of play).
    South and north form pair A, east and west form pair B.
    """

    __tablename__ = "games"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    # the title folded for search (core.search.fold), kept up to date on every save
    title_search: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # what the hand is about, in Markdown (F8.23); not part of the setup, so always editable
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # four player names, indexed by seat
    players: Mapped[list[str]] = mapped_column(JSON, default=list)
    # four hands, each a list of [high, low] tiles; may be partially filled during setup
    hands: Mapped[list[list[list[int]]]] = mapped_column(JSON, default=list)
    first_seat: Mapped[int] = mapped_column(Integer, default=0)
    rules: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # ordered list of moves: {"seat": int, "tile": [h, l] | null, "end": 0 | 1 | null}
    moves: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    # renderer settings: {"table": {"w": 24, "h": 14}, "forced_turns": [indexes], ...}
    layout: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # published (F8.7): visible to every user, read-only for anyone without an edit share
    audience: Mapped[Audience] = mapped_column(
        AUDIENCE_TYPE, default=Audience.private, server_default="private", index=True
    )
    # the first time it was published; kept when it is unpublished and published again
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # a Capicúa Pick: chosen by an admin (specs/access-policy.md); shown while it is public
    picked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
    picked_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    # the game this one is a copy of (F8.17); None when that game is gone
    copied_from_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("games.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


@event.listens_for(Game, "before_insert")
@event.listens_for(Game, "before_update")
def _fill_title_search(_mapper, _connection, game: Game) -> None:  # noqa: ANN001
    game.title_search = fold(game.title)
