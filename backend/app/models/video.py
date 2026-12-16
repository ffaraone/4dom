import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    event,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.search import fold
from app.db.base import Base
from app.models.audience import AUDIENCE_TYPE, Audience


class VideoKind(enum.StrEnum):
    export = "export"  # the replay alone (plain export)
    commentary = "commentary"  # recorded live, with a voice (and a camera)


class VideoCover(enum.StrEnum):
    """What the video's first 3 seconds show (F4.15, F4.16): its cover is also its poster."""

    none = "none"  # the table from the first frame (videos made before covers too)
    generated = "generated"  # a background photo, the author's avatar, the title, the logo
    upload = "upload"  # the author's picture, with the logo


class VideoReview(enum.StrEnum):
    """Where a publication request stands (specs/access-policy.md). ``None`` on the video: no
    request; an accepted request leaves the video public and the review cleared."""

    pending = "pending"  # waiting for an admin; the video stays private
    rejected = "rejected"  # an admin said no, with a reason the owner sees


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
    title_search: Mapped[str] = mapped_column(String(200), default="", server_default="")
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
    # the cover (F4.15): what the first 3 s show, and the background photo of a generated one
    cover: Mapped[VideoCover] = mapped_column(
        Enum(VideoCover, name="video_cover"), default=VideoCover.none, server_default="none"
    )
    cover_background: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # a still picture for cards (F8.11), at ``poster_key(video)``
    has_poster: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # published on its own (F8.8): its game stays private unless published too
    audience: Mapped[Audience] = mapped_column(
        AUDIENCE_TYPE, default=Audience.private, server_default="private", index=True
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # publishing goes through an admin's review: the request, and the answer
    review: Mapped[VideoReview | None] = mapped_column(
        Enum(VideoReview, name="video_review"), nullable=True, index=True
    )
    review_reason: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    review_requested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    # a Capicúa Pick: chosen by an admin (specs/access-policy.md); shown while it is public
    picked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
    picked_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


@event.listens_for(Video, "before_insert")
@event.listens_for(Video, "before_update")
def _fill_title_search(_mapper, _connection, video: Video) -> None:  # noqa: ANN001
    video.title_search = fold(video.title)


def video_key(owner_id: uuid.UUID, video_id: uuid.UUID) -> str:
    return f"videos/{owner_id}/{video_id}.mp4"


def poster_key(owner_id: uuid.UUID, video_id: uuid.UUID) -> str:
    return f"videos/{owner_id}/{video_id}.jpg"


def video_keys(video: "Video") -> list[str]:
    """Every file of a video: the MP4 and, if any, its poster."""
    keys = [video_key(video.owner_id, video.id)]
    if video.has_poster:
        keys.append(poster_key(video.owner_id, video.id))
    return keys
