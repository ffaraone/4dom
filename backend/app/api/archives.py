"""Export a game to a ZIP file and import one (``core/archive.py`` has the format).

Both are for the users an admin switched them on for, and for admins
(``core.access.may_import_export``). The game's **owner** exports it, and any admin exports
any game (moderation): the archive holds the game and every video of it, files included.
Importing makes the archive a new game of the importer's, with its videos,
and **nothing of it is public**: the game and its videos are private, no publication request
is carried over, and there are no shares or ratings. The imported videos count in the
importer's quota, like videos they saved.
"""

import uuid
import zipfile
from collections.abc import AsyncIterator
from datetime import UTC, datetime

from fastapi import APIRouter, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from sqlalchemy import select
from starlette.background import BackgroundTask

from app.api.deps import DB, CurrentUser
from app.api.games import to_out
from app.api.videos import MB, quota_exceeded, quota_usage, video_limits
from app.core.access import Access, check_may_import_export, get_game
from app.core.archive import (
    POSTER_MAX,
    Archive,
    ArchiveError,
    game_data,
    video_data,
    write_archive,
)
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.images import NotAnImage, poster_jpeg
from app.core.mp4 import NotMp4, read_mp4
from app.core.storage import TooLarge, download_name, get_storage
from app.domino.engine import DominoError, Move, Rules, replay
from app.models.game import Game
from app.models.video import Video, poster_key, video_key
from app.schemas.game import GameOut

router = APIRouter(prefix="/games", tags=["games"])

# besides the videos, an archive holds the game data and the posters
ARCHIVE_EXTRA = 32 * MB
CHUNK = MB


def _archive_error(exc: ArchiveError) -> ApiError:
    code = status.HTTP_413_CONTENT_TOO_LARGE if exc.code == "archives.too_large" else 422
    return ApiError(code, exc.code, str(exc), **exc.params)


@router.get("/{game_id}/export")
async def export_game(game_id: uuid.UUID, db: DB, user: CurrentUser) -> FileResponse:
    """The game as a ZIP file: manifest, game data, videos and their posters. The game's
    owner (not its editors), or any admin."""
    game, _ = await get_game(db, user, game_id, Access.owner, moderation=True)
    check_may_import_export(user)
    query = select(Video).where(Video.game_id == game.id).order_by(Video.created_at)
    storage = get_storage()
    videos = []
    for v in (await db.execute(query)).scalars():
        mp4 = storage.path(video_key(v.owner_id, v.id))
        if not mp4.is_file():
            continue  # a file lost on disk: export the rest
        poster = storage.path(poster_key(v.owner_id, v.id))
        videos.append((video_data(v), mp4, poster if v.has_poster and poster.is_file() else None))

    path = storage.path(f"exports/{uuid.uuid4()}.zip")
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        await run_in_threadpool(
            write_archive,
            path,
            game_data(game),
            videos,
            exported_at=datetime.now(UTC),
            app_version=get_settings().version,
        )
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return FileResponse(
        path,
        media_type="application/zip",
        filename=download_name(game.title, "zip", "game"),
        content_disposition_type="attachment",
        headers={"Cache-Control": "private, no-store"},
        background=BackgroundTask(path.unlink, missing_ok=True),
    )


async def _entry_chunks(archive: Archive, name: str) -> AsyncIterator[bytes]:
    """An archive entry, read a piece at a time off the event loop."""
    f = await run_in_threadpool(archive.open, name)
    try:
        while chunk := await run_in_threadpool(f.read, CHUNK):
            yield chunk
    finally:
        f.close()


def _check_moves(archive: Archive) -> list[dict]:
    """The moves, replayed: an archive cannot bring an illegal hand. A thinking time on a
    move the player was forced to make (a single possible move) is dropped, as the editor
    does not record one."""
    data = archive.game
    moves = [Move.from_dict(m.model_dump()) for m in data.moves]
    if not moves:
        return []
    rules = Rules.from_dict(data.rules.model_dump())
    hands = [[(int(a), int(b)) for a, b in h] for h in data.hands]
    try:
        state = replay(hands, data.first_seat, moves, rules)
    except DominoError as exc:
        raise ApiError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "archives.invalid_game",
            f"the game in the archive is invalid: {exc}",
            reason=exc.code,
            **exc.params,
        ) from exc
    out = [m.to_dict() for m in moves]
    for index in state.forced_moves:
        out[index]["thinking"] = "N"
    return out


