import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.i18n import Language
from app.models.audience import Audience
from app.models.video import VideoCover, VideoKind, VideoReview
from app.schemas.game import GameRef
from app.schemas.rating import ItemRating
from app.schemas.user import UserCard

# the highest position a game can reach, generously (28 tiles plus passes)
_MAX_POSITION = 400


class VideoMeta(BaseModel):
    """What the browser says about a video it uploads. Duration, size and frame size are read
    from the file itself."""

    model_config = ConfigDict(extra="forbid")

    kind: VideoKind
    title: str = Field(min_length=1, max_length=200)
    range_from: int = Field(ge=0, le=_MAX_POSITION)
    range_to: int = Field(ge=0, le=_MAX_POSITION)
    has_camera: bool = False
    language: Language
    cover: VideoCover = VideoCover.none
    # the background photo of a generated cover: a file name in the frontend's set
    cover_background: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")

    @model_validator(mode="after")
    def _ordered(self) -> "VideoMeta":
        if self.range_from > self.range_to:
            raise ValueError("range_from must not be after range_to")
        if self.cover != VideoCover.generated:
            self.cover_background = None
        return self


class CoverChange(BaseModel):
    """A new cover for a saved video (F4.18), sent with its new file."""

    model_config = ConfigDict(extra="forbid")

    cover: Literal[VideoCover.generated, VideoCover.upload]
    cover_background: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")

    @model_validator(mode="after")
    def _background(self) -> "CoverChange":
        if self.cover != VideoCover.generated:
            self.cover_background = None
        return self


class VideoUpdate(BaseModel):
    """Rename or unpublish. Publishing is a request an admin reviews
    (``POST /videos/{id}/publication``): ``audience: public`` here is refused."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=200)
    audience: Audience | None = None


class VideoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    game_id: uuid.UUID
    owner_id: uuid.UUID
    kind: VideoKind
    title: str
    size: int
    duration: float
    width: int
    height: int
    has_audio: bool
    has_camera: bool
    range_from: int
    range_to: int
    language: Language
    cover: VideoCover = VideoCover.none
    cover_background: str | None = None
    created_at: datetime
    # the caller's level on its game: "edit" (and "owner") rename it and change its cover,
    # "view" watches and downloads
    access: Literal["owner", "edit", "view"] = "owner"
    # publish: the game's owner; unpublish and delete: the game's owner or an admin
    can_publish: bool = False
    can_unpublish: bool = False
    can_delete: bool = False
    # the publication request (specs/access-policy.md): shown to the game's authors and admins
    review: VideoReview | None = None
    review_reason: str | None = None
    review_requested_at: datetime | None = None
    # the game's owner withdraws a pending request; an admin accepts or rejects it
    can_withdraw: bool = False
    can_review: bool = False
    audience: Audience = Audience.private
    published_at: datetime | None = None
    has_poster: bool = False
    poster_url: str | None = None
    # a Capicúa Pick (specs/access-policy.md): ``pick`` shows the seal (public items only);
    # admins pick public content they do not author, and take picks back
    pick: bool = False
    picked_at: datetime | None = None
    can_pick: bool = False
    can_unpick: bool = False
    # who saved it (its file counts in their quota); its authors are its game's
    owner: UserCard | None = None
    # its game, when the caller may open it (a public video of a private game: None)
    game: GameRef | None = None
    rating: ItemRating = ItemRating()


class VideoList(BaseModel):
    videos: list[VideoOut]
    # the caller's space: bytes used by the videos they saved, and their quota
    usage: int
    quota: int
    max_size: int


class ReviewDecision(BaseModel):
    """An admin's answer to a publication request. A rejection needs a reason: the owner
    reads it."""

    model_config = ConfigDict(extra="forbid")

    accept: bool
    reason: str | None = Field(default=None, max_length=1000)

    @field_validator("reason")
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        return value or None
