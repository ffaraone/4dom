"""game shares and user search text

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-12

"""

import unicodedata
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _fold(text: str) -> str:
    # a copy of app.core.search.fold as it was when this migration was written
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def upgrade() -> None:
    share_permission = sa.Enum("view", "edit", name="share_permission")
    op.create_table(
        "game_shares",
        sa.Column(
            "game_id",
            sa.Uuid(),
            sa.ForeignKey("games.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("permission", share_permission, nullable=False),
        sa.Column(
            "created_by", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_game_shares_user_id", "game_shares", ["user_id"])

    op.add_column(
        "users", sa.Column("name_search", sa.String(260), server_default="", nullable=False)
    )
    users = sa.table(
        "users",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String()),
        sa.column("username", sa.String()),
        sa.column("name_search", sa.String()),
    )
    bind = op.get_bind()
    for row in bind.execute(sa.select(users.c.id, users.c.name, users.c.username)).all():
        text = _fold(f"{row.name} {row.username or ''}".strip())
        bind.execute(users.update().where(users.c.id == row.id).values(name_search=text))


def downgrade() -> None:
    op.drop_column("users", "name_search")
    op.drop_index("ix_game_shares_user_id", table_name="game_shares")
    op.drop_table("game_shares")
    sa.Enum(name="share_permission").drop(op.get_bind(), checkfirst=True)
