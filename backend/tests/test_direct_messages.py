import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models import User
from app.routes.messages import (
    NewMessage, agent_threads, message_admin, message_agent, my_messages,
    thread_with_agent, unread_count,
)


class DirectMessageTests(unittest.TestCase):
    def test_each_side_sees_the_thread_and_unread_counts_clear(self):
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            admin = User(full_name="Admin", email="admin@example.com",
                         hashed_password="unused", role="admin", is_active=True)
            agent = User(full_name="Ada", email="ada@example.com",
                         hashed_password="unused", role="agent", is_active=True)
            other = User(full_name="Bola", email="bola@example.com",
                         hashed_password="unused", role="agent", is_active=True)
            db.add_all([admin, agent, other])
            db.commit()

            message_admin(NewMessage(body="Hello"), db, agent)
            self.assertEqual(unread_count(db, admin)["count"], 1)
            self.assertEqual(unread_count(db, agent)["count"], 0)
            self.assertEqual(agent_threads(db, admin)["threads"][0]["full_name"], "Ada")
            thread_with_agent(agent.id, db, admin)
            self.assertEqual(unread_count(db, admin)["count"], 0)

            message_agent(agent.id, NewMessage(body="Hi Ada"), db, admin)
            self.assertEqual(unread_count(db, agent)["count"], 1)
            self.assertEqual(unread_count(db, other)["count"], 0)
            self.assertEqual([m["body"] for m in my_messages(db, agent)["messages"]], ["Hello", "Hi Ada"])
            self.assertEqual(my_messages(db, other)["messages"], [])
        engine.dispose()


if __name__ == "__main__":
    unittest.main()
