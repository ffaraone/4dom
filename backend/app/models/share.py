import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, false, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SharePermission(enum.StrEnum):
    view = "view"
    edit = "edit"


class GameShare(Base):
    """A game shared by its owner with another user (F8.1). One row per game and user."""

    __tablename__ = "game_shares"

    game_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    permission: Mapped[SharePermission] = mapped_column(
        Enum(SharePermission, name="share_permission")
    )
    # credited as an author of the game (F8.25): only with an edit share
    co_author: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # who shared it: the owner, or an admin helping them
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
