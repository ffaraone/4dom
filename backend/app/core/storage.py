"""Where saved files live (F4: videos). The database holds the metadata, this the bytes.

``Storage`` is the interface; ``LocalStorage`` keeps the files in ``FOURDOM_MEDIA_DIR``. An
S3-compatible backend can implement the same methods later.
"""

import os
import re
import unicodedata
import uuid
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Protocol

from app.core.config import get_settings

PART_SUFFIX = ".part"


def download_name(title: str, extension: str, fallback: str) -> str:
    """A safe file name for a download: the title in plain lower-case ASCII, with dashes."""
    ascii_title = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^A-Za-z0-9]+", "-", ascii_title).strip("-").lower()
    return f"{slug or fallback}.{extension}"


class TooLarge(Exception):
    """The stream went over the size it was allowed."""


class Storage(Protocol):
    async def save(self, key: str, chunks: AsyncIterator[bytes], limit: int) -> Path:
        """Write ``chunks`` to a temporary file and return its path; raise ``TooLarge`` (and
        leave nothing behind) as soon as more than ``limit`` bytes arrive."""
        ...

    def commit(self, temp: Path, key: str) -> int:
        """Move a checked temporary file into place; return its size."""
        ...

    def path(self, key: str) -> Path: ...

    def delete(self, key: str) -> None: ...

    def keys(self, prefix: str) -> Iterator[tuple[str, float]]:
        """Every stored key under ``prefix``, with its modification time."""
        ...


class LocalStorage:
    def __init__(self, root: Path) -> None:
        self.root = root

    def path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if not path.is_relative_to(self.root.resolve()):
            raise ValueError(f"key outside the media directory: {key}")
        return path

    async def save(self, key: str, chunks: AsyncIterator[bytes], limit: int) -> Path:
        final = self.path(key)
        final.parent.mkdir(parents=True, exist_ok=True)
        # same directory as the final file, so commit() is an atomic rename
        temp = final.with_name(f".{final.name}.{uuid.uuid4().hex}{PART_SUFFIX}")
        size = 0
        try:
            with temp.open("wb") as out:
                async for chunk in chunks:
                    size += len(chunk)
                    if size > limit:
                        raise TooLarge
                    out.write(chunk)
        except BaseException:
            temp.unlink(missing_ok=True)
            raise
        return temp

    def commit(self, temp: Path, key: str) -> int:
        final = self.path(key)
        os.replace(temp, final)
        return final.stat().st_size

    def delete(self, key: str) -> None:
        self.path(key).unlink(missing_ok=True)

    def keys(self, prefix: str) -> Iterator[tuple[str, float]]:
        base = self.path(prefix)
        if not base.is_dir():
            return
        for path in base.rglob("*"):
            if path.is_file():
                yield path.relative_to(self.root.resolve()).as_posix(), path.stat().st_mtime


def get_storage() -> Storage:
    return LocalStorage(get_settings().media_dir)
