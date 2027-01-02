import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models import User
from app.routes.assignment_management import ResetAll, reset_all_agent_passwords
from app.security import verify_password


class ResetAllPasswordsTests(unittest.TestCase):
    def test_resets_agents_only_with_different_passwords(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            users = [User(full_name=name, email=name + "@example.com", phone_number=f"+23480123456{index}0",
                          hashed_password="unchanged", role=role, is_active=True)
                     for index, (name, role) in enumerate((("boss", "admin"), ("ada", "agent"), ("ben", "agent")))]
            db.add_all(users)
            db.commit()
            admin, ada, ben = users

            with self.assertRaises(HTTPException):
                reset_all_agent_passwords(ResetAll(confirmation="no"), db=db, admin=admin)
            accounts = reset_all_agent_passwords(ResetAll(confirmation="RESET ALL PASSWORDS"), db=db, admin=admin)["accounts"]

            self.assertEqual([item["name"] for item in accounts], ["ada", "ben"])
            self.assertNotEqual(accounts[0]["temporary_password"], accounts[1]["temporary_password"])
            self.assertTrue(verify_password(accounts[0]["temporary_password"], ada.hashed_password))
            self.assertTrue(ada.must_change_password and ben.must_change_password)
            self.assertEqual(admin.hashed_password, "unchanged")


if __name__ == "__main__":
    unittest.main()
