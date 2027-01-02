"""add ai flag to public result reports

Revision ID: b8e1d5a3c6f2
Revises: f4a9c2d1b7e3
Create Date: 2027-01-02
"""
from alembic import op
import sqlalchemy as sa

revision = "b8e1d5a3c6f2"
down_revision = "f4a9c2d1b7e3"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("public_result_reports", sa.Column("ai_flag", sa.String(30), nullable=True))


def downgrade():
    op.drop_column("public_result_reports", "ai_flag")
