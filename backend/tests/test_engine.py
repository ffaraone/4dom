import pytest

from app.domino.engine import (
    DominoError,
    GameState,
    Move,
    Rules,
    auto_passes,
    replay,
    state_to_dict,
)
from app.domino.tiles import all_tiles, parse_tile


def deal(seed: int = 0):
    """Deterministic deal: seat i gets tiles i*7..i*7+6 of the sorted set, rotated by seed."""
    tiles = all_tiles()
    tiles = tiles[seed:] + tiles[:seed]
    return [tiles[i * 7 : (i + 1) * 7] for i in range(4)]


def test_full_set_has_28_tiles():
    assert len(all_tiles()) == 28
    assert all(a >= b for a, b in all_tiles())


def test_parse_tile_normalises():
    assert parse_tile("4-6") == (6, 4)
    assert parse_tile([2, 5]) == (5, 2)
    assert parse_tile("66") == (6, 6)
    with pytest.raises(ValueError):
        parse_tile("7-1")


def test_duplicate_tile_rejected():
    hands = deal()
    hands[1][0] = hands[0][0]
    with pytest.raises(DominoError, match="both in south's and east's"):
        replay(hands, 0, [])


def test_opening_tile_orientation_high_towards_partner():
    hands = deal()
    # south holds 0-0,1-0,1-1,2-0,2-1,2-2,3-0 -> open with 3-0
    state = replay(hands, 0, [Move(0, (3, 0))])
    first = state.placed[0]
    assert first.is_first
    assert first.outer == 3  # end 0, towards north
    assert first.inner == 0  # end 1, towards south
    assert state.ends == (3, 0)
    assert state.current_seat == 1  # counter-clockwise: east plays next


def test_turn_order_is_counter_clockwise():
    hands = deal()
    state = replay(hands, 2, [])
    assert state.current_seat == 2
    assert state.legal_moves() == [(t, 0) for t in hands[2]]
    # north opens with 5-1, next must be west (3), then south, then east
    state = replay(hands, 2, [Move(2, (5, 1))])
    assert state.current_seat == 3


def test_wrong_seat_rejected():
    hands = deal()
    with pytest.raises(DominoError, match="south's turn"):
        replay(hands, 0, [Move(1, hands[1][0])])


def test_matching_and_end_update():
    hands = deal()
    # south: 3-0 ; east holds 3-1,3-2,3-3,4-0,4-1,4-2,4-3
    state = replay(hands, 0, [Move(0, (3, 0)), Move(1, (4, 3), 0)])
    assert state.ends == (4, 0)
    placed = state.placed[1]
    assert placed.inner == 3 and placed.outer == 4
    with pytest.raises(DominoError, match="does not match"):
        replay(hands, 0, [Move(0, (3, 0)), Move(1, (4, 1), 0)])


def test_pass_only_when_blocked():
    hands = deal()
    state = replay(hands, 0, [Move(0, (3, 0))])
    assert state.can_play(1)
    with pytest.raises(DominoError, match="cannot pass"):
        replay(hands, 0, [Move(0, (3, 0)), Move(1)])
    state = replay(hands, 0, [Move(0, (3, 0)), Move(1)], Rules(enforce_pass=False))
    assert state.consecutive_passes == 1 and state.current_seat == 2


def test_domino_finishes_and_scores():
    # Hand-crafted: south holds a single tile with require_full_hands disabled.
    hands = [[(6, 6)], [(6, 5)], [(5, 5)], [(4, 4)]]
    rules = Rules(require_full_hands=False)
    state = replay(hands, 0, [Move(0, (6, 6))], rules)
    assert state.status == "finished"
    assert state.result is not None
    assert state.result.kind == "domino"
    assert state.result.winner_pair == 0
    assert state.result.points == 11 + 10 + 8


def test_blocked_game_ends_as_soon_as_nobody_can_play():
    rules = Rules(require_full_hands=False)
    # south opens 1-1 and nobody holds another 1: the game is closed at once, no passes
    hands = [[(1, 1), (6, 6)], [(5, 5)], [(4, 4), (2, 2)], [(3, 3)]]
    state = replay(hands, 0, [Move(0, (1, 1))], rules)
    assert state.status == "finished"
    assert state.passes == []
    assert state.result is not None and state.result.kind == "blocked"
    # pair 0 holds 12 + 12 = 24, pair 1 holds 10 + 6 = 16 -> pair 1 wins
    assert state.result.winner_pair == 1
    assert state.result.points == 40
    assert state_to_dict(state)["current_seat"] is None
    with pytest.raises(DominoError) as info:
        replay(hands, 0, [Move(0, (1, 1)), Move(1)], rules)
    assert info.value.code == "domino.finished"


