"""Star ratings of public games and videos (F8.26). One rating per item and user.

Two tables rather than one with a target type, so the foreign keys are real and deleting a
game, a video or a user removes its ratings.
"""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

MIN_STARS = 1
MAX_STARS = 5


def _stars_check(table: str) -> CheckConstraint:
    return CheckConstraint(f"stars BETWEEN {MIN_STARS} AND {MAX_STARS}", name=f"ck_{table}_stars")


class GameRating(Base):
    __tablename__ = "game_ratings"
    __table_args__ = (_stars_check("game_ratings"),)

    game_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    stars: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class VideoRating(Base):
    __tablename__ = "video_ratings"
    __table_args__ = (_stars_check("video_ratings"),)

    video_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("videos.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    stars: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
