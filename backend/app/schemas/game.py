import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domino.tiles import parse_tile
from app.models.audience import Audience
from app.schemas.rating import ItemRating
from app.schemas.user import UserCard

TileIn = list[int] | str


def _tiles(values: list[TileIn]) -> list[list[int]]:
    return [list(parse_tile(v)) for v in values]


def _check_layout(layout: dict[str, Any] | None) -> dict[str, Any] | None:
    """Layout keys are free-form, except the few the UI relies on."""
    if layout is not None and "visible_hands" in layout:
        v = layout["visible_hands"]
        if not (isinstance(v, list) and len(v) == 4 and all(type(x) is bool for x in v)):
            raise ValueError("visible_hands must be a list of four booleans")
    return layout


class RulesIn(BaseModel):
    blocked_tie: Literal["starter_pair", "last_player_pair", "tie"] = "starter_pair"
    enforce_pass: bool = True
    require_full_hands: bool = True


DESCRIPTION_MAX = 10_000


def _clean_description(value: str | None) -> str | None:
    """Markdown, kept as written but trimmed at both ends; an empty one is none."""
    if value is None:
        return None
    return value.strip() or None


def _description():  # noqa: ANN201 - pydantic FieldInfo
    return Field(default=None, max_length=DESCRIPTION_MAX, description="Markdown; null clears it")


class GameCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = _description()
    players: list[str] = Field(
        default=["South", "East", "North", "West"], min_length=4, max_length=4
    )
    hands: list[list[TileIn]] = Field(default=[[], [], [], []], min_length=4, max_length=4)
    first_seat: int = Field(default=0, ge=0, le=3)
    rules: RulesIn = RulesIn()
    layout: dict[str, Any] = {}

    _description = field_validator("description")(_clean_description)

    @field_validator("hands")
    @classmethod
    def normalise_hands(cls, hands: list[list[TileIn]]) -> list[list[int]]:
        return [_tiles(h) for h in hands]  # type: ignore[return-value]

    @field_validator("layout")
    @classmethod
    def check_layout(cls, layout: dict[str, Any]) -> dict[str, Any]:
        return _check_layout(layout) or {}


class GameUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    # owner and editors (F8.23)
    description: str | None = _description()
    players: list[str] | None = Field(default=None, min_length=4, max_length=4)
    hands: list[list[TileIn]] | None = Field(default=None, min_length=4, max_length=4)
    first_seat: int | None = Field(default=None, ge=0, le=3)
    rules: RulesIn | None = None
    layout: dict[str, Any] | None = None
    # publish or unpublish (F8.7); the owner's
    audience: Audience | None = None

    _description = field_validator("description")(_clean_description)

    @field_validator("hands")
    @classmethod
    def normalise_hands(cls, hands: list[list[TileIn]] | None):
        return None if hands is None else [_tiles(h) for h in hands]

    @field_validator("layout")
    @classmethod
    def check_layout(cls, layout: dict[str, Any] | None) -> dict[str, Any] | None:
        return _check_layout(layout)


Thinking = Literal["N", "S", "M", "L"]


# what the caller may do with a game (core.access.Access)
GameAccess = Literal["owner", "edit", "view"]


def _expected_moves():  # noqa: ANN201 - pydantic FieldInfo
    return Field(
        default=None,
        ge=0,
        description="the number of moves the client saw; 409 games.stale if it changed",
    )


class MoveIn(BaseModel):
    seat: int | None = Field(default=None, ge=0, le=3, description="defaults to the current seat")
    tile: TileIn | None = Field(default=None, description="omit to pass")
    end: int | None = Field(default=None, ge=0, le=1)
    thinking: Thinking = Field(default="N", description="N none, S short, M mid, L large")
    auto_pass: bool = Field(
        default=False,
        description="then pass for every following player who holds no tile that fits",
    )
    expected_moves: int | None = _expected_moves()

    @field_validator("tile")
    @classmethod
    def normalise_tile(cls, tile: TileIn | None):
        return None if tile is None else list(parse_tile(tile))


class MoveUpdate(BaseModel):
    thinking: Thinking


class GameSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    # the description as plain text, cut short (core.markdown.excerpt)
    excerpt: str | None = None
    players: list[str]
    first_seat: int
    move_count: int = 0
    created_at: datetime
    updated_at: datetime
    access: GameAccess = "owner"
    # what the caller may do beyond their access: the owner, or an admin moderating
    can_delete: bool = False
    can_unpublish: bool = False
    owner: UserCard | None = None
    # the owner, then the editors (co-authors) by name
    authors: list[UserCard] = []
    rating: ItemRating = ItemRating()
    # the number of users it is shared with; only for its owner
    shared_count: int = 0
    audience: Audience = Audience.private
    published_at: datetime | None = None
    # a Capicúa Pick (specs/access-policy.md): ``pick`` shows the seal (public items only);
    # admins pick public content they do not author, and take picks back
    pick: bool = False
    picked_at: datetime | None = None
    can_pick: bool = False
    can_unpick: bool = False
    # how the hand stands (engine status and result); only on Explore and profiles
    status: Literal["setup", "playing", "finished"] | None = None
    result: dict[str, Any] | None = None


class GameRef(BaseModel):
    """A link to a game the caller may open."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str


class GameOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    owner_id: uuid.UUID
    title: str
    description: str | None = None
    players: list[str]
    hands: list[list[list[int]]]
    first_seat: int
    rules: dict[str, Any]
    moves: list[dict[str, Any]]
    layout: dict[str, Any]
    created_at: datetime
    updated_at: datetime
    access: GameAccess = "owner"
    # what the caller may do beyond their access: the owner, or an admin moderating
    can_delete: bool = False
    can_unpublish: bool = False
    owner: UserCard | None = None
    authors: list[UserCard] = []
    rating: ItemRating = ItemRating()
    # the number of users it is shared with; only for its owner
    shared_count: int = 0
    audience: Audience = Audience.private
    published_at: datetime | None = None
    # a Capicúa Pick (specs/access-policy.md): ``pick`` shows the seal (public items only);
    # admins pick public content they do not author, and take picks back
    pick: bool = False
    picked_at: datetime | None = None
    can_pick: bool = False
    can_unpick: bool = False
    # the game this one was copied from (F8.17), when the caller may still open it
    copied_from: GameRef | None = None
    state: dict[str, Any] | None = None
    state_error: str | None = None
    # stable code + params of state_error, translated by the frontend
    state_error_code: str | None = None
    state_error_params: dict[str, Any] = {}
