from pydantic import BaseModel, ConfigDict, Field

from app.models.rating import MAX_STARS, MIN_STARS


class RatingIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stars: int = Field(ge=MIN_STARS, le=MAX_STARS)


class RatingSummary(BaseModel):
    """Ratings received: the plain average (what users read) and how many there are."""

    average: float | None = None
    count: int = 0


class ItemRating(RatingSummary):
    """A game's or video's ratings, and the caller's own. ``can_rate``: the caller may rate
    it now (public, and not one of its authors)."""

    mine: int | None = None
    can_rate: bool = False
