from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "4dom"
    secret_key: str = "change-me-in-production"
    database_url: str = "postgresql+asyncpg://domino:domino@localhost:5432/domino"
    frontend_url: str = "http://localhost:5173"
    backend_url: str = "http://localhost:8000"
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

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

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
