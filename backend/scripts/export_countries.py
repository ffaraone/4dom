"""Write the profile countries to frontend/src/i18n/countries.json.

    uv run python scripts/export_countries.py

The backend tests check that the file is up to date.
"""

import json
from pathlib import Path

from app.core.countries import COUNTRIES

TARGET = Path(__file__).resolve().parents[2] / "frontend" / "src" / "i18n" / "countries.json"


def render() -> str:
    return json.dumps(sorted(COUNTRIES), indent=0).replace("\n", "") + "\n"


if __name__ == "__main__":
    TARGET.write_text(render(), encoding="utf-8")
    print(f"wrote {TARGET}")
