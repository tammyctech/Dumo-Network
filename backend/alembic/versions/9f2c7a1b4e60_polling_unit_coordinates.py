from alembic import op
import sqlalchemy as sa
revision="9f2c7a1b4e60"
down_revision="e4a91c7b2d10"
branch_labels=None
depends_on=None
def upgrade():
    op.create_table("polling_unit_coordinates",sa.Column("polling_unit_id",sa.Integer(),sa.ForeignKey("polling_units.id",ondelete="CASCADE"),primary_key=True),sa.Column("latitude",sa.Float(),nullable=False),sa.Column("longitude",sa.Float(),nullable=False),sa.Column("source",sa.String(500),nullable=False),sa.Column("source_date",sa.Date(),nullable=False),sa.CheckConstraint("latitude BETWEEN 4 AND 6 AND longitude BETWEEN 6 AND 8",name="ck_rivers_coordinates"))
def downgrade():
    op.drop_table("polling_unit_coordinates")