def test_blocked_game_tie_breaker():
    rules = Rules(require_full_hands=False)
    # closed at once; both pairs hold 10 pips -> the opener's pair wins
    hands = [[(1, 1), (3, 3)], [(5, 2)], [(4, 0)], [(3, 0)]]
    state = replay(hands, 0, [Move(0, (1, 1))], rules)
    assert state.result is not None and state.result.kind == "blocked"
    assert state.result.winner_pair == 0
    assert state.result.points == 20
    state = replay(hands, 0, [Move(0, (1, 1))], Rules(require_full_hands=False, blocked_tie="tie"))
    assert state.result is not None
    assert state.result.winner_pair is None and state.result.points == 0


def test_a_round_of_voluntary_passes_still_closes_the_game():
    rules = Rules(require_full_hands=False, enforce_pass=False)
    hands = [[(6, 6), (6, 0)], [(6, 5)], [(6, 4)], [(6, 3)]]
    state = replay(hands, 0, [Move(0, (6, 6)), Move(1), Move(2), Move(3), Move(0)], rules)
    assert state.status == "finished"
    assert state.result is not None and state.result.kind == "blocked"


def test_state_to_dict_round_trip():
    hands = deal()
    state = replay(hands, 0, [Move(0, (3, 0)), Move(1, (4, 3), 0)])
    data = state_to_dict(state)
    assert data["ends"] == [4, 0]
    assert data["placed"][0]["is_first"] is True
    assert data["current_seat"] == 2
    assert len(data["hands"][0]) == 6


def test_move_thinking_round_trip():
    m = Move.from_dict({"seat": 0, "tile": [6, 6], "end": None, "thinking": "s"})
    assert m.thinking == "S"
    assert m.to_dict()["thinking"] == "S"
    assert Move.from_dict({"seat": 1, "tile": None}).thinking == "N"
    with pytest.raises(DominoError, match="thinking"):
        Move.from_dict({"seat": 0, "tile": [1, 1], "thinking": "huge"})


def test_errors_carry_code_and_params():
    hands = deal()
    with pytest.raises(DominoError) as info:
        replay(hands, 0, [Move(1, hands[1][0])])
    assert info.value.code == "domino.not_your_turn"
    assert info.value.params == {"seat": 1, "current": 0, "move": 1}

    with pytest.raises(DominoError) as info:
        replay([h[:6] for h in hands], 0, [])
    assert info.value.code == "domino.hand_size"
    assert info.value.params == {"seat": 0, "expected": 7, "actual": 6}

    # east holds 3-1..4-3: none of them is the 6-6
    with pytest.raises(DominoError) as info:
        replay(hands, 0, [Move(0, (3, 0)), Move(1, (6, 6), 0)])
    assert info.value.code == "domino.not_held"
    assert info.value.params == {"seat": 1, "tile": [6, 6], "move": 2}
    assert str(info.value) == "move 2: east does not hold 6-6"


def _playing(hand, ends):
    return GameState(
        hands=[hand, [], [], []], first_seat=0, ends=ends, current_seat=0, status="playing"
    )


def test_choices_count_one_per_outcome():
    rules = Rules()
    # one tile on one end: the only possible move
    assert _playing([(5, 1), (2, 2)], (5, 3)).choices(rules) == 1
    # one tile that fits both ends, which show the same number: still one move
    state = _playing([(5, 1), (2, 2)], (5, 5))
    assert len(state.legal_moves()) == 2
    assert state.is_forced(rules)
    # one tile that fits both ends with different numbers: two different moves
    assert _playing([(5, 3), (2, 2)], (5, 3)).choices(rules) == 2
    # nothing fits: the pass is forced
    assert _playing([(2, 2)], (5, 3)).is_forced(rules)
    # without enforced passes, passing is a second option
    assert not _playing([(5, 1)], (5, 3)).is_forced(Rules(enforce_pass=False))


# south opens 3-0; east 3-1, north 5-0, west 6-1; south and east must pass, ...
FORCED_LINE = [
    Move(0, (3, 0)),
    Move(1, (3, 1), 0),
    Move(2, (5, 0), 1),
    Move(3, (6, 1), 0),
    Move(0),
    Move(1),
]


def test_forced_moves_are_reported():
    state = replay(deal(), 0, FORCED_LINE)
    assert state.forced_moves == [4, 5]
    data = state_to_dict(state)
    assert data["forced_moves"] == [4, 5]
    assert data["forced"] is False  # north holds five tiles that fit


def test_auto_passes_skip_the_players_who_cannot_play():
    rules = Rules()
    state = replay(deal(), 0, FORCED_LINE[:4])
    passes = auto_passes(state, rules, 4)
    assert passes == [Move(0), Move(1)]
    assert state.current_seat == 2
    assert state.forced_moves == [4, 5]
    # nothing to do when the player to move can play
    assert auto_passes(state, rules, 6) == []
