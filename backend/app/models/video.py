import enum
import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, Enum, Float, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class VideoKind(enum.StrEnum):
    export = "export"  # the replay alone (plain export)
    commentary = "commentary"  # recorded live, with a voice (and a camera)


class Video(Base):
    """A video of a game, made in the browser (F4). The file is in the media storage at
    ``video_key(video)``; this row is its metadata."""

    __tablename__ = "videos"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    game_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), index=True
    )
    # the user who saved it: the file counts in their quota
    owner_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[VideoKind] = mapped_column(Enum(VideoKind, name="video_kind"))
    title: Mapped[str] = mapped_column(String(200))
    # bytes on disk, and what the server read from the file
    size: Mapped[int] = mapped_column(BigInteger)
    duration: Mapped[float] = mapped_column(Float)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    has_audio: Mapped[bool] = mapped_column(Boolean, default=False)
    # what the browser says about it
    has_camera: Mapped[bool] = mapped_column(Boolean, default=False)
    range_from: Mapped[int] = mapped_column(Integer)
    range_to: Mapped[int] = mapped_column(Integer)
    # the language of the cards and captions
    language: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


def video_key(owner_id: uuid.UUID, video_id: uuid.UUID) -> str:
    return f"videos/{owner_id}/{video_id}.mp4"
