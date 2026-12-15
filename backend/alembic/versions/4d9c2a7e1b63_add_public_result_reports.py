"""Add account-free public result sheet reports.

Revision ID: 4d9c2a7e1b63
Revises: ab71c9d042ef, 6d2a9f41bc83
"""
from alembic import op
import sqlalchemy as sa

revision = "4d9c2a7e1b63"
down_revision = ("ab71c9d042ef", "6d2a9f41bc83")
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "public_result_reports",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("election_id", sa.Integer(), sa.ForeignKey("elections.id"), nullable=False),
        sa.Column("polling_unit_id", sa.Integer(), sa.ForeignKey("polling_units.id"), nullable=False),
        sa.Column("image_path", sa.String(500), nullable=False),
        sa.Column("accredited_voters", sa.Integer(), nullable=False),
        sa.Column("valid_votes", sa.Integer(), nullable=False),
        sa.Column("rejected_votes", sa.Integer(), nullable=False),
        sa.Column("party_results", sa.JSON(), nullable=False),
        sa.Column("verification_status", sa.String(30), nullable=False, server_default="unverified"),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("accredited_voters >= 0", name="ck_public_report_accredited_nonnegative"),
        sa.CheckConstraint("valid_votes >= 0", name="ck_public_report_valid_nonnegative"),
        sa.CheckConstraint("rejected_votes >= 0", name="ck_public_report_rejected_nonnegative"),
    )
    op.create_index("ix_public_result_reports_unit", "public_result_reports", ["election_id", "polling_unit_id", "submitted_at"])
    op.create_index("ix_public_result_reports_submitted_at", "public_result_reports", ["submitted_at"])


def downgrade() -> None:
    op.drop_index("ix_public_result_reports_submitted_at", table_name="public_result_reports")
    op.drop_index("ix_public_result_reports_unit", table_name="public_result_reports")
    op.drop_table("public_result_reports")
