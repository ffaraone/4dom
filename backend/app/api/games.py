import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, status
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from app.api.deps import DB, CurrentUser
from app.api.media import delete_files, take_game_videos
from app.core.access import (
    Access,
    check_may_rate_game,
    game_access,
    games_shared_with,
    get_game,
    grants,
    is_admin,
    may_moderate,
    pick_fields,
    share_access,
    too_little,
)
from app.core.errors import ApiError, domino_error
from app.core.markdown import excerpt
from app.core.ratings import Tally, mine, tallies
from app.domino.engine import DominoError, Move, Rules, auto_passes, replay, state_to_dict
from app.domino.tiles import Tile
from app.models.audience import Audience
from app.models.game import Game
from app.models.rating import GameRating
from app.models.share import GameShare, SharePermission
from app.models.user import User
from app.schemas.game import (
    GameCreate,
    GameOut,
    GameRef,
    GameSummary,
    GameUpdate,
    MoveIn,
    MoveUpdate,
)
from app.schemas.rating import ItemRating, RatingIn, RatingSummary
from app.schemas.user import UserCard

router = APIRouter(prefix="/games", tags=["games"])


def _hands(game: Game) -> list[list[Tile]]:
    return [[(int(a), int(b)) for a, b in hand] for hand in game.hands]


def _moves(game: Game) -> list[Move]:
    return [Move.from_dict(m) for m in game.moves]


def _rules(game: Game) -> Rules:
    return Rules.from_dict(game.rules)


async def credits(
    db: AsyncSession, games: list[Game], user: User
) -> tuple[dict[uuid.UUID, list[UserCard]], dict[uuid.UUID, ItemRating]]:
    """Per game: its authors (the owner, then the editors by name) and its ratings as the
    caller may see them (F8.27, F8.30)."""
    ids = [g.id for g in games]
    if not ids:
        return {}, {}
    owner_ids = {g.owner_id for g in games}
    found = await db.execute(select(User).where(User.id.in_(owner_ids)))
    owners = {u.id: UserCard.model_validate(u) for u in found.scalars()}
    co_authors: dict[uuid.UUID, list[UserCard]] = {}
    query = (
        select(GameShare.game_id, User)
        .join(User, User.id == GameShare.user_id)
        .where(GameShare.game_id.in_(ids), GameShare.permission == SharePermission.edit)
        .order_by(User.name, User.id)
    )
    for game_id, co_author in (await db.execute(query)).all():
        co_authors.setdefault(game_id, []).append(UserCard.model_validate(co_author))
    counted = await tallies(db, Game, ids)
    my_stars = await mine(db, Game, ids, user.id)

    authors, ratings = {}, {}
    for g in games:
        owner = owners.get(g.owner_id)
        authors[g.id] = ([owner] if owner else []) + co_authors.get(g.id, [])
        is_author = any(a.id == user.id for a in authors[g.id])
        public = g.audience == Audience.public
        shown = public or is_author or is_admin(user)
        summary = counted.get(g.id, Tally()).summary() if shown else RatingSummary()
        ratings[g.id] = ItemRating(
            **summary.model_dump(), mine=my_stars.get(g.id), can_rate=public and not is_author
        )
    return authors, ratings


async def _copied_from(db: AsyncSession, user: User, game: Game) -> GameRef | None:
    if game.copied_from_id is None:
        return None
    original = await db.get(Game, game.copied_from_id)
    if original is None or await game_access(db, user, original) is None:
        return None
    return GameRef.model_validate(original)


async def to_out(db: AsyncSession, game: Game, access: Access, user: User) -> GameOut:
    out = GameOut.model_validate(game)
    out.access = access.name  # type: ignore[assignment]
    out.can_delete = may_moderate(user, access)
    out.can_unpublish = game.audience == Audience.public and may_moderate(user, access)
    authors, ratings = await credits(db, [game], user)
    out.authors = authors[game.id]
    for key, value in pick_fields(user, game).items():
        setattr(out, key, value)
    out.owner = next((a for a in out.authors if a.id == game.owner_id), None)
    out.rating = ratings[game.id]
    out.copied_from = await _copied_from(db, user, game)
    if access == Access.owner:
        query = select(func.count()).select_from(GameShare).where(GameShare.game_id == game.id)
        out.shared_count = (await db.execute(query)).scalar_one()
    rules = _rules(game)
    try:
        out.state = state_to_dict(replay(_hands(game), game.first_seat, _moves(game), rules), rules)
    except DominoError as exc:
        # setup is incomplete (e.g. hands not yet entered); still return the record
        out.state_error = str(exc)
        out.state_error_code = exc.code
        out.state_error_params = exc.params
    return out


