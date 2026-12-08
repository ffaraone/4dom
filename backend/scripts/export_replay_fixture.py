"""Write the engine's state after every move of two sample games for the frontend replay.

    uv run python scripts/export_replay_fixture.py

`frontend/src/domino/timeline.test.ts` checks that the replay timeline, which works out the
table after the first n moves in the browser, matches `engine.replay` at every move. The
backend tests check that the file is up to date, so run this whenever the engine or
`state_to_dict` changes.

The games are played by a fixed policy on deals from fixed seeds, so the output never
changes unless the engine does.
"""

import json
import random
from pathlib import Path
from typing import Any

from app.domino.engine import (
    THINKING_LEVELS,
    GameState,
    Move,
    Rules,
    apply_move,
    initial_state,
    replay,
    state_to_dict,
)
from app.domino.tiles import HAND_SIZE, all_tiles

TARGET = Path(__file__).resolve().parents[2] / "frontend" / "src" / "domino" / "replay-fixture.json"
PLAYERS = ["Ana", "Luis", "Marta", "Pablo"]


def _deal(seed: int) -> list[list[list[int]]]:
    tiles = all_tiles()
    random.Random(seed).shuffle(tiles)  # nosec B311 - a fixed sample deal, not security
    return [sorted(tiles[i * HAND_SIZE : (i + 1) * HAND_SIZE], reverse=True) for i in range(4)]


def _policy(state: GameState, index: int, seed: int) -> Move:
    """Heaviest tile first, alternating ends on ties; a pass when nothing fits."""
    seat = state.current_seat
    thinking = THINKING_LEVELS[(index * 7 + seed) % len(THINKING_LEVELS)]
    legal = state.legal_moves(seat)
    if not legal:
        return Move(seat=seat, tile=None, thinking=thinking)
    legal.sort(key=lambda m: (-(m[0][0] + m[0][1]), (m[1] + index) % 2))
    tile, end = legal[0]
    return Move(seat=seat, tile=tile, end=end, thinking=thinking)


def _play(seed: int) -> tuple[list[list[list[int]]], int, list[Move], GameState]:
    hands = _deal(seed)
    first_seat = seed % 4
    rules = Rules()
    state = initial_state([[tuple(t) for t in h] for h in hands], first_seat, rules)
    moves: list[Move] = []
    while state.status != "finished":
        move = _policy(state, len(moves), seed)
        if state.is_forced(rules):
            move = Move(seat=move.seat, tile=move.tile, end=move.end, thinking="N")
        apply_move(state, move, rules, len(moves))
        moves.append(move)
    return hands, first_seat, moves, state


def _find(kind: str) -> int:
    """The first seed whose game ends with `kind` and has at least one pass."""
    for seed in range(1000):
        _, _, moves, state = _play(seed)
        if state.result and state.result.kind == kind and any(m.is_pass for m in moves):
            return seed
    raise RuntimeError(f"no {kind} game found")


def _sample(seed: int) -> dict[str, Any]:
    hands, first_seat, moves, final = _play(seed)
    tiles = [[tuple(t) for t in h] for h in hands]
    rules = Rules()
    game = {
        "id": f"fixture-{seed}",
        "title": f"fixture {seed}",
        "players": PLAYERS,
        "hands": hands,
        "first_seat": first_seat,
        "rules": {},
        "moves": [m.to_dict() for m in moves],
        "layout": {},
        "state": state_to_dict(final, rules),
    }
    states = [
        state_to_dict(replay(tiles, first_seat, moves[:n], rules), rules)
        for n in range(len(moves) + 1)
    ]
    return {"game": game, "states": states}


def render() -> str:
    games = [_sample(_find("domino")), _sample(_find("blocked"))]
    return json.dumps({"games": games}, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    TARGET.write_text(render(), encoding="utf-8")
    print(f"wrote {TARGET}")
