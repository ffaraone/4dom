"""editors are co-authors: drop game_shares.co_author

Every editor of a game is now an author of the game and of its videos
(specs/access-policy.md), so the explicit flag goes away. Ratings that authors gave their own
content under the new rule are deleted: an editor's rating of the game or of its videos, and
the game owner's rating of the game's videos.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-16

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_EDITOR = """
    SELECT 1 FROM game_shares s
    WHERE s.game_id = {game} AND s.user_id = {user} AND s.permission = 'edit'
"""


def upgrade() -> None:
    op.execute(
        "DELETE FROM game_ratings WHERE EXISTS ("
        + _EDITOR.format(game="game_ratings.game_id", user="game_ratings.user_id")
        + ")"
    )
    op.execute(
        "DELETE FROM video_ratings WHERE EXISTS ("
        " SELECT 1 FROM videos v JOIN games g ON g.id = v.game_id"
        " WHERE v.id = video_ratings.video_id AND ("
        "  g.owner_id = video_ratings.user_id OR EXISTS ("
        + _EDITOR.format(game="g.id", user="video_ratings.user_id")
        + ")))"
    )
    op.drop_column("game_shares", "co_author")


def downgrade() -> None:
    # the deleted ratings do not come back; editors are not credited until ticked again
    op.add_column(
        "game_shares",
        sa.Column("co_author", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
