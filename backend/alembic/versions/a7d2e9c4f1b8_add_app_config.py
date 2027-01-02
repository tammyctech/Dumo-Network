"""App appearance and voter guide settings.

Revision ID: a7d2e9c4f1b8
Revises: c3f8a1d6e4b2
"""
from alembic import op
import sqlalchemy as sa

revision = "a7d2e9c4f1b8"
down_revision = "c3f8a1d6e4b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "app_config",
        sa.Column("key", sa.String(40), primary_key=True),
        sa.Column("value", sa.Text(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("app_config")
