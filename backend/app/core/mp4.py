"""Reads the little the server needs to know about an MP4 file, without decoding it.

The server stores the videos the browser made (F4) and only checks the container: the file
starts with an ``ftyp`` box and has a ``moov`` box with the duration and the tracks.
"""

import struct
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

# boxes larger than this are skipped, not read into memory (moov is a few hundred kB at most)
_MAX_READ = 16 * 1024 * 1024


class NotMp4(Exception):
    pass


@dataclass(frozen=True)
class Mp4Info:
    duration: float  # seconds
    width: int
    height: int
    has_video: bool
    has_audio: bool


def _boxes(data: bytes, start: int = 0, end: int | None = None):
    """(type, payload start, payload end) of each box in ``data[start:end]``."""
    end = len(data) if end is None else end
    pos = start
    while pos + 8 <= end:
        size, kind = struct.unpack(">I4s", data[pos : pos + 8])
        header = 8
        if size == 1:
            if pos + 16 > end:
                break
            size = struct.unpack(">Q", data[pos + 8 : pos + 16])[0]
            header = 16
        elif size == 0:
            size = end - pos
        if size < header or pos + size > end:
            raise NotMp4(f"box {kind!r} runs past its parent")
        yield kind, pos + header, pos + size
        pos += size


def _top_level(f: BinaryIO) -> dict[bytes, bytes]:
    """The payloads of the top-level boxes the reader needs; the others are skipped."""
    found: dict[bytes, bytes] = {}
    f.seek(0, 2)
    total = f.tell()
    pos = 0
    first = True
    while pos + 8 <= total:
        f.seek(pos)
        head = f.read(16)
        size, kind = struct.unpack(">I4s", head[:8])
        header = 8
        if size == 1:
            size = struct.unpack(">Q", head[8:16])[0]
            header = 16
        elif size == 0:
            size = total - pos
        if first and kind != b"ftyp":
            raise NotMp4("the file does not start with an ftyp box")
        first = False
        if size < header or pos + size > total:
            raise NotMp4(f"box {kind!r} runs past the end of the file")
        if kind in (b"ftyp", b"moov"):
            if size > _MAX_READ:
                raise NotMp4(f"box {kind!r} is too large")
            f.seek(pos + header)
            found[kind] = f.read(size - header)
        pos += size
    if first:
        raise NotMp4("empty file")
    return found


def _mvhd_duration(data: bytes, start: int) -> float:
    version = data[start]
    if version == 1:
        timescale, duration = struct.unpack(">IQ", data[start + 20 : start + 32])
    else:
        timescale, duration = struct.unpack(">II", data[start + 12 : start + 20])
    if timescale == 0:
        raise NotMp4("mvhd has no timescale")
    return duration / timescale


def _tkhd_size(data: bytes, start: int, end: int) -> tuple[int, int]:
    # width and height are the last 8 bytes, 16.16 fixed point
    w, h = struct.unpack(">II", data[end - 8 : end])
    return w >> 16, h >> 16


def read_mp4(path: Path) -> Mp4Info:
    with path.open("rb") as f:
        top = _top_level(f)
    moov = top.get(b"moov")
    if moov is None:
        raise NotMp4("no moov box")
    duration: float | None = None
    width = height = 0
    has_video = has_audio = False
    try:
        for kind, s, e in _boxes(moov):
            if kind == b"mvhd":
                duration = _mvhd_duration(moov, s)
            elif kind == b"trak":
                size = (0, 0)
                handler = b""
                for k2, s2, e2 in _boxes(moov, s, e):
                    if k2 == b"tkhd":
                        size = _tkhd_size(moov, s2, e2)
                    elif k2 == b"mdia":
                        for k3, s3, _e3 in _boxes(moov, s2, e2):
                            if k3 == b"hdlr":
                                handler = moov[s3 + 8 : s3 + 12]
                if handler == b"vide":
                    has_video = True
                    width, height = size
                elif handler == b"soun":
                    has_audio = True
    except struct.error as exc:
        raise NotMp4(f"truncated box: {exc}") from exc
    if duration is None:
        raise NotMp4("no mvhd box")
    return Mp4Info(duration, width, height, has_video, has_audio)
