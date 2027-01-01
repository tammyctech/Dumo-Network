import os
import unittest
from unittest.mock import patch

os.environ.setdefault("DATABASE_URL", "sqlite://")

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models import PushDevice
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

    def test_chat_messages_are_not_pushed(self):
        with Session() as db:
            push_service.queue_push(db, title="t", body="b", kind="community", scope="everyone", scope_key="everyone")
            self.assertNotIn("pending_pushes", db.info)
