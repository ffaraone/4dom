"""co-authors and star ratings

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-13

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _ratings(table: str, item: str, target: str) -> None:
    op.create_table(
        table,
        sa.Column(item, sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("stars", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("stars BETWEEN 1 AND 5", name=f"ck_{table}_stars"),
        sa.ForeignKeyConstraint([item], [f"{target}.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint(item, "user_id"),
    )
    op.create_index(f"ix_{table}_user_id", table, ["user_id"])


def upgrade() -> None:
    op.add_column(
        "game_shares",
        sa.Column("co_author", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    _ratings("game_ratings", "game_id", "games")
    _ratings("video_ratings", "video_id", "videos")


def downgrade() -> None:
    for table in ("video_ratings", "game_ratings"):
        op.drop_index(f"ix_{table}_user_id", table_name=table)
        op.drop_table(table)
    op.drop_column("game_shares", "co_author")
