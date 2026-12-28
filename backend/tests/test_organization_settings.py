import importlib.util
from pathlib import Path
import unittest

from alembic.migration import MigrationContext
from alembic.operations import Operations
from pydantic import ValidationError
from sqlalchemy import JSON, Column, Integer, MetaData, String, Table, create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models import AuditLog, OrganizationSettings, User
from app.routes.organization_settings import (
    OrganizationSettingsPayload, get_organization_settings,
    update_organization_settings,
)
from app.services.organization_service import admin_notification_recipients


class OrganizationSettingsTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(self.engine)

    def tearDown(self):
        self.engine.dispose()

    def test_admin_can_save_and_load_settings(self):
        with Session(self.engine) as db:
            admin = User(full_name="Admin", email="admin@example.com", hashed_password="x", role="admin", is_active=True)
            db.add(admin); db.commit()
            payload = OrganizationSettingsPayload(
                organization_name="Dumo Youth Network", official_email="office@example.com",
                official_phone="+2348012345678", office_address="Rivers State",
                website="https://example.com", notification_emails=["Results@Example.com", "results@example.com"],
                email_sender_name="Dumo Network", sms_sender_name="Dumo",
            )
            saved = update_organization_settings(payload, db, admin)
            self.assertEqual(saved["notification_emails"], ["results@example.com"])
            self.assertEqual(get_organization_settings(db, admin)["official_phone"], "+2348012345678")
            self.assertIsNotNone(db.scalar(select(AuditLog).where(AuditLog.action == "UPDATE_ORGANIZATION")))
            self.assertIsNotNone(db.get(OrganizationSettings, 1))

    def test_configured_notification_addresses_are_included(self):
        with Session(self.engine) as db:
            admin = User(full_name="Admin", email="admin@example.com", hashed_password="x", role="admin", is_active=True)
            db.add(admin); db.flush()
            db.add(OrganizationSettings(
                id=1, organization_name="Dumo", notification_emails=["alerts@example.com"],
                email_sender_name="Dumo", updated_by=admin.id,
            ))
            db.commit()
            self.assertEqual(
                {email for email, _ in admin_notification_recipients(db)},
                {"admin@example.com", "alerts@example.com"},
            )

    def test_rejects_unapproved_logo_format(self):
        with self.assertRaises(ValidationError):
            OrganizationSettingsPayload(
                organization_name="Dumo", email_sender_name="Dumo",
                logo_data_url="data:text/plain;base64,SGVsbG8=",
            )

    def test_votewatch_migration_rebrands_saved_settings(self):
        migrations_dir = Path(__file__).parents[1] / "alembic" / "versions"
        migrations = []
        for module_name, filename in (
            ("votechecker_brand_migration", "e7c4a18b2d90_rebrand_votechecker.py"),
            ("votewatch_brand_migration", "f4b9d1c6a203_rebrand_votewatch.py"),
        ):
            spec = importlib.util.spec_from_file_location(module_name, migrations_dir / filename)
            self.assertIsNotNone(spec)
            self.assertIsNotNone(spec.loader)
            migration = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(migration)
            migrations.append(migration)

        metadata = MetaData()
        settings = Table(
            "organization_settings",
            metadata,
            Column("id", Integer, primary_key=True),
            Column("organization_name", String),
            Column("logo_title", String),
            Column("logo_subtitle", String),
            Column("logo_data_url", String),
            Column("background_image_data_url", String),
            Column("favicon_data_url", String),
            Column("primary_color", String),
            Column("background_color", String),
            Column("text_color", String),
            Column("email_sender_name", String),
            Column("landing_text", JSON),
        )
        migration_engine = create_engine("sqlite://")
        with migration_engine.begin() as connection:
            metadata.create_all(connection)
            connection.execute(
                settings.insert().values(
                    id=1,
                    organization_name="Dumo Youth Network",
                    logo_title="Dumo Youth Network",
                    logo_subtitle="Election Monitoring System",
                    logo_data_url="old-logo",
                    background_image_data_url="old-background",
                    favicon_data_url="old-favicon",
                    primary_color="#047857",
                    background_color="#f6f8f7",
                    text_color="#0f172a",
                    email_sender_name="Dumo Youth Network",
                    landing_text={
                        "hero_disclaimer": {
                            "text": "Dumo Youth Network reports are unofficial.",
                            "color": "#475569",
                        },
                        "custom": {
                            "text": "A custom landing message.",
                            "color": "#abcdef",
                        },
                    },
                )
            )
            with Operations.context(MigrationContext.configure(connection)):
                for migration in migrations:
                    migration.upgrade()

            saved = connection.execute(select(settings)).mappings().one()
            self.assertEqual(saved["organization_name"], "VoteWatch")
            self.assertEqual(saved["logo_title"], "VoteWatch")
            self.assertIsNone(saved["logo_data_url"])
            self.assertIsNone(saved["background_image_data_url"])
            self.assertIsNone(saved["favicon_data_url"])
            self.assertEqual(saved["primary_color"], "#25B7A2")
            self.assertEqual(saved["background_color"], "#FFFFFF")
            self.assertEqual(saved["text_color"], "#12233D")
            self.assertEqual(
                saved["landing_text"]["hero_disclaimer"]["text"],
                "VoteWatch reports are unofficial.",
            )
            self.assertEqual(saved["landing_text"]["hero_disclaimer"]["color"], "#64748B")
            self.assertEqual(
                saved["landing_text"]["custom"]["text"],
                "A custom landing message.",
            )
        migration_engine.dispose()


if __name__ == "__main__":
    unittest.main()
