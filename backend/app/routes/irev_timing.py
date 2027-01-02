"""Administrator controls for the five-minute IReV loading-time report."""
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..security import require_admin
from ..services import irev_timing
from ..services.irev_links import resolve_irev_link

router = APIRouter(prefix="/api/irev-timing", tags=["IReV loading times"])


class Update(BaseModel):
    enabled: bool | None = None
    election_link: str | None = Field(default=None, max_length=2048)


def _view(db: Session) -> dict:
    current = irev_timing.settings(db)
    return {"enabled": current["enabled"], "election_id": current["election_id"],
            "reports": irev_timing.history(db)}


@router.get("")
def read(db: Session = Depends(get_db), _=Depends(require_admin)):
    return _view(db)


@router.put("")
def update(payload: Update, db: Session = Depends(get_db), _=Depends(require_admin)):
    changes: dict = {}
    if payload.enabled is not None:
        changes["enabled"] = payload.enabled
    if payload.election_link:
        try:
            election_id = resolve_irev_link(payload.election_link.strip()).get("election_id")
        except ValueError as exc:
            raise HTTPException(422, str(exc))
        if not election_id:
            raise HTTPException(422, "Open the election itself on IReV and copy that link.")
        changes["election_id"] = election_id.lower()
    irev_timing.save_settings(db, **changes)
    return _view(db)


@router.post("/check", status_code=202)
def check_now(tasks: BackgroundTasks, _=Depends(require_admin)):
    tasks.add_task(irev_timing.run_check)
    return {"status": "checking"}
