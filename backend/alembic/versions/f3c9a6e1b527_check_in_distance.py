"""distance from the polling unit at check-in

Revision ID: f3c9a6e1b527
Revises: e2b8f5d0a416
"""
from alembic import op
import sqlalchemy as sa

revision = "f3c9a6e1b527"
down_revision = "e2b8f5d0a416"
branch_labels = None
depends_on = None


def upgrade():
    existing = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("agent_check_ins")}
    if "distance_m" not in existing:
        op.add_column("agent_check_ins", sa.Column("distance_m", sa.Integer, nullable=True))
    if "accuracy_m" not in existing:
        op.add_column("agent_check_ins", sa.Column("accuracy_m", sa.Integer, nullable=True))


def downgrade():
    op.drop_column("agent_check_ins", "accuracy_m")
    op.drop_column("agent_check_ins", "distance_m")
