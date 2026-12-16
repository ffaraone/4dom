"""the last login of each user (when, address, approximate place)

Login tracking (specs/access-policy.md): only the last login is kept, for admins only.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-16

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = (
    ("last_login_at", sa.DateTime(timezone=True)),
    ("last_login_ip", sa.String(45)),
    ("last_login_country", sa.String(2)),
    ("last_login_region", sa.String(100)),
    ("last_login_city", sa.String(100)),
)


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        for name, type_ in COLUMNS:
            batch.add_column(sa.Column(name, type_, nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        for name, _ in reversed(COLUMNS):
            batch.drop_column(name)
