"""Time how long IReV takes to answer for the LGA, ward and polling unit pages.

The IReV pages are empty shells that fill from a public data address, so the data
each page waits for is what is timed, from PollEye's server. Only three requests
are made in a round, one ward at a time. No redirect is followed and nothing is
worked around: a refusal is reported as a refusal.
"""
import json
import logging
import threading
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import httpx
from sqlalchemy import text

from ..database import SessionLocal
from .irev_live_test import BASE, ELECTION_2023_GOVERNORSHIP, OBJECT_ID, SAMPLE_WARD
from .push_service import push_admins

logger = logging.getLogger(__name__)

# IReV's own number for Rivers: its states run alphabetically, with the FCT among them.
IREV_RIVERS_STATE = 33
EVERY = timedelta(minutes=5)
# A page is given this long before it counts as not opening.
GIVE_UP_SECONDS = 180
MAX_BYTES = 5_000_000
KEEP = 48
_running = threading.Lock()


def _read(db, key: str, default):
    value = db.execute(text("SELECT value FROM app_config WHERE key = :key"), {"key": key}).scalar()
    return json.loads(value) if value else default


def _write(db, key: str, value) -> None:
    db.execute(text("DELETE FROM app_config WHERE key = :key"), {"key": key})
    db.execute(text("INSERT INTO app_config (key, value) VALUES (:key, :value)"),
               {"key": key, "value": json.dumps(value)})


def settings(db) -> dict:
    return {"enabled": False, "election_id": ELECTION_2023_GOVERNORSHIP, "turn": 0,
            **_read(db, "irev_checks", {})}


def save_settings(db, **changes) -> dict:
    value = {**settings(db), **changes}
    _write(db, "irev_checks", value)
    db.commit()
    return value


def history(db) -> list[dict]:
    return _read(db, "irev_history", [])


def duration(seconds: float) -> str:
    if seconds < 60:
        return f"{seconds:.1f} s"
    return f"{int(seconds // 60)} min {int(seconds % 60)} s"


def connection_reason(error: Exception) -> str:
    """A few plain words for why a page could not be reached."""
    text = str(error).lower()
    if "name or service" in text or "getaddrinfo" in text or "name resolution" in text or "no address" in text:
        return "address not found"
    if "certificate" in text or "ssl" in text or "tls" in text:
        return "security certificate error"
    if "refused" in text:
        return "server refused"
    if "reset" in text or "disconnected" in text:
        return "server closed the connection"
    return type(error).__name__


def time_page(client: httpx.Client, url: str, *, sample_only: bool = False) -> tuple[float, str, bytes]:
    """Seconds taken, what went wrong ("" if nothing) and what came back."""
    started = time.monotonic()
    body = b""
    try:
        with client.stream("GET", url) as response:
            if response.status_code in (401, 403, 429):
                problem = f"refused us ({response.status_code})"
            elif response.status_code != 200:
                problem = f"error {response.status_code}"
            else:
                problem = ""
                for chunk in response.iter_bytes():
                    body += chunk
                    if time.monotonic() - started > GIVE_UP_SECONDS:
                        problem = "still loading after 3 minutes"
                        break
                    if len(body) > MAX_BYTES:
                        # A large sheet photo is timed up to this point.
                        problem = "" if sample_only else "answer too large"
                        break
    except httpx.TimeoutException:
        problem = "timed out"
    except httpx.HTTPError as error:
        problem = "could not connect: " + connection_reason(error)
    return time.monotonic() - started, problem, body


def _rows(body: bytes):
    try:
        data = json.loads(body)
    except ValueError:
        return None
    return data.get("data") if isinstance(data, dict) else data


def find_wards(data) -> list[tuple[str, str]]:
    """Every (id, name) inside any "wards" list of the LGA answer."""
    found: list[tuple[str, str]] = []
    if isinstance(data, dict):
        for key, value in data.items():
            if key == "wards" and isinstance(value, list):
                found += [(str(ward["_id"]), str(ward.get("name") or "")) for ward in value
                          if isinstance(ward, dict) and OBJECT_ID.fullmatch(str(ward.get("_id")))]
            else:
                found += find_wards(value)
    elif isinstance(data, list):
        for value in data:
            found += find_wards(value)
    return found


