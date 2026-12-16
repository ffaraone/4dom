"""Login tracking (specs/access-policy.md): who logged in last, when, from which address and,
roughly, from where.

The place comes from a **local** GeoIP database in MMDB format (DB-IP Lite "IP to City",
CC BY 4.0, downloaded by ``make geoip``). Addresses are never sent to an online service. Without
the database, or for a private address, the place stays empty; nothing here ever fails a login.
"""

import ipaddress
import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path

import maxminddb
from fastapi import Request

from app.core.config import get_settings
from app.models.user import User

log = logging.getLogger(__name__)

IPAddress = ipaddress.IPv4Address | ipaddress.IPv6Address


@dataclass
class Place:
    country: str | None = None  # ISO 3166-1 alpha-2
    region: str | None = None
    city: str | None = None


@lru_cache
def _reader(path: Path) -> maxminddb.Reader | None:
    try:
        return maxminddb.open_database(str(path))
    except (OSError, ValueError, maxminddb.InvalidDatabaseError) as exc:
        log.warning("GeoIP database %s not available: %s", path, exc)
        return None


def _name(record: object) -> str | None:
    if not isinstance(record, dict):
        return None
    names = record.get("names")
    if isinstance(names, dict):
        name = names.get("en") or next(iter(names.values()), None)
        return str(name)[:100] if name else None
    return None


def locate(ip: str | None) -> Place:
    """Where ``ip`` is, as far as the local database knows; empty when it does not."""
    path = get_settings().geoip_db
    address = _parse(ip or "")
    if address is None or not address.is_global or path is None or not path.is_file():
        return Place()
    reader = _reader(path)
    if reader is None:
        return Place()
    try:
        record = reader.get(str(address))
    except (ValueError, maxminddb.InvalidDatabaseError):
        return Place()
    if not isinstance(record, dict):
        return Place()
    country = record.get("country")
    code = country.get("iso_code") if isinstance(country, dict) else None
    subdivisions = record.get("subdivisions")
    region = _name(subdivisions[0]) if isinstance(subdivisions, list) and subdivisions else None
    return Place(
        country=str(code).upper()[:2] if code else None,
        region=region,
        city=_name(record.get("city")),
    )


def _parse(text: str) -> IPAddress | None:
    try:
        address = ipaddress.ip_address(text.strip())
    except ValueError:
        return None
    mapped = getattr(address, "ipv4_mapped", None)  # ::ffff:1.2.3.4 is 1.2.3.4
    return mapped or address


def _trusted(address: IPAddress) -> bool:
    return any(address in net for net in get_settings().trusted_proxy_networks)


def client_ip(request: Request) -> str | None:
    """The address the request came from. ``X-Forwarded-For`` is believed only as far as it
    was written by our own proxies: walking it from the right, the first address that is not
    a trusted proxy is the client's."""
    peer = _parse(request.client.host) if request.client else None
    if peer is None:
        return None
    if not _trusted(peer):
        return str(peer)
    hops = [
        hop.strip()
        for header in request.headers.getlist("x-forwarded-for")
        for hop in header.split(",")
    ]
    client = peer
    for hop in reversed([h for h in hops if h]):
        address = _parse(hop)
        if address is None:
            break  # garbage: stop at the last address we could trust
        client = address
        if not _trusted(address):
            break
    return str(client)


def record_login(request: Request, user: User) -> None:
    """Keep the last login on the user (the caller commits). Only the last one is kept."""
    ip = client_ip(request)
    place = locate(ip)
    user.last_login_at = datetime.now(UTC)
    user.last_login_ip = ip
    user.last_login_country = place.country
    user.last_login_region = place.region
    user.last_login_city = place.city
