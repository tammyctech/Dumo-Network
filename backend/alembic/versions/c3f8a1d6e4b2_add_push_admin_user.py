"""Remember which phones belong to a signed-in administrator.

Revision ID: c3f8a1d6e4b2
Revises: e2b7c4a9d1f6
"""
from alembic import op
import sqlalchemy as sa

revision = "c3f8a1d6e4b2"
down_revision = "e2b7c4a9d1f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("push_devices", sa.Column("admin_user_id", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("push_devices", "admin_user_id")
