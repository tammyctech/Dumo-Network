"""Location limits for signed-in users who are not administrators."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AgentAssignment, PollingUnit, User


def user_lgas(db: Session, user: User) -> list[str] | None:
    """LGAs the user may see. None means unrestricted (administrators).

    An empty list means the user has no assignment and sees no location data.
    """
    if user.role == "admin":
        return None
    return list(db.scalars(
        select(PollingUnit.lga)
        .join(AgentAssignment, AgentAssignment.polling_unit_id == PollingUnit.id)
        .where(AgentAssignment.agent_id == user.id, PollingUnit.state == "Rivers")
        .distinct()
        .order_by(PollingUnit.lga)
    ).all())
