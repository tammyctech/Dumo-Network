"""Add anonymous polling-unit video reels.

Revision ID: d2f6a8c1e903
Revises: ab71c9d042ef, c6d8e2f4a901
"""
from alembic import op
import sqlalchemy as sa

revision = "d2f6a8c1e903"
down_revision = ("ab71c9d042ef", "c6d8e2f4a901")
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "trending_videos",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("uploader_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_alias", sa.String(40), nullable=False),
        sa.Column("caption", sa.String(500), nullable=False),
        sa.Column("lga", sa.String(100), nullable=False),
        sa.Column("ward", sa.String(100), nullable=False),
        sa.Column("polling_unit_name", sa.String(250), nullable=False),
        sa.Column("file_path", sa.String(500), nullable=False),
        sa.Column("content_type", sa.String(80), nullable=False),
        sa.Column("file_size", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="published"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_trending_videos_created_at", "trending_videos", ["created_at"])
    op.create_index("ix_trending_videos_status", "trending_videos", ["status"])


def downgrade() -> None:
    op.drop_index("ix_trending_videos_status", table_name="trending_videos")
    op.drop_index("ix_trending_videos_created_at", table_name="trending_videos")
    op.drop_table("trending_videos")
