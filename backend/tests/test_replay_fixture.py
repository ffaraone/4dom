"""The frontend replay is checked against a copy of the engine's states (F3)."""

import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "export_replay_fixture.py"


def _module():
    spec = importlib.util.spec_from_file_location("export_replay_fixture", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def test_fixture_covers_a_domino_and_a_blocked_game_with_passes():
    import json

    games = json.loads(_module().render())["games"]
    kinds = [g["game"]["state"]["result"]["kind"] for g in games]
    assert kinds == ["domino", "blocked"]
    for g in games:
        moves = g["game"]["moves"]
        assert any(m["tile"] is None for m in moves)
        assert len(g["states"]) == len(moves) + 1


def test_frontend_copy_is_up_to_date():
    module = _module()
    if not module.TARGET.exists():  # the backend alone, without the frontend checkout
        return
    assert module.TARGET.read_text(encoding="utf-8") == module.render(), (
        "run `uv run python scripts/export_replay_fixture.py`"
    )
