import pytest

from app.domino.engine import DominoError, Move, Rules, replay, state_to_dict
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


def test_blocked_game_tie_breaker():
    rules = Rules(require_full_hands=False)
    # south opens 1-1; nobody can follow; everybody passes -> blocked
    hands = [[(1, 1), (6, 6)], [(5, 5)], [(4, 4), (2, 2)], [(3, 3)]]
    moves = [Move(0, (1, 1)), Move(1), Move(2), Move(3), Move(0)]
    state = replay(hands, 0, moves, rules)
    assert state.status == "finished"
    assert state.result is not None and state.result.kind == "blocked"
    # pair 0 holds 12 + 12 = 24, pair 1 holds 10 + 6 = 16 -> pair 1 wins
    assert state.result.winner_pair == 1
    assert state.result.points == 40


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
