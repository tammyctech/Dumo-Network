"""Validate administrator-provided public INEC IReV navigation links; never fetch remote content."""
import re
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

HOST = "www.inecelectionresults.ng"
ID = r"[0-9a-fA-F]{24}"
PATH = re.compile(rf"^/elections(?:/types/({ID})|/({ID})/context)/?$")
TYPE = re.compile(r"^[a-z][a-z0-9_-]{0,39}$")


def resolve_irev_link(value: str) -> dict:
    if len(value) > 2048 or value != value.strip():
        raise ValueError("Enter a valid public INEC IReV URL.")
    try:
        url = urlsplit(value)
        if url.scheme != "https" or url.netloc != HOST or url.fragment:
            raise ValueError
        match = PATH.fullmatch(url.path)
        query = parse_qs(url.query, keep_blank_values=True, strict_parsing=True)
        if not match or set(query) - {"type"} or any(len(v) != 1 for v in query.values()):
            raise ValueError
        election_type = query.get("type", [None])[0]
        if election_type is not None and not TYPE.fullmatch(election_type):
            raise ValueError
    except ValueError:
        raise ValueError("Use a public https://www.inecelectionresults.ng/elections/... IReV link.")
    identifier = (match.group(1) or match.group(2)).lower()
    path = f"/elections/types/{identifier}" if match.group(1) else f"/elections/{identifier}/context"
    canonical = urlunsplit(("https", HOST, path, urlencode({"type": election_type}) if election_type else "", ""))
    return {"url": canonical, "kind": "election_type" if match.group(1) else "election_context",
            "identifier": identifier, "election_type": election_type,
            "scope": "national election-type listing" if match.group(1) else "election context",
            "verified": False}
