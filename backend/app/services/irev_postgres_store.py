"""PostgreSQL IReV snapshot and audit store.

No network access or scheduler is started here.
"""
import re
from collections import Counter
from datetime import datetime, timezone

from sqlalchemy import text


def normalize_key(election_id, ward_id):
    if not isinstance(election_id, str) or not re.fullmatch(r"[0-9a-fA-F]{24}", election_id):
        raise ValueError("Invalid election ID")
    if not isinstance(ward_id, str) or not ward_id.strip() or len(ward_id.strip()) > 100:
        raise ValueError("Invalid ward ID")
    return election_id.lower(), ward_id.strip()


def counts(snapshot):
    records = snapshot.get("records")
    if not isinstance(records, list):
        raise ValueError("Snapshot must contain records")
    allowed = {"uploaded", "not_uploaded", "unknown"}
    values = [r["status"] for r in records]
    if any(v not in allowed for v in values):
        raise ValueError("Invalid snapshot status")
    result = Counter(values)
    return tuple(result[v] for v in ("uploaded", "not_uploaded", "unknown"))


class PostgresIrevStore:
    def __init__(self, session_factory):
        self.session_factory = session_factory

    def get_hash(self, election_id, ward_id):
        key = normalize_key(election_id, ward_id)
        with self.session_factory() as db:
            return db.execute(text(
                "SELECT digest FROM irev_ward_snapshots WHERE election_id=:e AND ward_id=:w"
            ), dict(e=key[0], w=key[1])).scalar_one_or_none()

    def save(self, election_id, ward_id, digest, snapshot):
        self.record_check(election_id, ward_id, digest, snapshot)

    def record_check(self, election_id, ward_id, digest, snapshot):
        """Atomically update the latest snapshot and record a changed/unchanged check.

        PostgreSQL advisory lock serializes concurrent writes for the same ward.
        """
        e, w = normalize_key(election_id, ward_id)
        if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
            raise ValueError("Invalid digest")
        if (snapshot.get("election_id"), snapshot.get("ward_id")) != (e, w):
            raise ValueError("Snapshot key mismatch")
        uploaded, missing, unknown = counts(snapshot)
        # Serialize explicitly; never store transport secrets or raw responses.
        import json
        payload = json.dumps({**snapshot, "persisted": True})
        now = datetime.now(timezone.utc)
        with self.session_factory.begin() as db:
            db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
                       {"key": e + ":" + w})
            old = db.execute(text(
                "SELECT digest FROM irev_ward_snapshots WHERE election_id=:e AND ward_id=:w"
            ), {"e": e, "w": w}).scalar_one_or_none()
            changed = old != digest
            if changed:
                db.execute(text("""
                    INSERT INTO irev_ward_snapshots(election_id,ward_id,digest,snapshot,updated_at)
                    VALUES (:e,:w,:d,CAST(:payload AS JSON),:now)
                    ON CONFLICT(election_id,ward_id) DO UPDATE
                    SET digest=excluded.digest,snapshot=excluded.snapshot,updated_at=excluded.updated_at
                """), dict(e=e,w=w,d=digest,payload=payload,now=now))
            db.execute(text("""
                INSERT INTO irev_poll_history(election_id,ward_id,status,checked_at,digest,
                    uploaded_count,not_uploaded_count,unknown_count)
                VALUES (:e,:w,:status,:now,:d,:u,:n,:x)
            """), dict(e=e,w=w,status="changed" if changed else "unchanged",now=now,
                        d=digest,u=uploaded,n=missing,x=unknown))
        return changed

    def record_failure(self, election_id, ward_id, status):
        e, w = normalize_key(election_id, ward_id)
        if status not in {"source_unavailable", "invalid_response"}:
            raise ValueError("Invalid failure status")
        with self.session_factory.begin() as db:
            db.execute(text("""
                INSERT INTO irev_poll_history(election_id,ward_id,status,checked_at)
                VALUES (:e,:w,:status,:now)
            """), dict(e=e,w=w,status=status,now=datetime.now(timezone.utc)))

    def history(self, election_id, ward_id, limit=50):
        e, w = normalize_key(election_id, ward_id)
        if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 100:
            raise ValueError("Limit must be 1–100")
        with self.session_factory() as db:
            rows = db.execute(text("""
                SELECT id,election_id,ward_id,status,checked_at,digest,uploaded_count,
                       not_uploaded_count,unknown_count FROM irev_poll_history
                WHERE election_id=:e AND ward_id=:w ORDER BY id DESC LIMIT :limit
            """), dict(e=e,w=w,limit=limit)).mappings()
            return [dict(row) for row in rows]
