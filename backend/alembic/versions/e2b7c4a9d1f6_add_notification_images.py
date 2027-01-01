"""Photos on notifications.

Revision ID: e2b7c4a9d1f6
Revises: d9a3f6c1b8e4
"""
from alembic import op
import sqlalchemy as sa

revision = "e2b7c4a9d1f6"
down_revision = "d9a3f6c1b8e4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notification_events", sa.Column("image_url", sa.String(500), nullable=False, server_default=""))
    op.create_table(
        "notification_images",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("content_type", sa.String(40), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("notification_images")
    op.drop_column("notification_events", "image_url")
