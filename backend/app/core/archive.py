"""A game as a ZIP file, to take it out of the app and bring it back (export and import).

The archive holds:

- ``manifest.json``: what the file is (``format``, ``version``), when and by which version of
  the app it was made, where the game data is, and the videos with their metadata;
- ``game.json``: the game itself (title, description, players, hands, first player, rules,
  moves and display settings);
- ``videos/<n>.mp4`` and, when the video has one, its poster ``videos/<n>.jpg``.

Nothing about people is in it: no owner, shares, audience or ratings. Whoever imports the
file owns the copy, and nothing of it is public (``api/archives.py``).

Reading never trusts the file: names come from the manifest and are looked up in the ZIP (it
is never extracted to disk), every entry has a size limit checked before it is read, and the
game data goes through the same checks as the API's.
"""

import json
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.domino.tiles import parse_tile
from app.schemas.game import GameCreate, Thinking, TileIn
from app.schemas.video import VideoMeta

FORMAT = "capicua-game"
VERSION = 1
MANIFEST = "manifest.json"
GAME = "game.json"

MB = 1024 * 1024
# generous limits for the small entries: a game is a few kB, a poster at most 1280 px wide
MANIFEST_MAX = 1 * MB
GAME_MAX = 2 * MB
POSTER_MAX = 5 * MB
MAX_ENTRIES = 1000
MAX_VIDEOS = 200


class ArchiveError(Exception):
    """The file is not a game archive this app can read. ``code`` is the API error code."""

    def __init__(self, code: str, message: str, **params: Any) -> None:
        super().__init__(message)
        self.code = code
        self.params = params


class ArchivedMove(BaseModel):
    seat: int = Field(ge=0, le=3)
    tile: TileIn | None = None
    end: int | None = Field(default=None, ge=0, le=1)
    thinking: Thinking = "N"

    @field_validator("tile")
    @classmethod
    def normalise_tile(cls, tile: TileIn | None):
        return None if tile is None else list(parse_tile(tile))


class ArchivedGame(GameCreate):
    """``game.json``: a new game's fields, plus its moves."""

    moves: list[ArchivedMove] = Field(default=[], max_length=1000)


class ArchivedVideo(VideoMeta):
    """A video in the manifest: its metadata as the browser sent it when it was saved, and
    where its files are in the archive. Size, length and frame size are read from the file."""

    file: str = Field(min_length=1, max_length=200)
    poster: str | None = Field(default=None, min_length=1, max_length=200)
    # when it was saved: kept, so the videos stay in their order
    created_at: datetime | None = None


class Manifest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    format: Literal["capicua-game"]
    version: int
    exported_at: datetime | None = None
    app_version: str | None = None
    game: str = GAME
    videos: list[ArchivedVideo] = Field(default=[], max_length=MAX_VIDEOS)


def _invalid(file: str, message: str) -> ArchiveError:
    return ArchiveError("archives.invalid_archive", f"{file}: {message}", file=file)


