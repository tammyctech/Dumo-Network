"""Store public result sheet images in PostgreSQL.

Revision ID: c4e8a1b7d920
Revises: 4d9c2a7e1b63
"""
from alembic import op
import sqlalchemy as sa

revision = "c4e8a1b7d920"
down_revision = "4d9c2a7e1b63"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "public_result_reports",
        sa.Column("image_data", sa.LargeBinary(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("public_result_reports", "image_data")
