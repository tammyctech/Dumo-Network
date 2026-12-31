"""Store agent result sheet images in PostgreSQL.

Revision ID: d7f2a9c4b811
Revises: c4e8a1b7d920
"""
from alembic import op
import sqlalchemy as sa

revision = "d7f2a9c4b811"
down_revision = "c4e8a1b7d920"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "result_evidence",
        sa.Column("image_data", sa.LargeBinary(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("result_evidence", "image_data")