def _forced_thinking(move: int) -> ApiError:
    return ApiError(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        "games.forced_thinking",
        "the player had a single possible move: there is no thinking time to record",
        move=move,
    )


def _check_expected(game: Game, expected: int | None) -> None:
    """Refuse a change made on a position the client no longer has (F8.6): another editor
    added or removed moves since the client loaded the game."""
    if expected is not None and expected != len(game.moves):
        raise ApiError(
            status.HTTP_409_CONFLICT,
            "games.stale",
            "the game changed since it was loaded",
            moves=len(game.moves),
        )


Scope = Literal["mine", "shared", "all"]


@router.get("", response_model=list[GameSummary])
async def list_games(db: DB, user: CurrentUser, scope: Scope = "mine") -> list[GameSummary]:
    """``mine``: the user's own games; ``shared``: games shared with them; ``all``: every
    game (admins only, who see the games they hold no grant on read-only)."""
    rows: list[tuple[Game, Access]]
    if scope == "shared":
        query = games_shared_with(user).order_by(Game.updated_at.desc())
        rows = [(g, share_access(p)) for g, p in (await db.execute(query)).all()]
    else:
        if scope == "all" and not is_admin(user):
            raise ApiError(status.HTTP_403_FORBIDDEN, "auth.admin_only", "admin only")
        query = select(Game).order_by(Game.updated_at.desc())
        if scope == "mine":
            query = query.where(Game.owner_id == user.id)
        games = list((await db.execute(query)).scalars().all())
        levels = await grants(db, user, games)
        rows = [(g, levels[g.id]) for g in games]
    return await summaries(db, rows, user)


async def summaries(
    db: AsyncSession, rows: list[tuple[Game, Access]], user: User, *, with_state: bool = False
) -> list[GameSummary]:
    """Game list rows, with authors, ratings and share counts. ``with_state`` adds how the
    hand stands (a replay per game: for short pages such as Explore)."""
    authors, ratings = await credits(db, [g for g, _ in rows], user)
    owned_ids = [g.id for g, a in rows if a == Access.owner]
    counts: dict[uuid.UUID, int] = {}
    if owned_ids:
        query = (
            select(GameShare.game_id, func.count())
            .where(GameShare.game_id.in_(owned_ids))
            .group_by(GameShare.game_id)
        )
        counts = {gid: n for gid, n in (await db.execute(query)).all()}

    out = []
    for g, access in rows:
        summary = GameSummary.model_validate(g)
        summary.move_count = len(g.moves)
        summary.excerpt = excerpt(g.description)
        summary.access = access.name  # type: ignore[assignment]
        summary.can_delete = may_moderate(user, access)
        summary.can_unpublish = g.audience == Audience.public and may_moderate(user, access)
        summary.authors = authors[g.id]
        for key, value in pick_fields(user, g).items():
            setattr(summary, key, value)
        summary.owner = next((a for a in summary.authors if a.id == g.owner_id), None)
        summary.rating = ratings[g.id]
        summary.shared_count = counts.get(g.id, 0)
        if with_state:
            try:
                state = replay(_hands(g), g.first_seat, _moves(g), _rules(g))
                summary.status = state.status
                summary.result = state_to_dict(state, _rules(g))["result"]
            except DominoError:
                summary.status = None
        out.append(summary)
    return out


@router.post("", response_model=GameOut, status_code=status.HTTP_201_CREATED)
async def create_game(payload: GameCreate, db: DB, user: CurrentUser) -> GameOut:
    game = Game(
        owner_id=user.id,
        title=payload.title,
        description=payload.description,
        players=payload.players,
        hands=payload.hands,
        first_seat=payload.first_seat,
        rules=payload.rules.model_dump(),
        layout=payload.layout,
        moves=[],
    )
    db.add(game)
    await db.commit()
    await db.refresh(game)
    return await to_out(db, game, Access.owner, user)


@router.get("/{game_id}", response_model=GameOut)
async def read_game(game_id: uuid.UUID, db: DB, user: CurrentUser) -> GameOut:
    game, access = await get_game(db, user, game_id, Access.view)
    return await to_out(db, game, access, user)


