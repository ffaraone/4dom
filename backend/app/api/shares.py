"""Sharing a game with other users, read-only or for edit (F8.1, F8.5)."""

import uuid

from fastapi import APIRouter, status
from sqlalchemy import delete, select

from app.api.deps import DB, CurrentUser
from app.core.access import Access, get_game
from app.core.errors import ApiError
from app.models.rating import GameRating
from app.models.share import GameShare, SharePermission
from app.models.user import User
from app.schemas.share import ShareIn, ShareOut
from app.schemas.user import UserCard

router = APIRouter(prefix="/games/{game_id}/shares", tags=["shares"])


def _out(share: GameShare, user: User) -> ShareOut:
    return ShareOut(
        user=UserCard.model_validate(user),
        permission=share.permission,
        co_author=share.co_author,
        created_at=share.created_at,
    )


@router.get("", response_model=list[ShareOut])
async def list_shares(game_id: uuid.UUID, db: DB, user: CurrentUser) -> list[ShareOut]:
    game, _ = await get_game(db, user, game_id, Access.owner)
    query = (
        select(GameShare, User)
        .join(User, User.id == GameShare.user_id)
        .where(GameShare.game_id == game.id)
        .order_by(User.name)
    )
    return [_out(share, u) for share, u in (await db.execute(query)).all()]


@router.put("/{user_id}", response_model=ShareOut)
async def put_share(
    game_id: uuid.UUID, user_id: uuid.UUID, payload: ShareIn, db: DB, user: CurrentUser
) -> ShareOut:
    """Share the game with a user, or change the permission of an existing share. A co-author
    needs an edit share; a view share is never a co-author's. Crediting a co-author removes a
    rating they gave the game, since authors do not rate their own content."""
    if payload.co_author and payload.permission != SharePermission.edit:
        raise ApiError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "shares.co_author_needs_edit",
            "only an editor can be a co-author",
        )
    game, _ = await get_game(db, user, game_id, Access.owner)
    target = await db.get(User, user_id)
    if target is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "users.not_found", "user not found")
    if target.id == game.owner_id or not target.is_active:
        raise ApiError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "shares.invalid_user",
            "a game cannot be shared with its owner or an inactive account",
        )
    share = await db.get(GameShare, (game.id, target.id))
    if share is None:
        share = GameShare(game_id=game.id, user_id=target.id, created_by=user.id, co_author=False)
        db.add(share)
    share.permission = payload.permission
    if payload.co_author is not None:
        share.co_author = payload.co_author
    if share.permission != SharePermission.edit:
        share.co_author = False
    if share.co_author:
        await db.execute(
            delete(GameRating).where(GameRating.game_id == game.id, GameRating.user_id == target.id)
        )
    await db.commit()
    await db.refresh(share)
    return _out(share, target)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_share(game_id: uuid.UUID, user_id: uuid.UUID, db: DB, user: CurrentUser) -> None:
    """The owner removes a share; a user leaves a game shared with them."""
    need = Access.view if user_id == user.id else Access.owner
    game, _ = await get_game(db, user, game_id, need)
    share = await db.get(GameShare, (game.id, user_id))
    if share is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "shares.not_found", "share not found")
    await db.delete(share)
    await db.commit()
