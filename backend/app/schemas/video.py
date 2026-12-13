import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.i18n import Language
from app.models.video import VideoKind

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

    @model_validator(mode="after")
    def _ordered(self) -> "VideoMeta":
        if self.range_from > self.range_to:
            raise ValueError("range_from must not be after range_to")
        return self


class VideoUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)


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
    created_at: datetime
    # what the caller may do: "owner" renames and deletes, "view" watches and downloads
    access: Literal["owner", "view"] = "owner"


class VideoList(BaseModel):
    videos: list[VideoOut]
    # the caller's space: bytes used by the videos they saved, and their quota
    usage: int
    quota: int
    max_size: int
