"""Remember which community rooms each phone wants to hear from.

Revision ID: c5f8a1d3e7b2
Revises: b1e4d7a2c9f6
"""
from alembic import op
import sqlalchemy as sa

revision = "c5f8a1d3e7b2"
down_revision = "b1e4d7a2c9f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("push_devices", sa.Column("chat_rooms", sa.String(40), nullable=False, server_default="everyone,lga,ward,unit"))
    op.add_column("push_devices", sa.Column("chat_quiet", sa.Boolean(), nullable=False, server_default=sa.true()))


def downgrade() -> None:
    op.drop_column("push_devices", "chat_quiet")
    op.drop_column("push_devices", "chat_rooms")