def _sheet_url(rows) -> str:
    for row in rows if isinstance(rows, list) else []:
        document = row.get("document") if isinstance(row, dict) else None
        url = document.get("url") if isinstance(document, dict) else None
        if isinstance(url, str):
            parts = urlsplit(url)
            host = (parts.hostname or "").lower()
            if parts.scheme == "https" and (host.endswith(".inecelectionresults.ng")
                                            or host.endswith(".amazonaws.com")
                                            or (host.startswith("irev-results.") and host.endswith(".digitaloceanspaces.com"))):
                return url
    return ""


def measure(election_id: str, turn: int, transport: httpx.BaseTransport | None = None) -> list[dict]:
    """Open the LGA list, one ward's unit list and one result sheet, in that order."""
    steps: list[dict] = []

    def record(page: str, seconds: float, problem: str) -> None:
        steps.append({"page": page, "seconds": round(seconds, 1), "problem": problem})

    headers = {"User-Agent": "PollEye-IReV-Monitor/1.0", "Accept": "application/json, image/*, application/pdf"}
    with httpx.Client(timeout=httpx.Timeout(GIVE_UP_SECONDS, connect=20), follow_redirects=False,
                      headers=headers, transport=transport) as client:
        seconds, problem, body = time_page(
            client, f"{BASE}/elections/{election_id}/lga/state/{IREV_RIVERS_STATE}")
        wards = find_wards(_rows(body))
        record("LGA and ward list", seconds, problem or ("" if wards else "ward list not recognised"))
        # A different ward each round, so all of them get checked in time.
        ward_id, ward_name = wards[turn % len(wards)] if wards else (SAMPLE_WARD, "sample ward")
        seconds, problem, body = time_page(client, f"{BASE}/elections/{election_id}/pus?ward={ward_id}")
        rows = _rows(body)
        record(f"Unit list ({ward_name or 'ward'})", seconds,
               problem or ("" if isinstance(rows, list) and rows else "no units came back"))
        url = _sheet_url(rows)
        if url:
            seconds, problem, _ = time_page(client, url, sample_only=True)
            record("Polling unit result sheet", seconds, problem)
        else:
            record("Polling unit result sheet", 0, "no sheet to open")
    return steps


def report_text(steps: list[dict]) -> tuple[str, str]:
    failed = [step for step in steps if step["problem"]]
    title = "IReV check: all pages opened" if not failed else f"IReV check: {len(failed)} of {len(steps)} had a problem"
    body = "\n".join(
        f"{step['page']}: {step['problem'] if step['problem'] else duration(step['seconds'])}" for step in steps)
    return title, body


def run_check(session_factory=SessionLocal, transport: httpx.BaseTransport | None = None) -> None:
    """One round: measure, keep the figures and alert the administrators."""
    if not _running.acquire(blocking=False):
        return
    try:
        with session_factory() as db:
            current = settings(db)
            save_settings(db, turn=current["turn"] + 1)
        steps = measure(current["election_id"], current["turn"], transport)
        title, body = report_text(steps)
        with session_factory() as db:
            entry = {"at": datetime.now(timezone.utc).isoformat(), "title": title, "steps": steps}
            _write(db, "irev_history", [entry, *history(db)][:KEEP])
            db.commit()
            push_admins(db, title=title, body=body, kind="admin_irev")
    finally:
        _running.release()


def run_if_due(session_factory=SessionLocal) -> None:
    with session_factory() as db:
        if not settings(db)["enabled"]:
            return
        last = history(db)
        # Measured from the last report, so a restart does not send an extra one.
        if last and datetime.now(timezone.utc) - datetime.fromisoformat(last[0]["at"]) < EVERY - timedelta(seconds=30):
            return
    run_check(session_factory)
