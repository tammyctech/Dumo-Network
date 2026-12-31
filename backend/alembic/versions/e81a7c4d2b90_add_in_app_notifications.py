"""Add persistent in-app notification events and per-device read state.

Revision ID: e81a7c4d2b90
Revises: d91f3e5a7c20
"""
from alembic import op
import sqlalchemy as sa

revision = "e81a7c4d2b90"
down_revision = "d91f3e5a7c20"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "notification_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("body", sa.String(500), nullable=False),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("url", sa.String(500), nullable=False, server_default=""),
        sa.Column("scope", sa.String(20), nullable=False, server_default="everyone"),
        sa.Column("scope_key", sa.String(150), nullable=False, server_default="everyone"),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_notification_events_scope_created", "notification_events", ["scope", "scope_key", "created_at"])
    op.create_table(
        "notification_reads",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("event_id", sa.Integer(), sa.ForeignKey("notification_events.id", ondelete="CASCADE"), nullable=False),
        sa.Column("device_id", sa.String(80), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("event_id", "device_id", name="uq_notification_read_device_event"),
    )
    op.create_index("ix_notification_reads_device", "notification_reads", ["device_id"])


def downgrade() -> None:
    op.drop_index("ix_notification_reads_device", table_name="notification_reads")
    op.drop_table("notification_reads")
    op.drop_index("ix_notification_events_scope_created", table_name="notification_events")
    op.drop_table("notification_events")