@router.patch("/{game_id}", response_model=GameOut)
async def update_game(
    game_id: uuid.UUID, payload: GameUpdate, db: DB, user: CurrentUser
) -> GameOut:
    """Editors change everything but the audience. The owner publishes and unpublishes;
    an admin may only unpublish (moderation): a request that changes nothing else."""
    game, access = await get_game(db, user, game_id, Access.view)
    changed = payload.model_dump(exclude_unset=True)
    if changed.keys() - {"audience"} and access < Access.edit:
        raise too_little(access)
    if payload.audience is not None and payload.audience != game.audience:
        unpublishes = payload.audience == Audience.private
        if access < Access.owner and not (unpublishes and may_moderate(user, access)):
            raise too_little(access)
    setup_fields = {"hands", "first_seat", "rules"}
    changed = payload.model_dump(exclude_unset=True)
    if game.moves and setup_fields & changed.keys():
        raise ApiError(
            status.HTTP_409_CONFLICT,
            "games.locked",
            "reset the moves before changing hands, first player or rules",
        )
    if payload.title is not None:
        game.title = payload.title
    if "description" in payload.model_fields_set:
        game.description = payload.description
    if payload.players is not None:
        game.players = payload.players
    if payload.hands is not None:
        game.hands = payload.hands
    if payload.first_seat is not None:
        game.first_seat = payload.first_seat
    if payload.rules is not None:
        game.rules = payload.rules.model_dump()
    if payload.layout is not None:
        game.layout = payload.layout
    if payload.audience is not None:
        game.audience = payload.audience
        if payload.audience == Audience.public and game.published_at is None:
            game.published_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(game)
    return await to_out(db, game, access, user)


@router.delete("/{game_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_game(game_id: uuid.UUID, db: DB, user: CurrentUser) -> None:
    """The owner deletes the game, or an admin (moderation)."""
    game, _ = await get_game(db, user, game_id, Access.owner, moderation=True)
    keys = await take_game_videos(db, game.id)
    # the database cascades too; this also covers SQLite, which does not by default
    await db.execute(delete(GameShare).where(GameShare.game_id == game.id))
    await db.execute(delete(GameRating).where(GameRating.game_id == game.id))
    await db.execute(update(Game).where(Game.copied_from_id == game.id).values(copied_from_id=None))
    await db.delete(game)
    await db.commit()
    delete_files(keys)


@router.post("/{game_id}/copy", response_model=GameOut, status_code=status.HTTP_201_CREATED)
async def copy_game(game_id: uuid.UUID, db: DB, user: CurrentUser) -> GameOut:
    """A private copy for the caller (F8.17): setup, moves and display, not videos or shares.
    Only for a game the caller may edit: seeing a game (shared read-only, or published) is not
    enough, so nobody builds a library out of other people's games."""
    game, access = await get_game(db, user, game_id, Access.view)
    if access < Access.edit:
        raise ApiError(status.HTTP_403_FORBIDDEN, "games.read_only", "you can only view this game")
    copy = Game(
        owner_id=user.id,
        title=game.title,
        description=game.description,
        players=list(game.players),
        hands=[list(h) for h in game.hands],
        first_seat=game.first_seat,
        rules=dict(game.rules),
        moves=[dict(m) for m in game.moves],
        layout=dict(game.layout),
        copied_from_id=game.id,
    )
    db.add(copy)
    await db.commit()
    await db.refresh(copy)
    return await to_out(db, copy, Access.owner, user)


@router.post("/{game_id}/moves", response_model=GameOut)
async def play_move(game_id: uuid.UUID, payload: MoveIn, db: DB, user: CurrentUser) -> GameOut:
    game, access = await get_game(db, user, game_id, Access.edit, lock=True)
    _check_expected(game, payload.expected_moves)
    hands, moves, rules = _hands(game), _moves(game), _rules(game)
    try:
        state = replay(hands, game.first_seat, moves, rules)
    except DominoError as exc:
        raise ApiError(
            status.HTTP_409_CONFLICT,
            "games.invalid_setup",
            f"game setup is invalid: {exc}",
            reason=exc.code,
            **exc.params,
        ) from exc
    if payload.thinking != "N" and state.is_forced(rules):
        raise _forced_thinking(len(moves) + 1)
    seat = payload.seat if payload.seat is not None else state.current_seat
    tile = tuple(payload.tile) if payload.tile else None
    move = Move(seat=seat, tile=tile, end=payload.end, thinking=payload.thinking)  # type: ignore[arg-type]
    try:
        state = replay(hands, game.first_seat, [*moves, move], rules)
    except DominoError as exc:
        raise domino_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc) from exc
    added = [move]
    if payload.auto_pass:
        added += auto_passes(state, rules, len(moves) + 1)
    game.moves = [*game.moves, *(m.to_dict() for m in added)]
    flag_modified(game, "moves")
    await db.commit()
    await db.refresh(game)
    return await to_out(db, game, access, user)


