"""Rules engine for one hand of international domino for pairs (double-six, 4 players).

Seats are numbered 0..3 = south, east, north, west. Play proceeds counter-clockwise as
seen from above the table: south -> east -> north -> west -> south.
Partners sit opposite each other: (south, north) are pair 0, (east, west) are pair 1.

The line of play has two ends, identified by index:

* end 0 grows from the first tile towards the *partner* of the player who opened.
  When the opening tile is not a double it is oriented with its highest number on this side.
* end 1 grows towards the player who opened (lowest number of the opening tile).

Keeping that orientation in the engine lets the renderer place every tile deterministically.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

from app.domino.tiles import HAND_SIZE, SET_SIZE, Tile, all_tiles, is_double, parse_tile, total_pips

SEAT_NAMES = ["south", "east", "north", "west"]
NUM_SEATS = 4
Status = Literal["setup", "playing", "finished"]
# How long the player thought before the move: none, short, mid, large.
THINKING_LEVELS = ("N", "S", "M", "L")
Thinking = Literal["N", "S", "M", "L"]


# Stable codes of every DominoError; the frontend translates them (see app/core/errors.py).
DOMINO_ERROR_CODES = frozenset(
    {
        "domino.bad_end",
        "domino.bad_thinking",
        "domino.cannot_pass",
        "domino.duplicate_tile",
        "domino.empty_move",
        "domino.finished",
        "domino.first_seat",
        "domino.hand_size",
        "domino.hands_count",
        "domino.missing_tiles",
        "domino.no_match",
        "domino.not_held",
        "domino.not_your_turn",
        "domino.opener_cannot_pass",
        "domino.too_many_tiles",
    }
)


class DominoError(ValueError):
    """Raised for an invalid setup or an illegal move.

    ``code`` is stable and translated by the frontend; ``params`` are the values the message
    needs (seats as numbers, tiles as ``[high, low]``); ``str(exc)`` stays an English message.
    """

    def __init__(self, code: str, message: str, **params: Any) -> None:
        super().__init__(message)
        self.code = code
        self.params = params


def next_seat(seat: int) -> int:
    """Counter-clockwise order of play."""
    return (seat + 1) % NUM_SEATS


def partner(seat: int) -> int:
    return (seat + 2) % NUM_SEATS


def pair_of(seat: int) -> int:
    return seat % 2


@dataclass(frozen=True)
class Move:
    seat: int
    tile: Tile | None = None  # None means pass
    end: int | None = None  # 0 or 1; ignored for the opening tile
    thinking: Thinking = "N"

    @property
    def is_pass(self) -> bool:
        return self.tile is None

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> Move:
        tile = raw.get("tile")
        thinking = str(raw.get("thinking") or "N").upper()
        if thinking not in THINKING_LEVELS:
            raise DominoError(
                "domino.bad_thinking", f"thinking must be one of {', '.join(THINKING_LEVELS)}"
            )
        return cls(
            seat=int(raw["seat"]),
            tile=parse_tile(tile) if tile is not None else None,
            end=int(raw["end"]) if raw.get("end") is not None else None,
            thinking=thinking,  # type: ignore[arg-type]
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "seat": self.seat,
            "tile": list(self.tile) if self.tile else None,
            "end": self.end,
            "thinking": self.thinking,
        }


@dataclass(frozen=True)
class PlacedTile:
    """A tile on the table with the orientation it ended up with.

    ``inner`` is the pip touching the line, ``outer`` the pip left open. For the opening tile
    ``outer`` is the pip facing end 0 (partner side) and ``inner`` the one facing end 1.
    """

    index: int  # position in the move list
    seat: int
    tile: Tile
    end: int
    inner: int
    outer: int
    is_first: bool = False
    thinking: Thinking = "N"

    @property
    def is_double(self) -> bool:
        return is_double(self.tile)


@dataclass
class Result:
    kind: Literal["domino", "blocked"]
    winner_pair: int | None  # None only for a tie that the rules leave unresolved
    winner_seat: int | None  # the seat that went out, for a domino
    points: int
    pips_per_seat: list[int]


@dataclass
class Rules:
    # How to resolve a blocked game where both pairs hold the same number of pips.
    # "starter_pair": the pair of the player who opened wins (common in Latin America)
    # "last_player_pair": the pair of the player who placed the last tile wins
    # "tie": nobody scores
    blocked_tie: Literal["starter_pair", "last_player_pair", "tie"] = "starter_pair"
    # Refuse a pass when the player holds a playable tile.
    enforce_pass: bool = True
    # Require every hand to contain exactly seven tiles before the first move.
    require_full_hands: bool = True

    @classmethod
    def from_dict(cls, raw: dict[str, Any] | None) -> Rules:
        raw = raw or {}
        return cls(
            blocked_tie=raw.get("blocked_tie", "starter_pair"),
            enforce_pass=bool(raw.get("enforce_pass", True)),
            require_full_hands=bool(raw.get("require_full_hands", True)),
        )


@dataclass
class GameState:
    hands: list[list[Tile]]
    first_seat: int
    placed: list[PlacedTile] = field(default_factory=list)
    passes: list[Move] = field(default_factory=list)
    ends: tuple[int, int] | None = None
    current_seat: int = 0
    consecutive_passes: int = 0
    status: Status = "setup"
    result: Result | None = None
    last_player: int | None = None
    # indexes of the moves where the player had no choice (one possible move, or a forced pass)
    forced_moves: list[int] = field(default_factory=list)

    def legal_moves(self, seat: int | None = None) -> list[tuple[Tile, int]]:
        """Every (tile, end) the given seat may play. Opening: every tile at end 0."""
        seat = self.current_seat if seat is None else seat
        if self.status == "finished":
            return []
        hand = self.hands[seat]
        if self.ends is None:
            return [(t, 0) for t in hand]
        moves: list[tuple[Tile, int]] = []
        for tile in hand:
            for end_index, pip in enumerate(self.ends):
                if pip in tile:
                    moves.append((tile, end_index))
        return moves

    def can_play(self, seat: int) -> bool:
        return bool(self.legal_moves(seat))

    def choices(self, rules: Rules, seat: int | None = None) -> int:
        """How many different moves the seat can make.

        Playing a tile on either end counts once when both ends show the same number: the
        result is the same. A pass counts when it is allowed.
        """
        seat = self.current_seat if seat is None else seat
        if self.status == "finished":
            return 0
        plays = {
            (tile, self.ends[end] if self.ends is not None else None)
            for tile, end in self.legal_moves(seat)
        }
        can_pass = self.ends is not None and (not plays or not rules.enforce_pass)
        return len(plays) + int(can_pass)

    def is_forced(self, rules: Rules, seat: int | None = None) -> bool:
        """The seat has exactly one possible move, so there is nothing to think about."""
        return self.choices(rules, seat) == 1


def validate_hands(hands: list[list[Tile]], *, require_full: bool = True) -> None:
    if len(hands) != NUM_SEATS:
        raise DominoError(
            "domino.hands_count",
            f"expected {NUM_SEATS} hands, got {len(hands)}",
            expected=NUM_SEATS,
            actual=len(hands),
        )
    seen: dict[Tile, int] = {}
    for seat, hand in enumerate(hands):
        if require_full and len(hand) != HAND_SIZE:
            raise DominoError(
                "domino.hand_size",
                f"{SEAT_NAMES[seat]} must hold {HAND_SIZE} tiles, has {len(hand)}",
                seat=seat,
                expected=HAND_SIZE,
                actual=len(hand),
            )
        if len(hand) > HAND_SIZE:
            raise DominoError(
                "domino.too_many_tiles",
                f"{SEAT_NAMES[seat]} holds more than {HAND_SIZE} tiles",
                seat=seat,
                expected=HAND_SIZE,
            )
        for tile in hand:
            if tile in seen:
                raise DominoError(
                    "domino.duplicate_tile",
                    f"tile {tile[0]}-{tile[1]} is both in {SEAT_NAMES[seen[tile]]}'s "
                    f"and {SEAT_NAMES[seat]}'s hand",
                    tile=list(tile),
                    seat=seen[tile],
                    other_seat=seat,
                )
            seen[tile] = seat
    if require_full and len(seen) != SET_SIZE:
        missing = sorted(set(all_tiles()) - set(seen))
        raise DominoError(
            "domino.missing_tiles",
            f"missing tiles: {', '.join(f'{a}-{b}' for a, b in missing)}",
            tiles=[list(t) for t in missing],
        )


def initial_state(hands: list[list[Tile]], first_seat: int, rules: Rules) -> GameState:
    if not 0 <= first_seat < NUM_SEATS:
        raise DominoError("domino.first_seat", f"first_seat must be between 0 and {NUM_SEATS - 1}")
    validate_hands(hands, require_full=rules.require_full_hands)
    return GameState(
        hands=[list(h) for h in hands],
        first_seat=first_seat,
        current_seat=first_seat,
        status="setup" if not any(hands) else "playing",
    )


def apply_move(state: GameState, move: Move, rules: Rules, index: int) -> GameState:
    """Apply ``move`` in place and return the state. Raises DominoError when illegal."""
    if state.status == "finished":
        raise DominoError("domino.finished", "the game is already finished")
    if move.seat != state.current_seat:
        raise DominoError(
            "domino.not_your_turn",
            f"it is {SEAT_NAMES[state.current_seat]}'s turn, not {SEAT_NAMES[move.seat]}'s",
            seat=move.seat,
            current=state.current_seat,
        )

    hand = state.hands[move.seat]
    if state.is_forced(rules):
        state.forced_moves.append(index)

    if move.is_pass:
        if state.ends is None:
            raise DominoError("domino.opener_cannot_pass", "the opening player cannot pass")
        if rules.enforce_pass and state.can_play(move.seat):
            raise DominoError(
                "domino.cannot_pass",
                f"{SEAT_NAMES[move.seat]} holds a playable tile and cannot pass",
                seat=move.seat,
            )
        state.passes.append(move)
        state.consecutive_passes += 1
        # with enforce_pass off, a full round of passes also closes the game
        state.current_seat = next_seat(move.seat)
        if state.consecutive_passes >= NUM_SEATS:
            _finish_blocked(state, rules)
        return state

    tile = move.tile
    if tile is None:  # unreachable: passes return above; keeps the type checker honest
        raise DominoError("domino.empty_move", "a move needs a tile or must be a pass")
    if tile not in hand:
        raise DominoError(
            "domino.not_held",
            f"{SEAT_NAMES[move.seat]} does not hold {tile[0]}-{tile[1]}",
            seat=move.seat,
            tile=list(tile),
        )

    if state.ends is None:
        # Opening tile: highest number towards the partner (end 0), lowest towards the player.
        high, low = tile
        placed = PlacedTile(
            index=index,
            seat=move.seat,
            tile=tile,
            end=0,
            inner=low,
            outer=high,
            is_first=True,
            thinking=move.thinking,
        )
        state.ends = (high, low)
    else:
        if move.end not in (0, 1):
            raise DominoError("domino.bad_end", "end must be 0 or 1")
        open_pip = state.ends[move.end]
        if open_pip not in tile:
            raise DominoError(
                "domino.no_match",
                f"{tile[0]}-{tile[1]} does not match the open {open_pip} on end {move.end}",
                tile=list(tile),
                pip=open_pip,
                end=move.end,
            )
        inner = open_pip
        outer = tile[1] if tile[0] == open_pip else tile[0]
        placed = PlacedTile(
            index=index,
            seat=move.seat,
            tile=tile,
            end=move.end,
            inner=inner,
            outer=outer,
            thinking=move.thinking,
        )
        ends = list(state.ends)
        ends[move.end] = outer
        state.ends = (ends[0], ends[1])

    hand.remove(tile)
    state.placed.append(placed)
    state.consecutive_passes = 0
    state.last_player = move.seat
    state.status = "playing"

    if not hand:
        _finish_domino(state, move.seat)
    elif not any(state.can_play(seat) for seat in range(NUM_SEATS)):
        # the table is closed: nobody holds a tile that fits, no need to pass round
        _finish_blocked(state, rules)
    else:
        state.current_seat = next_seat(move.seat)
    return state


def auto_passes(state: GameState, rules: Rules, index: int) -> list[Move]:
    """Pass for every player to move who holds no tile that fits, until one can play.

    Applies the passes to ``state`` and returns them; ``index`` is the position of the first
    one in the move list. Stops when the game ends (a full round of passes).
    """
    passes: list[Move] = []
    while (
        state.status == "playing"
        and state.ends is not None
        and not state.can_play(state.current_seat)
    ):
        move = Move(seat=state.current_seat)
        apply_move(state, move, rules, index + len(passes))
        passes.append(move)
    return passes


def _pips_per_seat(state: GameState) -> list[int]:
    return [total_pips(h) for h in state.hands]


def _finish_domino(state: GameState, seat: int) -> None:
    per_seat = _pips_per_seat(state)
    state.status = "finished"
    state.result = Result(
        kind="domino",
        winner_pair=pair_of(seat),
        winner_seat=seat,
        points=sum(per_seat),
        pips_per_seat=per_seat,
    )


def _finish_blocked(state: GameState, rules: Rules) -> None:
    per_seat = _pips_per_seat(state)
    pair_pips = [per_seat[0] + per_seat[2], per_seat[1] + per_seat[3]]
    state.status = "finished"
    if pair_pips[0] != pair_pips[1]:
        winner = 0 if pair_pips[0] < pair_pips[1] else 1
    elif rules.blocked_tie == "starter_pair":
        winner = pair_of(state.first_seat)
    elif rules.blocked_tie == "last_player_pair" and state.last_player is not None:
        winner = pair_of(state.last_player)
    else:
        winner = None
    state.result = Result(
        kind="blocked",
        winner_pair=winner,
        winner_seat=None,
        points=sum(per_seat) if winner is not None else 0,
        pips_per_seat=per_seat,
    )


def replay(
    hands: list[list[Tile]],
    first_seat: int,
    moves: list[Move],
    rules: Rules | None = None,
) -> GameState:
    """Rebuild the state from scratch. Raises DominoError naming the offending move index."""
    rules = rules or Rules()
    state = initial_state(hands, first_seat, rules)
    for index, move in enumerate(moves):
        try:
            apply_move(state, move, rules, index)
        except DominoError as exc:
            raise DominoError(
                exc.code, f"move {index + 1}: {exc}", **{**exc.params, "move": index + 1}
            ) from exc
    return state


def state_to_dict(state: GameState, rules: Rules | None = None) -> dict[str, Any]:
    """JSON friendly view of the state for the API and the renderer."""
    rules = rules or Rules()
    return {
        "status": state.status,
        "first_seat": state.first_seat,
        "current_seat": state.current_seat if state.status != "finished" else None,
        "ends": list(state.ends) if state.ends else None,
        "hands": [[list(t) for t in hand] for hand in state.hands],
        "placed": [
            {
                "index": p.index,
                "seat": p.seat,
                "tile": list(p.tile),
                "end": p.end,
                "inner": p.inner,
                "outer": p.outer,
                "is_first": p.is_first,
                "is_double": p.is_double,
                "thinking": p.thinking,
            }
            for p in state.placed
        ],
        "passes": [m.to_dict() for m in state.passes],
        "consecutive_passes": state.consecutive_passes,
        "forced_moves": state.forced_moves,
        # the player to move has a single possible move (no thinking time to record)
        "forced": state.status == "playing" and state.is_forced(rules),
        "legal_moves": [{"tile": list(t), "end": e} for t, e in state.legal_moves()]
        if state.status != "finished"
        else [],
        "result": None
        if state.result is None
        else {
            "kind": state.result.kind,
            "winner_pair": state.result.winner_pair,
            "winner_seat": state.result.winner_seat,
            "points": state.result.points,
            "pips_per_seat": state.result.pips_per_seat,
        },
    }
