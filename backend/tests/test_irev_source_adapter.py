import json
import pytest
from app.services.irev_source_adapter import normalize_response

ELECTION = "a" * 24
CODE = "30/18/07/001"


def adapt(records, **kwargs):
    return normalize_response(json.dumps(records), ELECTION, "ward-1", **kwargs)


def test_complete_statuses():
    result = adapt([{"code": CODE, "uploaded": True},
                    {"code": "30/18/07/002", "uploaded": False}], complete=True)
    assert [r["status"] for r in result["records"]] == ["uploaded", "not_uploaded"]
    assert result["live"] is False


def test_partial_negative_is_unknown():
    assert adapt([{"code": CODE, "uploaded": False}])["records"][0]["status"] == "unknown"


def test_missing_and_null_are_unknown():
    result = adapt([{"code": CODE}, {"code": "30/18/07/002", "uploaded": None}], complete=True)
    assert all(r["status"] == "unknown" for r in result["records"])


def test_duplicate_and_non_rivers_rejected():
    with pytest.raises(ValueError):
        adapt([{"code": CODE}, {"code": CODE}])
    with pytest.raises(ValueError):
        adapt([{"code": "24/18/07/001"}])


def test_invalid_completeness_rejected():
    with pytest.raises(ValueError):
        adapt([], complete="false")
