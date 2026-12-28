"""Public IReV connector boundary. Live transport is deliberately not implemented."""
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class ResultDocument:
    polling_unit_id: str
    status: str
    source_url: str | None


class Connector(Protocol):
    def result(self, election_id: str, polling_unit_id: str) -> ResultDocument: ...


class FixtureConnector:
    """Offline test connector; fixtures must never be presented as live INEC data."""
    def __init__(self, records: dict):
        self._records = records

    def result(self, election_id: str, polling_unit_id: str) -> ResultDocument:
        key = (election_id, polling_unit_id)
        if key not in self._records:
            return ResultDocument(polling_unit_id, "unknown", None)
        record = self._records[key]
        status = record["status"]
        url = record.get("source_url")
        if status not in {"uploaded", "not_uploaded", "unknown"}:
            raise ValueError("Invalid fixture status")
        if url is not None:
            raise ValueError("Offline fixtures cannot supply live source URLs")
        return ResultDocument(polling_unit_id, status, None)
