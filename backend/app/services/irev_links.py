"""Validate public INEC IReV election, LGA, ward and polling-unit URLs."""
import re
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

HOSTS = {"www.inecelectionresults.ng", "inecelectionresults.ng", "irev.inecnigeria.org"}
ID = r"[0-9a-fA-F]{24}"
PATH = re.compile(
    rf"^/(?:pres/)?elections(?:/types/(?P<type_id>{ID})|/(?P<election_id>{ID})(?:/context(?:/ward/lga/(?P<ward_lga_id>{ID})|/pus/lga/(?P<pu_lga_id>{ID})/ward/(?P<ward_id>{ID}))?)?)?/?$"
)
TYPE = re.compile(r"^[a-z][a-z0-9_-]{0,39}$")


def resolve_irev_link(value: str) -> dict:
    if not isinstance(value, str) or len(value) > 2048 or value != value.strip():
        raise ValueError("Enter a valid public INEC IReV URL.")
    try:
        url = urlsplit(value)
        host = (url.hostname or "").lower()
        if url.scheme != "https" or host not in HOSTS or url.username or url.password or url.fragment:
            raise ValueError
        match = PATH.fullmatch(url.path)
        query = parse_qs(url.query, keep_blank_values=True, strict_parsing=False)
        if not match or set(query) - {"type", "state"} or any(len(v) != 1 for v in query.values()):
            raise ValueError
        election_type = query.get("type", [None])[0]
        if election_type is not None and not TYPE.fullmatch(election_type):
            raise ValueError
        state = query.get("state", [None])[0]
        if state is not None and not re.fullmatch(r"[A-Za-z0-9_-]{1,30}", state):
            raise ValueError
    except ValueError:
        raise ValueError("Use a public HTTPS INEC IReV election, LGA, ward or polling-unit URL.")
    groups = match.groupdict()
    identifier = groups.get("type_id") or groups.get("election_id")
    if not identifier:
        raise ValueError("The IReV URL does not contain a recognised election identifier.")
    return {
        "url": urlunsplit(("https", host, url.path, urlencode({k: v[0] for k, v in query.items()}), "")),
        "host": host, "kind": "election_type" if groups.get("type_id") else
        "polling_units" if groups.get("ward_id") else "lga_wards" if groups.get("ward_lga_id") else "election_context",
        "identifier": identifier.lower(), "election_id": groups.get("election_id"),
        "lga_id": groups.get("ward_lga_id") or groups.get("pu_lga_id"),
        "ward_id": groups.get("ward_id"), "election_type": election_type,
        "state_filter": state, "scope": "election-type listing" if groups.get("type_id") else "election results context",
        "verified": False,
    }
