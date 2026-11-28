import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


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
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
