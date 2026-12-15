"""video covers

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-14

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

VALUES = ("none", "generated", "upload")


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        postgresql.ENUM(*VALUES, name="video_cover").create(bind)
        cover = postgresql.ENUM(*VALUES, name="video_cover", create_type=False)
    else:
        cover = sa.Enum(*VALUES, name="video_cover")
    op.add_column("videos", sa.Column("cover", cover, server_default="none", nullable=False))
    op.add_column("videos", sa.Column("cover_background", sa.String(64), nullable=True))


def downgrade() -> None:
    op.drop_column("videos", "cover_background")
    op.drop_column("videos", "cover")
    sa.Enum(name="video_cover").drop(op.get_bind(), checkfirst=True)
