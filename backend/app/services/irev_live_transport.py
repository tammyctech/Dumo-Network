"""Explicitly configured read-only transport; does not discover or bypass access controls."""
import os
import re
from urllib.error import HTTPError
from urllib.parse import quote, urlsplit
from urllib.request import Request, HTTPRedirectHandler, build_opener

from app.services.irev_source_adapter import MAX_BYTES


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def make_fetcher():
    if os.environ.get("IREV_POLLING_ENABLED") != "true":
        raise ValueError("IReV polling is not enabled")
    template = os.environ.get("IREV_AUTHORIZED_URL_TEMPLATE", "")
    if template.count("{election_id}") != 1 or template.count("{ward_id}") != 1:
        raise ValueError("Configure an authorized URL template with election_id and ward_id")
    sample = template.replace("{election_id}", "a" * 24).replace("{ward_id}", "ward")
    parsed = urlsplit(sample)
    if (parsed.scheme != "https" or parsed.hostname != "www.inecelectionresults.ng"
            or parsed.username or parsed.password or parsed.fragment
            or parsed.port not in (None, 443)):
        raise ValueError("Only the official HTTPS host is allowed")
    opener = build_opener(NoRedirect())

    def fetch(election_id, ward_id):
        if not re.fullmatch(r"[0-9a-fA-F]{24}", election_id) or not isinstance(ward_id, str) or not ward_id or len(ward_id) > 100:
            raise ValueError("Invalid election or ward identifier")
        url = template.replace("{election_id}", quote(election_id, safe="")).replace(
            "{ward_id}", quote(ward_id, safe=""))
        request = Request(url, headers={"Accept": "application/json",
                                        "User-Agent": "VoteWatch/1.0"})
        try:
            with opener.open(request, timeout=10) as response:
                if response.status != 200:
                    raise OSError("Unexpected source status")
                body = response.read(MAX_BYTES + 1)
        except HTTPError as exc:
            raise OSError("Source rejected request: " + str(exc.code)) from exc
        if len(body) > MAX_BYTES:
            raise ValueError("Source response too large")
        try:
            return body.decode("utf-8")
        except UnicodeError as exc:
            raise ValueError("Invalid source encoding") from exc

    return fetch
