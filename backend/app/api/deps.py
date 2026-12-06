import uuid
from typing import Annotated

from fastapi import Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User, UserRole

DB = Annotated[AsyncSession, Depends(get_db)]


async def get_current_user(request: Request, db: DB) -> User:
    settings = get_settings()
    token = request.cookies.get(settings.cookie_name)
    if not token:
        auth = request.headers.get("authorization", "")
        if auth.lower().startswith("bearer "):
            token = auth[7:]
    user_id: uuid.UUID | None = decode_access_token(token) if token else None
    if user_id is None:
        raise ApiError(status.HTTP_401_UNAUTHORIZED, "auth.not_authenticated", "not authenticated")
    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise ApiError(status.HTTP_401_UNAUTHORIZED, "auth.not_authenticated", "not authenticated")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def get_current_admin(user: CurrentUser) -> User:
    if user.role != UserRole.admin:
        raise ApiError(status.HTTP_403_FORBIDDEN, "auth.admin_only", "admin only")
    return user


CurrentAdmin = Annotated[User, Depends(get_current_admin)]


async def get_current_owner(user: CurrentAdmin) -> User:
    if not user.is_owner:
        raise ApiError(
            status.HTTP_403_FORBIDDEN, "auth.owner_only", "only the initial admin can do this"
        )
    return user


CurrentOwner = Annotated[User, Depends(get_current_owner)]
