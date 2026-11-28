"""Backoffice: account management.

Every admin can see the accounts and help with names, passwords and activation. Creating,
promoting and deleting accounts is reserved to the *owner*, the admin bootstrapped from the
environment on first start.
"""

import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.auth import user_out
from app.api.deps import DB, CurrentAdmin, CurrentOwner
from app.core.security import hash_password
from app.models.user import User, UserRole
from app.schemas.user import UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/admin", tags=["admin"])


async def _check_unique(db: DB, *, email: str | None, username: str | None) -> None:
    if email is not None:
        exists = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if exists:
            raise HTTPException(status.HTTP_409_CONFLICT, "a user with this e-mail already exists")
    if username is not None:
        exists = (
            await db.execute(select(User).where(User.username == username))
        ).scalar_one_or_none()
        if exists:
            raise HTTPException(status.HTTP_409_CONFLICT, "this username is already taken")


@router.get("/users", response_model=list[UserOut])
async def list_users(db: DB, _: CurrentAdmin) -> list[UserOut]:
    users = (await db.execute(select(User).order_by(User.created_at))).scalars().all()
    return [user_out(u) for u in users]


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def create_user(payload: UserCreate, db: DB, _: CurrentOwner) -> UserOut:
    email = payload.email.lower()
    await _check_unique(db, email=email, username=payload.username)
    user = User(
        email=email,
        username=payload.username,
        name=payload.name,
        role=payload.role,
        password_hash=hash_password(payload.password) if payload.password else None,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user_out(user)


@router.patch("/users/{user_id}", response_model=UserOut)
async def update_user(
    user_id: uuid.UUID, payload: UserUpdate, db: DB, admin: CurrentAdmin
) -> UserOut:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "user not found")
    is_self = user.id == admin.id
    if user.is_owner and not is_self:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "the initial admin can only be edited by themselves"
        )
    if is_self and (payload.is_active is False or payload.role == UserRole.user):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "you cannot demote or deactivate yourself")
    if payload.role is not None and payload.role != user.role and not admin.is_owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "only the initial admin can change roles")
    if payload.username is not None and payload.username != user.username:
        await _check_unique(db, email=None, username=payload.username)
        user.username = payload.username
    if payload.name is not None:
        user.name = payload.name
    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.password:
        user.password_hash = hash_password(payload.password)
    await db.commit()
    await db.refresh(user)
    return user_out(user)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(user_id: uuid.UUID, db: DB, owner: CurrentOwner) -> None:
    if user_id == owner.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "you cannot delete yourself")
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "user not found")
    await db.delete(user)
    await db.commit()
