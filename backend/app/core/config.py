import ipaddress
from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All settings come from the environment (or `.env`) prefixed with ``FOURDOM_``."""

    model_config = SettingsConfigDict(
        env_prefix="FOURDOM_", env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    app_name: str = "4dom"
    version: str = "0.0.0-dev"
    secret_key: str = "change-me-in-production-to-32-plus-random-bytes"

    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_db: str = "domino"
    postgres_user: str = "domino"
    postgres_password: str = "domino"
    # full SQLAlchemy URL; when set it wins over the postgres_* fields (tests use sqlite)
    database_url: str | None = None

    frontend_url: str = "http://localhost:5173"
    backend_url: str = "http://localhost:5173"
    cors_origins: str = "http://localhost:5173"

    access_token_expire_minutes: int = 60 * 24 * 7
    cookie_name: str = "access_token"
    cookie_secure: bool = False

    admin_email: str | None = None
    admin_password: str | None = None
    admin_name: str = "Admin"

    google_client_id: str | None = Field(default=None)
    google_client_secret: str | None = Field(default=None)
    github_client_id: str | None = Field(default=None)
    github_client_secret: str | None = Field(default=None)

    # saved videos (F4): files live here, outside the database
    media_dir: Path = Path(__file__).resolve().parents[3] / "media"
    # the largest file accepted, and the space each user may fill, in MB
    video_max_mb: int = Field(default=300, ge=1)
    video_quota_mb: int = Field(default=2048, ge=0)
    # the largest profile photo accepted before it is re-encoded (F8.13), in MB
    avatar_max_mb: int = Field(default=5, ge=1)

    # login tracking (specs/access-policy.md): a local GeoIP database in MMDB format (DB-IP
    # Lite "IP to City" by default, `make geoip`); missing file or empty: no location
    geoip_db: Path | None = Path(__file__).resolve().parents[3] / "geoip" / "dbip-city-lite.mmdb"
    # proxies whose X-Forwarded-For is believed (CIDRs, comma-separated): ours, in front of
    # the app (Vite in development, the reverse proxy in production)
    trusted_proxies: str = "127.0.0.0/8,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7"

    @field_validator("geoip_db", mode="before")
    @classmethod
    def _no_geoip(cls, value: object) -> object:
        return None if value == "" else value

    @property
    def sqlalchemy_url(self) -> str:
        if self.database_url:
            return self.database_url
        return (
            f"postgresql+asyncpg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def trusted_proxy_networks(self) -> list[ipaddress.IPv4Network | ipaddress.IPv6Network]:
        return [
            ipaddress.ip_network(n.strip(), strict=False)
            for n in self.trusted_proxies.split(",")
            if n.strip()
        ]

    @property
    def enabled_providers(self) -> list[str]:
        providers = []
        if self.google_client_id and self.google_client_secret:
            providers.append("google")
        if self.github_client_id and self.github_client_secret:
            providers.append("github")
        return providers


@lru_cache
def get_settings() -> Settings:
    return Settings()
