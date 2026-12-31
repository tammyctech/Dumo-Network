from alembic import op
import sqlalchemy as sa

revision = "b7d4e8a91c20"
down_revision = "9f2c7a1b4e60"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table("community_posts",
        sa.Column("id",sa.Integer(),primary_key=True),
        sa.Column("scope",sa.String(20),nullable=False),
        sa.Column("scope_key",sa.String(150),nullable=False),
        sa.Column("device_id",sa.String(80),nullable=False),
        sa.Column("display_name",sa.String(40),nullable=False),
        sa.Column("body",sa.String(2000),nullable=False),
        sa.Column("created_at",sa.DateTime(timezone=True),nullable=False),
        sa.Column("is_hidden",sa.Boolean(),nullable=False,server_default=sa.false()))
    op.create_index("ix_community_posts_scope_created","community_posts",["scope","scope_key","created_at"])
    op.create_index("ix_community_posts_device_created","community_posts",["device_id","created_at"])
    op.create_table("community_comments",
        sa.Column("id",sa.Integer(),primary_key=True),
        sa.Column("post_id",sa.Integer(),sa.ForeignKey("community_posts.id",ondelete="CASCADE"),nullable=False),
        sa.Column("device_id",sa.String(80),nullable=False),
        sa.Column("body",sa.String(2000),nullable=False),
        sa.Column("created_at",sa.DateTime(timezone=True),nullable=False))
    op.create_index("ix_community_comments_post","community_comments",["post_id"])

def downgrade():
    op.drop_index("ix_community_comments_post",table_name="community_comments")
    op.drop_table("community_comments")
    op.drop_index("ix_community_posts_device_created",table_name="community_posts")
    op.drop_index("ix_community_posts_scope_created",table_name="community_posts")
    op.drop_table("community_posts")
