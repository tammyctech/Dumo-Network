"""Allow longer notification messages.

Revision ID: d9a3f6c1b8e4
Revises: c5f8a1d3e7b2
"""
from alembic import op
import sqlalchemy as sa

revision = "d9a3f6c1b8e4"
down_revision = "c5f8a1d3e7b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("notification_events") as batch:
        batch.alter_column("body", existing_type=sa.String(500), type_=sa.Text(), existing_nullable=False)


def downgrade() -> None:
    with op.batch_alter_table("notification_events") as batch:
        batch.alter_column("body", existing_type=sa.Text(), type_=sa.String(500), existing_nullable=False)
