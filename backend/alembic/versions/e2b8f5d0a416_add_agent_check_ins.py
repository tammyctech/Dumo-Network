"""add agent check-ins

Revision ID: e2b8f5d0a416
Revises: c9f2a6b4d8e1
"""
from alembic import op
import sqlalchemy as sa

revision = "e2b8f5d0a416"
down_revision = "c9f2a6b4d8e1"
branch_labels = None
depends_on = None


def upgrade():
    if sa.inspect(op.get_bind()).has_table("agent_check_ins"):
        return
    op.create_table(
        "agent_check_ins",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("election_id", sa.Integer, sa.ForeignKey("elections.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("agent_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("polling_unit_id", sa.Integer, sa.ForeignKey("polling_units.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("election_id", "agent_id", "polling_unit_id", name="uq_agent_check_in"),
    )


def downgrade():
    op.drop_table("agent_check_ins")
