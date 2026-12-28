import pytest
from app.services.irev_connector import FixtureConnector


def test_unknown_unit_is_not_treated_as_missing():
    result = FixtureConnector({}).result("election", "unit")
    assert result.status == "unknown"
    assert result.source_url is None


def test_uploaded_fixture_is_explicitly_offline():
    result = FixtureConnector({("election", "unit"): {"status": "uploaded"}}).result("election", "unit")
    assert result.status == "uploaded"
    assert result.source_url is None


def test_invalid_status_is_rejected():
    with pytest.raises(ValueError):
        FixtureConnector({("e", "u"): {"status": "verified"}}).result("e", "u")


def test_fixture_cannot_inject_source_url():
    with pytest.raises(ValueError):
        FixtureConnector({("e", "u"): {"status": "uploaded", "source_url": "https://example.com"}}).result("e", "u")
