import uuid
from datetime import datetime

from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.i18n import Language
from app.models.user import UserRole

USERNAME_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{2,49}$"


def username_field():  # noqa: ANN201 - pydantic FieldInfo
    return Field(
        default=None,
        pattern=USERNAME_PATTERN,
        description="3-50 letters, digits, dots, dashes or underscores; stored lower-case",
    )


def _lower(value: str | None) -> str | None:
    return value.lower() if value else None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    username: str | None = None
    name: str
    role: UserRole
    is_active: bool
    is_owner: bool = False
    created_at: datetime
    has_password: bool = False
    language: Language | None = None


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
    password: str | None = Field(default=None, min_length=8, max_length=200)
    language: Language | None = None

    _lower_username = field_validator("username")(_lower)


class MeUpdate(BaseModel):
    """What users may change on their own account. ``language: null`` follows the browser."""

    language: Language | None = None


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
