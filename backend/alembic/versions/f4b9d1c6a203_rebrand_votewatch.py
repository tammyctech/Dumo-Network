"""Rebrand saved organization settings to VoteWatch.

Revision ID: f4b9d1c6a203
Revises: e7c4a18b2d90
"""
from alembic import op
import sqlalchemy as sa

revision = "f4b9d1c6a203"
down_revision = "e7c4a18b2d90"
branch_labels = None
depends_on = None


def upgrade() -> None:
    settings = sa.table(
        "organization_settings",
        sa.column("id", sa.Integer),
        sa.column("organization_name", sa.String),
        sa.column("logo_title", sa.String),
        sa.column("logo_subtitle", sa.String),
        sa.column("logo_data_url", sa.Text),
        sa.column("background_image_data_url", sa.Text),
        sa.column("favicon_data_url", sa.Text),
        sa.column("primary_color", sa.String),
        sa.column("background_color", sa.String),
        sa.column("text_color", sa.String),
        sa.column("email_sender_name", sa.String),
        sa.column("landing_text", sa.JSON),
    )
    connection = op.get_bind()
    existing = connection.execute(
        sa.select(settings).where(settings.c.id == 1)
    ).mappings().first()
    if existing is None:
        return

    landing_text = dict(existing["landing_text"] or {})
    for key, item in landing_text.items():
        if not isinstance(item, dict):
            continue
        updated = dict(item)
        text = updated.get("text")
        if isinstance(text, str):
            updated["text"] = text.replace("VoteChecker", "VoteWatch")
        landing_text[key] = updated

    connection.execute(
        settings.update()
        .where(settings.c.id == 1)
        .values(
            organization_name="VoteWatch",
            logo_title="VoteWatch",
            logo_subtitle="Election Monitoring System",
            logo_data_url=None,
            background_image_data_url=None,
            favicon_data_url=None,
            email_sender_name="VoteWatch",
            landing_text=landing_text,
        )
    )


def downgrade() -> None:
    settings = sa.table(
        "organization_settings",
        sa.column("id", sa.Integer),
        sa.column("organization_name", sa.String),
        sa.column("logo_title", sa.String),
        sa.column("email_sender_name", sa.String),
        sa.column("landing_text", sa.JSON),
    )
    connection = op.get_bind()
    existing = connection.execute(
        sa.select(settings).where(settings.c.id == 1)
    ).mappings().first()
    if existing is None:
        return

    landing_text = dict(existing["landing_text"] or {})
    for key, item in landing_text.items():
        if isinstance(item, dict) and isinstance(item.get("text"), str):
            landing_text[key] = {
                **item,
                "text": item["text"].replace("VoteWatch", "VoteChecker"),
            }

    connection.execute(
        settings.update()
        .where(settings.c.id == 1)
        .values(
            organization_name="VoteChecker",
            logo_title="VoteChecker",
            email_sender_name="VoteChecker",
            landing_text=landing_text,
        )
    )
