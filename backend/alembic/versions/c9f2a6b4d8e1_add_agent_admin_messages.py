"""add private messages between agents and administrators

Revision ID: c9f2a6b4d8e1
Revises: b8e1d5a3c6f2
Create Date: 2027-01-02
"""
from alembic import op
import sqlalchemy as sa

revision = "c9f2a6b4d8e1"
down_revision = "b8e1d5a3c6f2"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "direct_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("agent_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("from_admin", sa.Boolean(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_direct_messages_agent", "direct_messages", ["agent_id", "id"])
    op.add_column("push_devices", sa.Column("agent_user_id", sa.Integer(), nullable=True))


def downgrade():
    op.drop_column("push_devices", "agent_user_id")
    op.drop_index("ix_direct_messages_agent", table_name="direct_messages")
    op.drop_table("direct_messages")
