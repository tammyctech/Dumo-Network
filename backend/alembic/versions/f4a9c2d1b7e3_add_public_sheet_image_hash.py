"""add image hash to public result reports

Revision ID: f4a9c2d1b7e3
Revises: a7d2e9c4f1b8
Create Date: 2027-01-02
"""
from alembic import op
import sqlalchemy as sa

revision = "f4a9c2d1b7e3"
down_revision = "a7d2e9c4f1b8"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("public_result_reports", sa.Column("image_hash", sa.String(64), nullable=True))
    op.create_index("ix_public_result_reports_image_hash", "public_result_reports", ["image_hash"], unique=True)


def downgrade():
    op.drop_index("ix_public_result_reports_image_hash", table_name="public_result_reports")
    op.drop_column("public_result_reports", "image_hash")
