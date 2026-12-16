import uuid
from datetime import datetime
from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.countries import COUNTRIES
from app.core.i18n import Language
from app.models.user import UserRole
from app.schemas.rating import RatingSummary

USERNAME_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{2,49}$"


def username_field():  # noqa: ANN201 - pydantic FieldInfo
    return Field(
        default=None,
        pattern=USERNAME_PATTERN,
        description="3-50 letters, digits, dots, dashes or underscores; stored lower-case",
    )


def _lower(value: str | None) -> str | None:
    return value.lower() if value else None


def _seconds():  # noqa: ANN201 - pydantic FieldInfo
    return Field(ge=0, le=30, description="seconds at 1x")


class ReplayDurations(BaseModel):
    """Pause before a move at 1x, per thinking level (see engine.THINKING_LEVELS)."""

    model_config = ConfigDict(extra="forbid")

    N: float = _seconds()
    S: float = _seconds()
    M: float = _seconds()
    L: float = _seconds()


class ReplaySettings(BaseModel):
    """How a replay is paced (F3). Mirrored in frontend/src/domino/playback.ts."""

    model_config = ConfigDict(extra="forbid")

    durations: ReplayDurations = ReplayDurations(N=1, S=2, M=4, L=8)
    # every move waits durations.N
    uniform: bool = False
    # seconds a tile takes to reach its place (and a pass is shown), at 1x
    move_time: float = Field(default=0.6, ge=0.2, le=3)
    speed: Literal[0.5, 1, 1.5, 2, 4] = 1


class VideoSettings(BaseModel):
    """The last choices made for a video (F4). Mirrored in frontend/src/domino/video/settings.ts."""

    model_config = ConfigDict(extra="forbid")

    orientation: Literal["landscape", "portrait"] = "landscape"
    title_card: bool = True
    end_card: bool = True
    captions: bool = False
    # the thinking countdown in the info strip
    countdown: bool = True
    # the camera picture of a commentary recording (F4.9)
    pip_shape: Literal["rect", "circle"] = "rect"
    pip_size: Literal["s", "m", "l"] = "m"
    pip_corner: Literal["tl", "tr", "bl", "br"] = "br"
    # False: microphone only
    camera: bool = True
    # a commentary shows a pause mark while the replay is paused
    pause_mark: bool = True


class UserCard(BaseModel):
    """What every user may see of another user (F8.16): no e-mail, role or status."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    username: str | None = None
    # the profile photo, or None (the UI shows initials)
    avatar_url: str | None = None


class UserSummary(UserCard):
    """A user in the directory."""

    bio: str | None = None
    city: str | None = None
    country: str | None = None
    # ratings received by their public games (owned or co-authored) and videos (F8.28)
    rating: RatingSummary = RatingSummary()


class UserProfile(UserSummary):
    created_at: datetime
    # what they have published (F8.15)
    published_games: int = 0
    published_videos: int = 0


BIO_MAX = 500
CITY_MAX = 100


def _clean_city(value: str | None) -> str | None:
    """One line, single spaces; an empty city is no city."""
    if value is None:
        return None
    return " ".join(value.split()) or None


def _check_country(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    code = value.strip().upper()
    if code not in COUNTRIES:
        raise ValueError("not an ISO 3166-1 alpha-2 country code")
    return code


def _clean_bio(value: str | None) -> str | None:
    """Plain text, trimmed; an empty bio is no bio."""
    if value is None:
        return None
    value = value.strip()
    return value or None


def _clean_name(value: str | None) -> str | None:
    if value is None:
        return None
    value = " ".join(value.split())
    if not value:
        raise ValueError("the name cannot be empty")
    return value


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    username: str | None = None
    name: str
    role: UserRole
    is_active: bool
    is_owner: bool = False
    # import and export switched on by an admin; admins always have them
    can_import_export: bool = False
    created_at: datetime
    has_password: bool = False
    bio: str | None = None
    city: str | None = None
    country: str | None = None
    avatar_url: str | None = None
    language: Language | None = None
    replay: ReplaySettings | None = None
    video: VideoSettings | None = None


class AdminUserOut(UserOut):
    """A user as admins see them: with the last login (specs/access-policy.md), which is never
    shown to the user themselves, on profiles or on public endpoints."""

    last_login_at: datetime | None = None
    last_login_ip: str | None = None
    last_login_country: str | None = None
    last_login_region: str | None = None
    last_login_city: str | None = None


class UserCreate(BaseModel):
    email: EmailStr
    username: str | None = username_field()
    name: str = Field(min_length=1, max_length=200)
    role: UserRole = UserRole.user
    password: str | None = Field(default=None, min_length=8, max_length=200)
    language: Language | None = None

    _lower_username = field_validator("username")(_lower)


class UserUpdate(BaseModel):
    username: str | None = username_field()
    name: str | None = Field(default=None, min_length=1, max_length=200)
    role: UserRole | None = None
    is_active: bool | None = None
    can_import_export: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=200)
    language: Language | None = None

    _lower_username = field_validator("username")(_lower)


class MeUpdate(BaseModel):
    """What users may change on their own account.

    ``language: null`` follows the browser; ``replay: null`` and ``video: null`` go back to the
    defaults.
    """

    language: Language | None = None
    replay: ReplaySettings | None = None
    video: VideoSettings | None = None
    # the profile (F8.12); the username stays with the admins
    name: str | None = Field(default=None, max_length=200)
    bio: str | None = Field(default=None, max_length=BIO_MAX)
    # where they play (F8.21); null or "" clears them
    city: str | None = Field(default=None, max_length=CITY_MAX)
    country: str | None = Field(default=None, max_length=8)

    _name = field_validator("name")(_clean_name)
    _bio = field_validator("bio")(_clean_bio)
    _city = field_validator("city")(_clean_city)
    _country = field_validator("country")(_check_country)


class LoginRequest(BaseModel):
    """`identifier` is an e-mail or a username; `email`/`username` are accepted as aliases."""

    identifier: str = Field(
        min_length=1,
        max_length=320,
        validation_alias=AliasChoices("identifier", "email", "username", "login"),
    )
    password: str


class ProvidersOut(BaseModel):
    providers: list[str]
    password_login: bool = True
