import enum

from sqlalchemy import Enum


class Audience(enum.StrEnum):
    """Who may see a game or a video besides its owner, its shares and admins (F8.20).

    Not a boolean on purpose: paid content will add ``channel`` (with a channel id), and the
    access policy (``core.access``) is the one place that reads it.
    """

    private = "private"
    public = "public"


# one database type for both tables
AUDIENCE_TYPE = Enum(Audience, name="audience")
