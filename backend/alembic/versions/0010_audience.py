"""publishing: audience of games and videos, video posters, copies of games

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-13

"""

import unicodedata
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _fold(text: str) -> str:
    # a copy of app.core.search.fold as it was when this migration was written
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def _audience(create_type: bool) -> sa.types.TypeEngine:
    if op.get_bind().dialect.name == "postgresql":
        return postgresql.ENUM("private", "public", name="audience", create_type=create_type)
    return sa.Enum("private", "public", name="audience")


def upgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        postgresql.ENUM("private", "public", name="audience").create(op.get_bind())
    for table in ("games", "videos"):
        op.add_column(
            table,
            sa.Column("audience", _audience(False), server_default="private", nullable=False),
        )
        op.add_column(table, sa.Column("published_at", sa.DateTime(timezone=True), nullable=True))
        op.create_index(f"ix_{table}_audience", table, ["audience"])
        op.add_column(
            table, sa.Column("title_search", sa.String(200), server_default="", nullable=False)
        )
        rows = sa.table(
            table,
            sa.column("id", sa.Uuid()),
            sa.column("title", sa.String()),
            sa.column("title_search", sa.String()),
        )
        bind = op.get_bind()
        for row in bind.execute(sa.select(rows.c.id, rows.c.title)).all():
            update = rows.update().where(rows.c.id == row.id)
            bind.execute(update.values(title_search=_fold(row.title)))
    op.add_column(
        "games",
        sa.Column(
            "copied_from_id",
            sa.Uuid(),
            sa.ForeignKey("games.id", ondelete="SET NULL", name="fk_games_copied_from_id"),
            nullable=True,
        ),
    )
    op.add_column(
        "videos", sa.Column("has_poster", sa.Boolean(), server_default="false", nullable=False)
    )


def downgrade() -> None:
    op.drop_column("videos", "has_poster")
    op.drop_constraint("fk_games_copied_from_id", "games", type_="foreignkey")
    op.drop_column("games", "copied_from_id")
    for table in ("games", "videos"):
        op.drop_column(table, "title_search")
        op.drop_index(f"ix_{table}_audience", table_name=table)
        op.drop_column(table, "published_at")
        op.drop_column(table, "audience")
    sa.Enum(name="audience").drop(op.get_bind(), checkfirst=True)