class Archive:
    """An archive opened for reading, already checked: ``manifest`` and ``game`` are valid,
    and every file the manifest names is in the ZIP within its size limit."""

    def __init__(self, path: Path, max_video: int) -> None:
        try:
            self.zip = zipfile.ZipFile(path)
        except (zipfile.BadZipFile, OSError) as exc:
            raise ArchiveError("archives.not_archive", "not a ZIP file") from exc
        try:
            self._check(max_video)
        except BaseException:
            self.zip.close()
            raise

    def _check(self, max_video: int) -> None:
        infos = self.zip.infolist()
        if len(infos) > MAX_ENTRIES:
            raise _invalid(MANIFEST, "too many files")
        self.entries = {i.filename: i for i in infos if not i.is_dir()}
        try:
            raw = json.loads(self.read(MANIFEST, MANIFEST_MAX))
        except (ValueError, UnicodeDecodeError) as exc:
            raise _invalid(MANIFEST, "not JSON") from exc
        if not isinstance(raw, dict) or raw.get("format") != FORMAT:
            raise ArchiveError("archives.not_archive", "not a game archive")
        if raw.get("version") != VERSION:
            # a later version of the app made it: refuse rather than half-read it
            raise ArchiveError(
                "archives.unsupported_version",
                "unsupported archive version",
                version=str(raw.get("version")),
            )
        try:
            self.manifest = Manifest.model_validate(raw)
        except ValidationError as exc:
            raise _invalid(MANIFEST, str(exc)) from exc
        try:
            data = json.loads(self.read(self.manifest.game, GAME_MAX))
            self.game = ArchivedGame.model_validate(data)
        except (ValueError, UnicodeDecodeError) as exc:  # ValidationError is a ValueError
            raise _invalid(self.manifest.game, str(exc)) from exc
        for video in self.manifest.videos:
            self.info(video.file, max_video)
            if video.poster is not None:
                self.info(video.poster, POSTER_MAX)

    def info(self, name: str, limit: int) -> zipfile.ZipInfo:
        info = self.entries.get(name)
        if info is None:
            raise _invalid(name, "missing")
        if info.file_size > limit:
            raise ArchiveError(
                "archives.too_large", f"{name} is too large", file=name, max_mb=limit // MB
            )
        return info

    def read(self, name: str, limit: int) -> bytes:
        """The whole entry; the declared size bounds what is decompressed."""
        try:
            return self.zip.read(self.info(name, limit))
        except (zipfile.BadZipFile, OSError) as exc:  # a bad CRC, a truncated file
            raise _invalid(name, "damaged") from exc

    def open(self, name: str):  # noqa: ANN201 - a ZipExtFile
        return self.zip.open(self.entries[name])

    def video_bytes(self) -> int:
        return sum(self.entries[v.file].file_size for v in self.manifest.videos)

    def close(self) -> None:
        self.zip.close()


def game_data(game: Any) -> dict[str, Any]:
    """``game.json`` for a ``Game`` row."""
    return {
        "title": game.title,
        "description": game.description,
        "players": list(game.players),
        "hands": [list(h) for h in game.hands],
        "first_seat": game.first_seat,
        "rules": dict(game.rules),
        "moves": [dict(m) for m in game.moves],
        "layout": dict(game.layout),
    }


def video_data(video: Any) -> dict[str, Any]:
    """A video's metadata in the manifest (without its file names)."""
    return {
        "kind": video.kind.value,
        "title": video.title,
        "range_from": video.range_from,
        "range_to": video.range_to,
        "has_camera": video.has_camera,
        "language": video.language,
        "cover": video.cover.value,
        "cover_background": video.cover_background,
        "created_at": video.created_at.isoformat(),
    }


def write_archive(
    path: Path,
    game: dict[str, Any],
    videos: list[tuple[dict[str, Any], Path, Path | None]],
    *,
    exported_at: datetime,
    app_version: str,
) -> None:
    """Write the archive of ``game`` (``game_data``) and its ``videos``: each one's metadata
    (``video_data``), its MP4 and its poster, if any. The videos are stored as they are
    (MP4 and JPEG do not compress); the JSON files are deflated."""
    listed = []
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as out:
        for n, (meta, mp4, poster) in enumerate(videos, start=1):
            entry = {**meta, "file": f"videos/{n}.mp4", "poster": None}
            out.write(mp4, entry["file"], compress_type=zipfile.ZIP_STORED)
            if poster is not None:
                entry["poster"] = f"videos/{n}.jpg"
                out.write(poster, entry["poster"], compress_type=zipfile.ZIP_STORED)
            listed.append(entry)
        manifest = {
            "format": FORMAT,
            "version": VERSION,
            "exported_at": exported_at.isoformat(),
            "app_version": app_version,
            "game": GAME,
            "videos": listed,
        }
        out.writestr(GAME, json.dumps(game, ensure_ascii=False, indent=2))
        out.writestr(MANIFEST, json.dumps(manifest, ensure_ascii=False, indent=2))
