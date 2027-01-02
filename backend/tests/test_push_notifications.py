import os
import unittest
from unittest.mock import patch

os.environ.setdefault("DATABASE_URL", "sqlite://")

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models import PushDevice, User
from app.services import push_service


class PushDeliveryTests(unittest.TestCase):
    def test_push_reaches_only_the_audience_and_drops_dead_tokens(self):
        engine = create_engine("sqlite://")
        PushDevice.__table__.create(engine)
        with Session(engine) as db:
            db.add(PushDevice(device_id="device-one", token="ExpoPushToken[a]", lga_key="Bonny"))
            db.add(PushDevice(device_id="device-two", token="ExpoPushToken[b]", lga_key="Okrika"))
            db.commit()

        with patch.object(push_service.httpx, "post") as post:
            post.return_value.json.return_value = {"data": [{"status": "error", "details": {"error": "DeviceNotRegistered"}}]}
            push_service.deliver(engine, {"title": "t", "body": "b", "kind": "result", "scope": "lga", "scope_key": "Bonny"})

        self.assertEqual([m["to"] for m in post.call_args.kwargs["json"]], ["ExpoPushToken[a]"])
        with Session(engine) as db:
            self.assertEqual([d.token for d in db.query(PushDevice)], ["ExpoPushToken[b]"])

    def test_report_says_why_a_push_failed(self):
        engine = create_engine("sqlite://")
        PushDevice.__table__.create(engine)
        with Session(engine) as db:
            db.add(PushDevice(device_id="device-one", token="ExpoPushToken[a]"))
            db.commit()
        message = {"title": "t", "body": "b", "kind": "announcement", "scope": "everyone", "scope_key": "everyone"}

        with patch.object(push_service.httpx, "post") as post:
            post.return_value.json.return_value = {"data": [{"status": "error", "message": "No key", "details": {"error": "InvalidCredentials"}}]}
            report = push_service.deliver(engine, message)

        self.assertEqual(report, {"phones": 1, "accepted": 0, "problem": "InvalidCredentials No key"})

    def test_chat_push_follows_room_choice_and_skips_sender(self):
        engine = create_engine("sqlite://")
        PushDevice.__table__.create(engine)
        with Session(engine) as db:
            db.add(PushDevice(device_id="sender", token="ExpoPushToken[a]", chat_quiet=False))
            db.add(PushDevice(device_id="listener", token="ExpoPushToken[b]", chat_quiet=False))
            db.add(PushDevice(device_id="opted-out", token="ExpoPushToken[c]", chat_rooms="unit", chat_quiet=False))
            db.commit()

        with patch.object(push_service.httpx, "post") as post:
            post.return_value.json.return_value = {"data": [{"status": "ok"}]}
            push_service.deliver(engine, {"title": "t", "body": "b", "kind": "community", "scope": "everyone",
                                          "scope_key": "everyone", "exclude_device": "sender"})

        self.assertEqual([m["to"] for m in post.call_args.kwargs["json"]], ["ExpoPushToken[b]"])

    def test_chat_reply_reaches_only_that_agents_phone(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            ada = User(full_name="Ada", email="ada@example.com", hashed_password="x", role="agent", is_active=True)
            bola = User(full_name="Bola", email="bola@example.com", hashed_password="x", role="agent", is_active=True)
            db.add_all([ada, bola])
            db.commit()
            ada_id = ada.id
            db.add_all([
                PushDevice(device_id="phone-ada", token="ExpoPushToken[ada]", agent_user_id=ada.id),
                PushDevice(device_id="phone-bola", token="ExpoPushToken[bola]", agent_user_id=bola.id),
                PushDevice(device_id="phone-guest", token="ExpoPushToken[guest]"),
            ])
            db.commit()
        with patch.object(push_service.httpx, "post") as post:
            post.return_value.json.return_value = {"data": [{"status": "ok", "id": "1"}]}
            push_service.deliver(engine, {"title": "t", "body": "b", "kind": "agent_message",
                                          "scope": "agent", "scope_key": str(ada_id)})
        self.assertEqual([item["to"] for item in post.call_args.kwargs["json"]], ["ExpoPushToken[ada]"])
        engine.dispose()

    def test_admin_alerts_reach_only_active_administrator_phones(self):
        engine = create_engine("sqlite://")
        PushDevice.__table__.create(engine)
        User.__table__.create(engine)
        with Session(engine) as db:
            people = [("admin", True), ("admin", False), ("agent", True)]
            for index, (role, active) in enumerate(people, start=1):
                db.add(User(id=index, full_name=f"Person {index}", email=f"p{index}@example.com",
                            hashed_password="x", role=role, is_active=active))
                db.add(PushDevice(device_id=f"device-{index}", token=f"ExpoPushToken[{index}]", admin_user_id=index))
            db.add(PushDevice(device_id="device-public", token="ExpoPushToken[public]"))
            db.commit()

        with patch.object(push_service.httpx, "post") as post:
            post.return_value.json.return_value = {"data": []}
            push_service.deliver(engine, {"title": "t", "body": "b", "kind": "admin_result", "scope": "admins", "scope_key": "admins"})

        self.assertEqual([m["to"] for m in post.call_args.kwargs["json"]], ["ExpoPushToken[1]"])
