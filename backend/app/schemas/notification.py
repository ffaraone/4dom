import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class NotificationOut(BaseModel):
    """``kind`` and ``data`` are turned into a sentence by the frontend (``data`` holds the
    params: the video's title, an admin's reason)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: str
    # the video it is about, while it still exists
    video_id: uuid.UUID | None = None
    data: dict[str, Any] = {}
    created_at: datetime
    read_at: datetime | None = None


class NotificationList(BaseModel):
    items: list[NotificationOut]
    unread: int


class MarkRead(BaseModel):
    """The notifications to mark as read; none given: all of them."""

    model_config = ConfigDict(extra="forbid")

    ids: list[uuid.UUID] | None = Field(default=None, max_length=200)
