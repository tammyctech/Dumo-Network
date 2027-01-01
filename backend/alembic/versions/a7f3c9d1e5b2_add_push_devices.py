"""Add mobile push notification devices."""
from alembic import op
import sqlalchemy as sa

revision = "a7f3c9d1e5b2"
down_revision = "f6e2a9c4b801"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "push_devices",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("device_id", sa.String(80), nullable=False, unique=True),
        sa.Column("token", sa.String(200), nullable=False, unique=True),
        sa.Column("unit_key", sa.String(150), nullable=False, server_default=""),
        sa.Column("ward_key", sa.String(150), nullable=False, server_default=""),
        sa.Column("lga_key", sa.String(150), nullable=False, server_default=""),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("push_devices")
