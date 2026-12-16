"""Telling users what happened to their content (specs/access-policy.md).

Every notification goes through ``notify``: today it stores an in-app notification; e-mail
(or another channel) will be one more step here, so callers never change.
"""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification, NotificationKind


def notify(
    db: AsyncSession,
    user_id: uuid.UUID,
    kind: NotificationKind,
    *,
    video_id: uuid.UUID | None = None,
    **data: Any,
) -> Notification:
    """Add a notification for ``user_id`` to the session; the caller commits."""
    note = Notification(user_id=user_id, kind=kind.value, video_id=video_id, data=data)
    db.add(note)
    return note
