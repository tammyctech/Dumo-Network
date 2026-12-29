"""Rebrand saved organization settings to PollEye.

Revision ID: a9c3e5f7b1d2
Revises: e4a91c7b2d10
"""
from alembic import op
import sqlalchemy as sa

revision = "a9c3e5f7b1d2"
down_revision = "e4a91c7b2d10"
branch_labels = None
depends_on = None


def _rename(old: str, new: str) -> None:
    settings = sa.table(
        "organization_settings",
        sa.column("id", sa.Integer),
        sa.column("organization_name", sa.String),
        sa.column("logo_title", sa.String),
        sa.column("email_sender_name", sa.String),
        sa.column("landing_text", sa.JSON),
    )
    connection = op.get_bind()
    existing = connection.execute(sa.select(settings).where(settings.c.id == 1)).mappings().first()
    if existing is None:
        return

    values = {
        key: existing[key].replace(old, new)
        for key in ("organization_name", "logo_title", "email_sender_name")
        if existing[key]
    }
    values["landing_text"] = {
        key: {**item, "text": item["text"].replace(old, new)}
        if isinstance(item, dict) and isinstance(item.get("text"), str) else item
        for key, item in (existing["landing_text"] or {}).items()
    }
    connection.execute(settings.update().where(settings.c.id == 1).values(**values))


def upgrade() -> None:
    _rename("VoteWatch", "PollEye")


def downgrade() -> None:
    _rename("PollEye", "VoteWatch")
