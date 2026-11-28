"""username login and account owner

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-28

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("username", sa.String(50), nullable=True))
    op.create_index("ix_users_username", "users", ["username"], unique=True)
    op.add_column(
        "users",
        sa.Column("is_owner", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    # the oldest admin of an existing installation is the bootstrap admin
    op.execute(
        """
        UPDATE users SET is_owner = TRUE
        WHERE id = (
            SELECT id FROM users WHERE role = 'admin' ORDER BY created_at, id LIMIT 1
        )
        """
    )


def downgrade() -> None:
    op.drop_column("users", "is_owner")
    op.drop_index("ix_users_username", table_name="users")
    op.drop_column("users", "username")