@router.post("/import", response_model=GameOut, status_code=status.HTTP_201_CREATED)
async def import_game(request: Request, db: DB, user: CurrentUser) -> GameOut:
    """A new private game of the caller's from an archive made by ``export``. The body is
    the ZIP file itself. Videos come in private, counted in the caller's quota."""
    check_may_import_export(user)
    max_size, quota = video_limits()
    used = await quota_usage(db, user)
    room = max(0, quota - used)
    limit = room + ARCHIVE_EXTRA
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > limit:
        raise quota_exceeded(used, quota)

    storage = get_storage()
    try:
        upload = await storage.save(f"imports/{uuid.uuid4()}.zip", request.stream(), limit)
    except TooLarge as exc:
        raise quota_exceeded(used, quota) from exc
    saved: list[str] = []  # keys of the files stored so far, removed if anything fails
    try:
        try:
            archive = await run_in_threadpool(Archive, upload, max_size)
        except ArchiveError as exc:
            raise _archive_error(exc) from exc
        try:
            if archive.video_bytes() > room:
                raise quota_exceeded(used, quota)
            game = await _import(db, user.id, archive, max_size, saved)
        finally:
            archive.close()
        await db.commit()
    except BaseException:
        for key in saved:
            storage.delete(key)
        raise
    finally:
        upload.unlink(missing_ok=True)
    await db.refresh(game)
    return await to_out(db, game, Access.owner, user)


async def _import(
    db: DB, owner_id: uuid.UUID, archive: Archive, max_size: int, saved: list[str]
) -> Game:
    """Add the game and its videos (not committed), storing the files; ``saved`` collects
    their keys as they are stored."""
    data = archive.game
    game = Game(
        id=uuid.uuid4(),
        owner_id=owner_id,
        title=data.title,
        description=data.description,
        players=data.players,
        hands=data.hands,
        first_seat=data.first_seat,
        rules=data.rules.model_dump(),
        moves=_check_moves(archive),
        layout=data.layout,
    )
    db.add(game)
    await db.flush()  # the videos point at it
    storage = get_storage()
    for meta in archive.manifest.videos:
        video_id = uuid.uuid4()
        key = video_key(owner_id, video_id)
        try:
            # the archive checked the declared size; the entry cannot grow past it
            temp = await storage.save(key, _entry_chunks(archive, meta.file), max_size)
        except (OSError, zipfile.BadZipFile, TooLarge) as exc:  # bad CRC, truncated entry
            raise _invalid_video(meta.file) from exc
        try:
            info = await run_in_threadpool(read_mp4, temp)
            if not info.has_video:
                raise NotMp4("no video track")
        except NotMp4 as exc:
            temp.unlink(missing_ok=True)
            raise _invalid_video(meta.file) from exc
        size = storage.commit(temp, key)
        saved.append(key)

        has_poster = False
        if meta.poster is not None:
            try:
                raw = await run_in_threadpool(archive.read, meta.poster, POSTER_MAX)
                jpeg = await run_in_threadpool(poster_jpeg, raw)
            except (ArchiveError, NotAnImage) as exc:
                raise _invalid_video(meta.poster) from exc
            pkey = poster_key(owner_id, video_id)
            storage.commit(await storage.save(pkey, _one(jpeg), len(jpeg)), pkey)
            saved.append(pkey)
            has_poster = True

        # when it was first saved, so the videos keep their order (else the database's now())
        when = {} if meta.created_at is None else {"created_at": meta.created_at}
        db.add(
            Video(
                id=video_id,
                game_id=game.id,
                owner_id=owner_id,
                kind=meta.kind,
                title=meta.title,
                size=size,
                duration=round(info.duration, 3),
                width=info.width,
                height=info.height,
                has_audio=info.has_audio,
                has_camera=meta.has_camera,
                range_from=meta.range_from,
                range_to=meta.range_to,
                language=meta.language,
                cover=meta.cover,
                cover_background=meta.cover_background,
                has_poster=has_poster,
                **when,
            )
        )
    return game


async def _one(data: bytes) -> AsyncIterator[bytes]:
    yield data


def _invalid_video(name: str) -> ApiError:
    return ApiError(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        "archives.invalid_video",
        f"{name} is not a valid video or picture",
        file=name,
    )
