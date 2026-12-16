import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    event,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.search import fold
from app.db.base import Base


class UserRole(enum.StrEnum):
    admin = "admin"
    user = "user"


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    username: Mapped[str | None] = mapped_column(String(50), unique=True, nullable=True)
    name: Mapped[str] = mapped_column(String(200))
    # name and username folded for search (core.search.fold); kept up to date on every save
    name_search: Mapped[str] = mapped_column(String(260), default="", server_default="")
    role: Mapped[UserRole] = mapped_column(Enum(UserRole, name="user_role"), default=UserRole.user)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # the bootstrap admin; the only account allowed to create, promote and delete accounts
    is_owner: Mapped[bool] = mapped_column(Boolean, default=False)
    # exporting games to files and importing them, switched on by an admin (admins always may)
    can_import_export: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    password_hash: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # UI language (app.core.i18n.SUPPORTED_LANGUAGES); None until the user picks one
    language: Mapped[str | None] = mapped_column(String(8), nullable=True)
    # profile (F8.12): a short plain-text bio and a photo in the media storage
    bio: Mapped[str | None] = mapped_column(String(500), nullable=True)
    avatar_key: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # where they play (F8.21): a free-text city and an ISO 3166-1 alpha-2 code (core.countries)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    country: Mapped[str | None] = mapped_column(String(2), nullable=True, index=True)
    # bumped on every change of the photo: part of its URL, so browsers may cache it forever
    avatar_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # replay settings (schemas.user.ReplaySettings); None = the defaults
    replay: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    # video export choices (schemas.user.VideoSettings); None = the defaults
    video: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # the last successful login (specs/access-policy.md), for admins only: when, from which
    # address, and where that address is according to the local GeoIP database
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_login_ip: Mapped[str | None] = mapped_column(String(45), nullable=True)
    last_login_country: Mapped[str | None] = mapped_column(String(2), nullable=True)
    last_login_region: Mapped[str | None] = mapped_column(String(100), nullable=True)
    last_login_city: Mapped[str | None] = mapped_column(String(100), nullable=True)

    oauth_accounts: Mapped[list["OAuthAccount"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    @property
    def avatar_url(self) -> str | None:
        if not self.avatar_key:
            return None
        return f"/api/users/{self.id}/avatar?v={self.avatar_version}"


def search_text(name: str, username: str | None) -> str:
    return fold(f"{name} {username or ''}".strip())


@event.listens_for(User, "before_insert")
@event.listens_for(User, "before_update")
def _fill_name_search(_mapper, _connection, user: User) -> None:  # noqa: ANN001
    user.name_search = search_text(user.name, user.username)


class OAuthAccount(Base):
    __tablename__ = "oauth_accounts"
    __table_args__ = (UniqueConstraint("provider", "provider_account_id"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    provider: Mapped[str] = mapped_column(String(50))
    provider_account_id: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped[User] = relationship(back_populates="oauth_accounts")
