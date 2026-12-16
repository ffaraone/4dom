"""Backoffice: account management.

Every admin can see the accounts and help with names, passwords and activation. Creating,
promoting and deleting accounts is reserved to the *owner*, the admin bootstrapped from the
environment on first start.
"""

import uuid

from fastapi import APIRouter, status
from sqlalchemy import delete, or_, select

from app.api.deps import DB, CurrentAdmin, CurrentOwner
from app.api.media import delete_files, take_user_videos
from app.core.errors import ApiError
from app.core.security import hash_password
from app.models.game import Game
from app.models.notification import Notification
from app.models.rating import GameRating, VideoRating
from app.models.share import GameShare
from app.models.user import User, UserRole
from app.schemas.user import AdminUserOut, UserCreate, UserUpdate

router = APIRouter(prefix="/admin", tags=["admin"])


async def _check_unique(db: DB, *, email: str | None, username: str | None) -> None:
    if email is not None:
        exists = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if exists:
            raise ApiError(
                status.HTTP_409_CONFLICT,
                "users.email_taken",
                "a user with this e-mail already exists",
            )
    if username is not None:
        exists = (
            await db.execute(select(User).where(User.username == username))
        ).scalar_one_or_none()
        if exists:
            raise ApiError(
                status.HTTP_409_CONFLICT, "users.username_taken", "this username is already taken"
            )


def admin_user_out(user: User) -> AdminUserOut:
    out = AdminUserOut.model_validate(user)
    out.has_password = bool(user.password_hash)
    return out


@router.get("/users", response_model=list[AdminUserOut])
async def list_users(db: DB, _: CurrentAdmin) -> list[AdminUserOut]:
    users = (await db.execute(select(User).order_by(User.created_at))).scalars().all()
    return [admin_user_out(u) for u in users]


@router.post("/users", response_model=AdminUserOut, status_code=status.HTTP_201_CREATED)
async def create_user(payload: UserCreate, db: DB, _: CurrentOwner) -> AdminUserOut:
    email = payload.email.lower()
    await _check_unique(db, email=email, username=payload.username)
    user = User(
        email=email,
        username=payload.username,
        name=payload.name,
        role=payload.role,
        password_hash=hash_password(payload.password) if payload.password else None,
        language=payload.language,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return admin_user_out(user)


@router.patch("/users/{user_id}", response_model=AdminUserOut)
async def update_user(
    user_id: uuid.UUID, payload: UserUpdate, db: DB, admin: CurrentAdmin
) -> AdminUserOut:
    user = await db.get(User, user_id)
    if user is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "users.not_found", "user not found")
    is_self = user.id == admin.id
    if user.is_owner and not is_self:
        raise ApiError(
            status.HTTP_403_FORBIDDEN,
            "users.owner_edited_by_owner_only",
            "the initial admin can only be edited by themselves",
        )
    if is_self and (payload.is_active is False or payload.role == UserRole.user):
        raise ApiError(
            status.HTTP_400_BAD_REQUEST,
            "users.cannot_demote_self",
            "you cannot demote or deactivate yourself",
        )
    if payload.role is not None and payload.role != user.role and not admin.is_owner:
        raise ApiError(
            status.HTTP_403_FORBIDDEN,
            "users.owner_changes_roles_only",
            "only the initial admin can change roles",
        )
    # an admin never blocks another admin (specs/access-policy.md): demote them first
    blocks = payload.is_active is False and user.is_active and not is_self
    if blocks and (payload.role or user.role) == UserRole.admin:
        raise ApiError(
            status.HTTP_403_FORBIDDEN, "users.cannot_block_admin", "an admin cannot be blocked"
        )
    if payload.username is not None and payload.username != user.username:
        await _check_unique(db, email=None, username=payload.username)
        user.username = payload.username
    if payload.name is not None:
        user.name = payload.name
    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.can_import_export is not None:
        user.can_import_export = payload.can_import_export
    if payload.password:
        user.password_hash = hash_password(payload.password)
    if "language" in payload.model_fields_set:
        user.language = payload.language
    await db.commit()
    await db.refresh(user)
    return admin_user_out(user)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(user_id: uuid.UUID, db: DB, owner: CurrentOwner) -> None:
    if user_id == owner.id:
        raise ApiError(
            status.HTTP_400_BAD_REQUEST, "users.cannot_delete_self", "you cannot delete yourself"
        )
    user = await db.get(User, user_id)
    if user is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "users.not_found", "user not found")
    keys = await take_user_videos(db, user.id)
    if user.avatar_key:
        keys.append(user.avatar_key)
    # the database cascades too; this also covers SQLite, which does not by default
    their_games = select(Game.id).where(Game.owner_id == user.id)
    await db.execute(
        delete(GameShare).where(
            or_(GameShare.user_id == user.id, GameShare.game_id.in_(their_games))
        )
    )
    await db.execute(
        delete(GameRating).where(
            or_(GameRating.user_id == user.id, GameRating.game_id.in_(their_games))
        )
    )
    await db.execute(delete(VideoRating).where(VideoRating.user_id == user.id))
    await db.execute(delete(Notification).where(Notification.user_id == user.id))
    await db.delete(user)
    await db.commit()
    delete_files(keys)
