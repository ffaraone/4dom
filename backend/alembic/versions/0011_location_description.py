"""profile location and game description

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-13

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("city", sa.String(100), nullable=True))
    op.add_column("users", sa.Column("country", sa.String(2), nullable=True))
    op.create_index("ix_users_country", "users", ["country"])
    op.add_column("games", sa.Column("description", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("games", "description")
    op.drop_index("ix_users_country", table_name="users")
    op.drop_column("users", "country")
    op.drop_column("users", "city")
