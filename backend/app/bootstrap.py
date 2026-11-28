"""Create the first admin account from the environment when the user table is empty."""

import logging

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.user import User, UserRole

log = logging.getLogger(__name__)


async def ensure_bootstrap_admin(db: AsyncSession) -> None:
    settings = get_settings()
    if not (settings.admin_email and settings.admin_password):
        return
    count = (await db.execute(select(func.count()).select_from(User))).scalar_one()
    if count:
        return
    db.add(
        User(
            email=settings.admin_email.lower(),
            name=settings.admin_name,
            role=UserRole.admin,
            password_hash=hash_password(settings.admin_password),
        )
    )
    await db.commit()
    log.info("created bootstrap admin %s", settings.admin_email)
