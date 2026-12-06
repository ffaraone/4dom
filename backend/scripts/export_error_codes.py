"""Write the backend error codes to frontend/src/i18n/error-codes.json.

    uv run python scripts/export_error_codes.py

The frontend tests check that every code has a translation; the backend tests check that
the file is up to date, so run this whenever an error code is added or renamed.
"""

import json
from pathlib import Path

from app.core.errors import ERROR_CODES, LOGIN_REDIRECT_CODES

TARGET = Path(__file__).resolve().parents[2] / "frontend" / "src" / "i18n" / "error-codes.json"


def render() -> str:
    data = {"api": sorted(ERROR_CODES), "login": sorted(LOGIN_REDIRECT_CODES)}
    return json.dumps(data, indent=2) + "\n"


if __name__ == "__main__":
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(render(), encoding="utf-8")
    print(f"wrote {TARGET}")
