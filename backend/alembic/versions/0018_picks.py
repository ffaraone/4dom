"""Capicúa Picks: games and videos an admin chose

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-16

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("games", "videos")


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column("picked_at", sa.DateTime(timezone=True), nullable=True))
        op.add_column(table, sa.Column("picked_by", sa.Uuid(), nullable=True))
        op.create_foreign_key(
            f"{table}_picked_by_fkey", table, "users", ["picked_by"], ["id"], ondelete="SET NULL"
        )
        op.create_index(f"ix_{table}_picked_at", table, ["picked_at"])


def downgrade() -> None:
    for table in TABLES:
        op.drop_index(f"ix_{table}_picked_at", table_name=table)
        op.drop_constraint(f"{table}_picked_by_fkey", table, type_="foreignkey")
        op.drop_column(table, "picked_by")
        op.drop_column(table, "picked_at")
