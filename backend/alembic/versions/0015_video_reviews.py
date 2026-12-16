"""video publication reviews and in-app notifications

Publishing a video becomes a request an admin reviews (specs/access-policy.md): the request
and its answer are on the video. Videos already public stay public.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-16

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

VALUES = ("pending", "rejected")


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        postgresql.ENUM(*VALUES, name="video_review").create(bind)
        review = postgresql.ENUM(*VALUES, name="video_review", create_type=False)
    else:
        review = sa.Enum(*VALUES, name="video_review")
    op.add_column("videos", sa.Column("review", review, nullable=True))
    op.add_column("videos", sa.Column("review_reason", sa.String(1000), nullable=True))
    op.add_column(
        "videos", sa.Column("review_requested_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("videos", sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("videos", sa.Column("reviewed_by", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "videos_reviewed_by_fkey", "videos", "users", ["reviewed_by"], ["id"], ondelete="SET NULL"
    )
    op.create_index("ix_videos_review", "videos", ["review"])

    op.create_table(
        "notifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("video_id", sa.Uuid(), nullable=True),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["video_id"], ["videos.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_notifications_user_id", table_name="notifications")
    op.drop_table("notifications")
    op.drop_index("ix_videos_review", table_name="videos")
    op.drop_constraint("videos_reviewed_by_fkey", "videos", type_="foreignkey")
    for column in ("reviewed_by", "reviewed_at", "review_requested_at", "review_reason", "review"):
        op.drop_column("videos", column)
    sa.Enum(name="video_review").drop(op.get_bind(), checkfirst=True)
