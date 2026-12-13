"""user profiles: bio and photo

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-13

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("bio", sa.String(500), nullable=True))
    op.add_column("users", sa.Column("avatar_key", sa.String(200), nullable=True))
    op.add_column(
        "users", sa.Column("avatar_version", sa.Integer(), server_default="0", nullable=False)
    )


def downgrade() -> None:
    op.drop_column("users", "avatar_version")
    op.drop_column("users", "avatar_key")
    op.drop_column("users", "bio")
