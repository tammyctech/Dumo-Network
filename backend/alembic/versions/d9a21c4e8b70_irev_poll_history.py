"""Persist IReV ward snapshots and polling audit history.

Revision ID: d9a21c4e8b70
Revises: ab71c9d042ef
"""
from alembic import op
import sqlalchemy as sa

revision = "d9a21c4e8b70"
down_revision = "ab71c9d042ef"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "irev_ward_snapshots",
        sa.Column("election_id", sa.String(24), primary_key=True),
        sa.Column("ward_id", sa.String(100), primary_key=True),
        sa.Column("digest", sa.String(64), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "irev_poll_history",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("election_id", sa.String(24), nullable=False),
        sa.Column("ward_id", sa.String(100), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("digest", sa.String(64), nullable=True),
        sa.Column("uploaded_count", sa.Integer(), nullable=True),
        sa.Column("not_uploaded_count", sa.Integer(), nullable=True),
        sa.Column("unknown_count", sa.Integer(), nullable=True),
        sa.CheckConstraint("status IN ('changed', 'unchanged', 'source_unavailable', 'invalid_response')", name="ck_irev_poll_history_status"),
    )
    op.create_index("ix_irev_poll_history_ward_time", "irev_poll_history", ["election_id", "ward_id", "checked_at"])


def downgrade():
    op.drop_index("ix_irev_poll_history_ward_time", table_name="irev_poll_history")
    op.drop_table("irev_poll_history")
    op.drop_table("irev_ward_snapshots")
