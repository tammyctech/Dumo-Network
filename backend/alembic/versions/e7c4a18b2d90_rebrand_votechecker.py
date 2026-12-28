"""Rebrand saved organization settings to VoteChecker.

Revision ID: e7c4a18b2d90
Revises: 4d9c2a7e1b63
"""
from alembic import op
import sqlalchemy as sa

revision = "e7c4a18b2d90"
down_revision = "4d9c2a7e1b63"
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

    color_updates = {
        "#0f172a": "#12233D",
        "#1e293b": "#12233D",
        "#0c4a6e": "#12233D",
        "#0284c7": "#25B7A2",
        "#0369a1": "#25B7A2",
        "#475569": "#64748B",
        "#ffffff": "#FFFFFF",
    }
    landing_text = dict(existing["landing_text"] or {})
    for key, item in landing_text.items():
        if not isinstance(item, dict):
            continue
        updated = dict(item)
        text = updated.get("text")
        if isinstance(text, str):
            updated["text"] = (
                text.replace("Dumo Youth Network", "VoteChecker")
                .replace("Dumo Network", "VoteChecker")
            )
        color = updated.get("color")
        if isinstance(color, str):
            updated["color"] = color_updates.get(color.lower(), color)
        landing_text[key] = updated

    connection.execute(
        settings.update()
        .where(settings.c.id == 1)
        .values(
            organization_name="VoteChecker",
            logo_title="VoteChecker",
            logo_subtitle="Election Monitoring System",
            logo_data_url=None,
            background_image_data_url=None,
            favicon_data_url=None,
            primary_color="#25B7A2",
            background_color="#FFFFFF",
            text_color="#12233D",
            email_sender_name="VoteChecker",
            landing_text=landing_text,
        )
    )


def downgrade() -> None:
    settings = sa.table(
        "organization_settings",
        sa.column("id", sa.Integer),
        sa.column("organization_name", sa.String),
        sa.column("logo_title", sa.String),
        sa.column("primary_color", sa.String),
        sa.column("background_color", sa.String),
        sa.column("text_color", sa.String),
        sa.column("email_sender_name", sa.String),
    )
    op.get_bind().execute(
        settings.update()
        .where(settings.c.id == 1)
        .values(
            organization_name="Dumo Youth Network",
            logo_title="Dumo Youth Network",
            primary_color="#047857",
            background_color="#f6f8f7",
            text_color="#0f172a",
            email_sender_name="Dumo Youth Network",
        )
    )
