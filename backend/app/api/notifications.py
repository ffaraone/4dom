"""The user's in-app notifications (``core.notifications``): newest first."""

from datetime import UTC, datetime

from fastapi import APIRouter
from sqlalchemy import func, select, update

from app.api.deps import DB, CurrentUser
from app.models.notification import Notification
from app.models.user import User
from app.schemas.notification import MarkRead, NotificationList, NotificationOut

router = APIRouter(prefix="/notifications", tags=["notifications"])

# older ones stay stored, but the list shows only the latest
SHOWN = 50


async def _list(db: DB, user: User) -> NotificationList:
    query = (
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc(), Notification.id)
        .limit(SHOWN)
    )
    items = [NotificationOut.model_validate(n) for n in (await db.execute(query)).scalars()]
    unread = await db.scalar(
        select(func.count()).where(Notification.user_id == user.id, Notification.read_at.is_(None))
    )
    return NotificationList(items=items, unread=unread or 0)


@router.get("", response_model=NotificationList)
async def list_notifications(db: DB, user: CurrentUser) -> NotificationList:
    return await _list(db, user)


@router.post("/read", response_model=NotificationList)
async def mark_read(payload: MarkRead, db: DB, user: CurrentUser) -> NotificationList:
    """Mark the given notifications (or all of them) as read; others' are left alone."""
    query = update(Notification).where(
        Notification.user_id == user.id, Notification.read_at.is_(None)
    )
    if payload.ids is not None:
        query = query.where(Notification.id.in_(payload.ids))
    await db.execute(query.values(read_at=datetime.now(UTC)))
    await db.commit()
    return await _list(db, user)
