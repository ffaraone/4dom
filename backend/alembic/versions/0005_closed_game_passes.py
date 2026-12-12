"""drop the passes recorded after a closed (blocked) game

The engine now ends a hand as soon as nobody holds a tile that fits, so the round of passes
that used to follow the closing tile is no longer a legal move. Remove it from saved games.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-08

"""

from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

games = sa.table("games", sa.column("id"), sa.column("hands", sa.JSON), sa.column("moves", sa.JSON))


def _closed_at(hands: list[list[Any]], moves: list[dict[str, Any]]) -> int | None:
    """Number of moves up to the tile that closed the game, when only passes follow it.

    Self-contained on purpose (no engine import): it only follows the open ends and the
    tiles left in each hand; the moves were validated when they were recorded.
    """
    held = [{tuple(sorted(map(int, t), reverse=True)) for t in hand} for hand in hands]
    ends: list[int] | None = None
    for i, move in enumerate(moves):
        tile = move.get("tile")
        if tile is None:
            continue
        tile = tuple(sorted(map(int, tile), reverse=True))
        seat = int(move["seat"])
        held[seat].discard(tile)
        if ends is None:
            ends = [tile[0], tile[1]]
        else:
            end = int(move.get("end") or 0)
            open_pip = ends[end]
            ends[end] = tile[1] if tile[0] == open_pip else tile[0]
        if not held[seat]:
            return None  # domino: the game ended normally
        if not any(p in t for h in held for t in h for p in ends):
            rest = moves[i + 1 :]
            return i + 1 if rest and all(m.get("tile") is None for m in rest) else None
    return None


def upgrade() -> None:
    conn = op.get_bind()
    for row in conn.execute(sa.select(games.c.id, games.c.hands, games.c.moves)).all():
        try:
            n = _closed_at(row.hands or [], row.moves or [])
        except (KeyError, TypeError, ValueError, IndexError):
            continue  # an unexpected record: leave it alone
        if n is not None:
            conn.execute(games.update().where(games.c.id == row.id).values(moves=row.moves[:n]))


def downgrade() -> None:
    # the old engine accepts a closed game without the passes too: it waits for them
    pass
