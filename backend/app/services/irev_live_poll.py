"""Polling engine. Caller supplies an authorized source fetcher and durable state store."""
import hashlib
import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable, Protocol

from app.services.irev_source_adapter import normalize_response


class StateStore(Protocol):
    def get_hash(self, election_id: str, ward_id: str) -> str | None: ...
    def save(self, election_id: str, ward_id: str, digest: str, snapshot: dict) -> None: ...


@dataclass(frozen=True)
class PollOutcome:
    status: str
    checked_at: str
    snapshot: dict | None = None


def poll_once(fetch: Callable[[str, str], str], store: StateStore,
              election_id: str, ward_id: str, *, complete: bool = False) -> PollOutcome:
    checked = datetime.now(timezone.utc).isoformat()
    try:
        raw = fetch(election_id, ward_id)
        snapshot = normalize_response(raw, election_id, ward_id, complete=complete)
        snapshot["live"] = True
        snapshot["checked_at"] = checked
        snapshot["persisted"] = False
        # Sort to avoid treating response ordering as a change.
        canonical = sorted(snapshot["records"], key=lambda row: row["code"])
        digest = hashlib.sha256(json.dumps(
            {"complete": complete, "records": canonical}, sort_keys=True,
            separators=(",", ":")).encode()).hexdigest()
        if store.get_hash(election_id, ward_id) == digest:
            return PollOutcome("unchanged", checked, snapshot)
        store.save(election_id, ward_id, digest, snapshot)
        snapshot["persisted"] = True
        return PollOutcome("changed", checked, snapshot)
    except (TimeoutError, OSError):
        return PollOutcome("source_unavailable", checked)
    except ValueError:
        return PollOutcome("invalid_response", checked)


def run_loop(fetch, store, election_id, ward_id, *, interval=60, complete=False,
             stop: Callable[[], bool], report: Callable[[PollOutcome], None],
             sleep: Callable[[float], None] = time.sleep):
    if interval < 30:
        raise ValueError("Polling interval must be at least 30 seconds")
    while not stop():
        outcome = poll_once(fetch, store, election_id, ward_id, complete=complete)
        report(outcome)
        sleep(interval * 2 if outcome.status == "source_unavailable" else interval)
