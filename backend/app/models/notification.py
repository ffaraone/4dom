import enum
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class NotificationKind(enum.StrEnum):
    video_accepted = "video_accepted"  # an admin published the video
    video_rejected = "video_rejected"  # an admin did not; ``data["reason"]`` says why
    game_picked = "game_picked"  # an admin made the game a Capicúa Pick; ``data["game_id"]``
    video_picked = "video_picked"  # the same for a video


class Notification(Base):
    """Something a user should know about, shown in the app (``core.notifications``).

    ``data`` keeps what the message needs even after the item is gone (the video's title,
    the reason): params, never sentences, so the frontend writes them in the user's language.
    """

    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(40))
    video_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("videos.id", ondelete="SET NULL"), nullable=True
    )
    data: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # set here, to the microsecond: the list is ordered by it
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now()
    )
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
