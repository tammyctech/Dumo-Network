"""Allow anonymous LGA-level reels.

Revision ID: e4a91c7b2d10
Revises: d2f6a8c1e903
"""
from alembic import op
import sqlalchemy as sa

revision = "e4a91c7b2d10"
down_revision = "d2f6a8c1e903"
branch_labels = None
depends_on = None

def upgrade():
    op.alter_column("trending_videos", "uploader_id", existing_type=sa.Integer(), nullable=True)
    op.add_column("trending_videos", sa.Column("state", sa.String(100), nullable=False, server_default="Rivers"))
    op.alter_column("trending_videos", "state", server_default=None)

def downgrade():
    op.execute("DELETE FROM trending_videos WHERE uploader_id IS NULL")
    op.drop_column("trending_videos", "state")
    op.alter_column("trending_videos", "uploader_id", existing_type=sa.Integer(), nullable=False)
