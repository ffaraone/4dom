"""Error codes are an API contract shared with the frontend catalogue."""

import importlib.util
import re
from pathlib import Path

from app.core.errors import ERROR_CODES

APP = Path(__file__).resolve().parents[1] / "app"
AREAS = "auth|avatar|users|archives|games|picks|shares|ratings|reviews|videos|domino"
CODE = re.compile(rf'"((?:{AREAS})\.[a-z0-9_]+)"')


def _codes_in_source() -> set[str]:
    """Codes written at raise sites, leaving out the registries that list them."""
    found: set[str] = set()
    # where errors are raised (models hold look-alikes such as "users.id")
    paths = [p for folder in ("api", "core", "domino") for p in (APP / folder).rglob("*.py")]
    for path in paths:
        if path.name == "errors.py":
            continue
        text = path.read_text()
        if path.name == "engine.py":
            text = text.split("class DominoError", 1)[1]  # after DOMINO_ERROR_CODES
        found |= set(CODE.findall(text))
    return found


def test_every_raised_code_is_registered():
    assert _codes_in_source() - ERROR_CODES == set()


def test_every_registered_code_is_raised():
    assert ERROR_CODES - _codes_in_source() == set()


def test_frontend_copy_is_up_to_date():
    script = Path(__file__).resolve().parents[1] / "scripts" / "export_error_codes.py"
    spec = importlib.util.spec_from_file_location("export_error_codes", script)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    target = module.TARGET
    if not target.exists():  # the backend alone, without the frontend checkout
        return
    assert target.read_text(encoding="utf-8") == module.render(), (
        "run `uv run python scripts/export_error_codes.py`"
    )
