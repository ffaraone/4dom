"""The directory of users, for everyone (F8.14). It never shows e-mail, role or status."""

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.search import fold
from app.models.user import User
from app.schemas.user import UserCard

router = APIRouter(prefix="/users", tags=["users"])


@router.get("", response_model=list[UserCard])
async def list_users(
    db: DB,
    _user: CurrentUser,
    q: Annotated[str, Query(max_length=100)] = "",
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[UserCard]:
    """Active users sorted by name; ``q`` matches the name or the username, ignoring case
    and accents."""
    query = select(User).where(User.is_active.is_(True))
    for word in fold(q).split():
        query = query.where(User.name_search.contains(word, autoescape=True))
    query = query.order_by(User.name, User.id).limit(limit).offset(offset)
    return [UserCard.model_validate(u) for u in (await db.execute(query)).scalars()]
