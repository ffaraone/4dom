"""Download the DB-IP Lite "IP to City" database (MMDB) into ``geoip/`` (``make geoip``).

DB-IP Lite is free under CC BY 4.0 (https://db-ip.com/db/lite.php): the admin page credits it.
A new edition comes out every month; run this again to refresh it. The app reads the file
locally: logins never send an address anywhere.
"""

import gzip
import shutil
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import UTC, date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402

# a fixed https URL: urlopen never sees a file: or custom scheme
URL = "https://download.db-ip.com/free/dbip-city-lite-{month}.mmdb.gz"
# the site refuses Python's default User-Agent
HEADERS = {"User-Agent": "geoip-downloader/1.0"}


def _months() -> list[str]:
    today = datetime.now(UTC).date()
    last = date(today.year - (today.month == 1), (today.month - 2) % 12 + 1, 1)
    return [today.strftime("%Y-%m"), last.strftime("%Y-%m")]


def main() -> None:
    target = get_settings().geoip_db
    if target is None:
        sys.exit("FOURDOM_GEOIP_DB is empty: nothing to download")
    target.parent.mkdir(parents=True, exist_ok=True)
    for month in _months():  # this month's edition may not be out yet
        url = URL.format(month=month)
        try:
            request = urllib.request.Request(url, headers=HEADERS)  # noqa: S310  # nosec B310
            with (
                urllib.request.urlopen(request, timeout=60) as response,  # noqa: S310  # nosec B310
                gzip.GzipFile(fileobj=response) as unzipped,
                tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as tmp,
            ):
                shutil.copyfileobj(unzipped, tmp)
            Path(tmp.name).chmod(0o644)  # a temporary file is private to its owner
            Path(tmp.name).replace(target)
            print(f"{url} -> {target}")
            return
        except urllib.error.HTTPError as exc:
            print(f"{url}: {exc.code}", file=sys.stderr)
    sys.exit("no DB-IP Lite edition found")


if __name__ == "__main__":
    main()
