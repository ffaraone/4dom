"""Tile primitives for a double-six domino set."""

from __future__ import annotations

from collections.abc import Iterable

Tile = tuple[int, int]  # always normalised as (high, low)

MAX_PIP = 6
SET_SIZE = 28
HAND_SIZE = 7


def normalize(a: int, b: int) -> Tile:
    if not (0 <= a <= MAX_PIP and 0 <= b <= MAX_PIP):
        raise ValueError(f"invalid tile {a}-{b}: pips must be between 0 and {MAX_PIP}")
    return (a, b) if a >= b else (b, a)


def parse_tile(value: object) -> Tile:
    """Accept "6-4", "6|4", "64", [6, 4] or (6, 4)."""
    if isinstance(value, str):
        text = value.strip().replace("|", "-").replace(":", "-").replace("/", "-")
        if "-" in text:
            a, b = text.split("-", 1)
        elif len(text) == 2:
            a, b = text[0], text[1]
        else:
            raise ValueError(f"cannot parse tile {value!r}")
        return normalize(int(a), int(b))
    if isinstance(value, list | tuple) and len(value) == 2:
        return normalize(int(value[0]), int(value[1]))
    raise ValueError(f"cannot parse tile {value!r}")


def all_tiles() -> list[Tile]:
    return [(a, b) for a in range(MAX_PIP + 1) for b in range(a + 1)]


def is_double(tile: Tile) -> bool:
    return tile[0] == tile[1]


def pips(tile: Tile) -> int:
    return tile[0] + tile[1]


def tile_str(tile: Tile) -> str:
    return f"{tile[0]}-{tile[1]}"


def total_pips(tiles: Iterable[Tile]) -> int:
    return sum(pips(t) for t in tiles)
