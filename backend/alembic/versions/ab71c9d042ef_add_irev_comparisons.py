"""Add administrator IReV comparison imports.

Revision ID: ab71c9d042ef
Revises: 4b9d3e71a2f0, 5c1d8e2f4a70
"""
from alembic import op
import sqlalchemy as sa

revision = "ab71c9d042ef"
down_revision = ("4b9d3e71a2f0", "5c1d8e2f4a70")
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "ix_result_submissions_recent", "result_submissions", ["submitted_at", "id"]
    )
    op.create_table(
        "irev_comparisons",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("submission_id", sa.Integer(), sa.ForeignKey("result_submissions.id"), nullable=False),
        sa.Column("imported_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("source_file_path", sa.String(500), nullable=False),
        sa.Column("source_filename", sa.String(255), nullable=False),
        sa.Column("accredited_voters", sa.Integer(), nullable=False),
        sa.Column("valid_votes", sa.Integer(), nullable=False),
        sa.Column("rejected_votes", sa.Integer(), nullable=False),
        sa.Column("party_results", sa.JSON(), nullable=False),
        sa.Column("notes", sa.String(2000), nullable=True),
        sa.Column("imported_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_irev_comparisons_submission_id", "irev_comparisons", ["submission_id"])


def downgrade() -> None:
    op.drop_index("ix_irev_comparisons_submission_id", table_name="irev_comparisons")
    op.drop_table("irev_comparisons")
    op.drop_index("ix_result_submissions_recent", table_name="result_submissions")
