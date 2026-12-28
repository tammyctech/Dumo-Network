"""Add persisted IReV portal sources and discovered publication records.

Revision ID: c6d8e2f4a901
Revises: ab71c9d042ef, f4b9d1c6a203
"""
from alembic import op
import sqlalchemy as sa

revision = "c6d8e2f4a901"
down_revision = ("ab71c9d042ef", "f4b9d1c6a203")
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "irev_portal_sources",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("label", sa.String(160), nullable=False),
        sa.Column("source_url", sa.String(2048), nullable=False),
        sa.Column("election_type", sa.String(40), nullable=True),
        sa.Column("external_election_id", sa.String(80), nullable=True),
        sa.Column("state", sa.String(100), nullable=False, server_default="Rivers"),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("access_confirmed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("check_interval_seconds", sa.Integer(), nullable=False, server_default="300"),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_status", sa.String(40), nullable=False, server_default="never_checked"),
        sa.Column("last_error", sa.String(1000), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("source_url", name="uq_irev_portal_source_url"),
    )
    op.create_table(
        "irev_portal_publications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("source_id", sa.Integer(), sa.ForeignKey("irev_portal_sources.id", ondelete="CASCADE"), nullable=False),
        sa.Column("external_key", sa.String(64), nullable=False),
        sa.Column("document_url", sa.String(2048), nullable=False),
        sa.Column("link_label", sa.String(500), nullable=True),
        sa.Column("polling_unit_code", sa.String(50), nullable=True),
        sa.Column("polling_unit_name", sa.String(200), nullable=True),
        sa.Column("lga_name", sa.String(120), nullable=True),
        sa.Column("ward_name", sa.String(160), nullable=True),
        sa.Column("first_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("document_sha256", sa.String(64), nullable=True),
        sa.Column("source_file_path", sa.String(500), nullable=True),
        sa.Column("extraction_status", sa.String(40), nullable=False, server_default="not_extracted"),
        sa.Column("extraction_data", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("source_id", "external_key", name="uq_irev_publication_source_key"),
    )
    op.create_index("ix_irev_portal_publications_source_id", "irev_portal_publications", ["source_id"])
    op.create_index("ix_irev_portal_publications_polling_unit_code", "irev_portal_publications", ["polling_unit_code"])
    op.create_index("ix_irev_publications_first_seen", "irev_portal_publications", ["first_seen_at"])


def downgrade() -> None:
    op.drop_index("ix_irev_publications_first_seen", table_name="irev_portal_publications")
    op.drop_index("ix_irev_portal_publications_polling_unit_code", table_name="irev_portal_publications")
    op.drop_index("ix_irev_portal_publications_source_id", table_name="irev_portal_publications")
    op.drop_table("irev_portal_publications")
    op.drop_table("irev_portal_sources")
