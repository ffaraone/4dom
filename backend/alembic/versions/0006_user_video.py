"""user video settings

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-12

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # null = the default video choices (orientation, cards, captions, camera picture, ...)
    op.add_column("users", sa.Column("video", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "video")