@router.patch("/{game_id}/moves/{index}", response_model=GameOut)
async def update_move(
    game_id: uuid.UUID, index: int, payload: MoveUpdate, db: DB, user: CurrentUser
) -> GameOut:
    """Change the thinking level recorded for an existing move (1-based index)."""
    game, access = await get_game(db, user, game_id, Access.edit)
    if not 1 <= index <= len(game.moves):
        raise ApiError(status.HTTP_404_NOT_FOUND, "games.move_not_found", "move not found")
    if payload.thinking != "N":
        try:
            state = replay(_hands(game), game.first_seat, _moves(game), _rules(game))
        except DominoError:
            state = None  # an invalid game: nothing to check against
        if state is not None and index - 1 in state.forced_moves:
            raise _forced_thinking(index)
    moves = [dict(m) for m in game.moves]
    moves[index - 1]["thinking"] = payload.thinking
    game.moves = moves
    flag_modified(game, "moves")
    await db.commit()
    await db.refresh(game)
    return await to_out(db, game, access, user)


@router.delete("/{game_id}/moves/last", response_model=GameOut)
async def undo_move(
    game_id: uuid.UUID,
    db: DB,
    user: CurrentUser,
    auto_pass: bool = False,
    auto_play: bool = False,
    expected_moves: int | None = None,
) -> GameOut:
    """Remove the last move. With ``auto_pass``, first remove the trailing passes of players
    who held no tile that fits (the ones automatic passing adds), then the move before them.
    ``auto_play`` does the same with the trailing tiles played by players who had a single
    possible move (the ones the client plays automatically)."""
    game, access = await get_game(db, user, game_id, Access.edit, lock=True)
    _check_expected(game, expected_moves)
    if not game.moves:
        raise ApiError(status.HTTP_409_CONFLICT, "games.no_move_to_undo", "no move to undo")
    keep = len(game.moves)
    if auto_pass or auto_play:
        try:
            state = replay(_hands(game), game.first_seat, _moves(game), _rules(game))
            forced = set(state.forced_moves)
        except DominoError:
            forced = set()

        def automatic(move: dict) -> bool:
            return auto_pass if move.get("tile") is None else auto_play

        while keep > 1 and keep - 1 in forced and automatic(game.moves[keep - 1]):
            keep -= 1
    game.moves = game.moves[: keep - 1]
    flag_modified(game, "moves")
    await db.commit()
    await db.refresh(game)
    return await to_out(db, game, access, user)


@router.post("/{game_id}/moves/reset", response_model=GameOut)
async def reset_moves(
    game_id: uuid.UUID, db: DB, user: CurrentUser, expected_moves: int | None = None
) -> GameOut:
    game, access = await get_game(db, user, game_id, Access.edit, lock=True)
    _check_expected(game, expected_moves)
    game.moves = []
    flag_modified(game, "moves")
    await db.commit()
    await db.refresh(game)
    return await to_out(db, game, access, user)


@router.put("/{game_id}/rating", response_model=GameOut)
async def rate_game(game_id: uuid.UUID, payload: RatingIn, db: DB, user: CurrentUser) -> GameOut:
    """Rate a public game from 1 to 5 stars, or change your rating (F8.26)."""
    game, access = await get_game(db, user, game_id, Access.view)
    await check_may_rate_game(db, user, game)
    rating = await db.get(GameRating, (game.id, user.id))
    if rating is None:
        db.add(GameRating(game_id=game.id, user_id=user.id, stars=payload.stars))
    else:
        rating.stars = payload.stars
    await db.commit()
    await db.refresh(game)
    return await to_out(db, game, access, user)


@router.delete("/{game_id}/rating", response_model=GameOut)
async def unrate_game(game_id: uuid.UUID, db: DB, user: CurrentUser) -> GameOut:
    """Remove your rating; nothing to remove is not an error."""
    game, access = await get_game(db, user, game_id, Access.view)
    await db.execute(
        delete(GameRating).where(GameRating.game_id == game.id, GameRating.user_id == user.id)
    )
    await db.commit()
    await db.refresh(game)
    return await to_out(db, game, access, user)
