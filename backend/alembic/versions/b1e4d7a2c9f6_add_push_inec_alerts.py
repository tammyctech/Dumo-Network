"""Let each phone turn INEC status alerts off.

Revision ID: b1e4d7a2c9f6
Revises: a7f3c9d1e5b2
"""
from alembic import op
import sqlalchemy as sa

revision = "b1e4d7a2c9f6"
down_revision = "a7f3c9d1e5b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("push_devices", sa.Column("inec_alerts", sa.Boolean(), nullable=False, server_default=sa.true()))


def downgrade() -> None:
    op.drop_column("push_devices", "inec_alerts")
