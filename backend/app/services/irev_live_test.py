"""One-off, read-only check of the IReV data address using a 2023 Rivers ward.

Run only when an administrator asks. Nothing is saved, no redirect is followed
and no access control is worked around: whatever IReV answers is reported.
"""
import json
import re

import httpx

BASE = "https://lv001-g.inecelectionresults.ng/api/v1"
ELECTION_2023_GOVERNORSHIP = "6407de35ce35006e92182776"
SAMPLE_WARD = "5f0f3eca8f77bb3acad0ac32"
OBJECT_ID = re.compile(r"[0-9a-fA-F]{24}")
MAX_BYTES = 2_000_000


def summarize(text: str) -> dict:
    """Count polling units and result sheets when the answer looks as expected."""
    empty = {"recognised": False, "units": 0, "with_sheet": 0, "samples": []}
    try:
        data = json.loads(text)
    except ValueError:
        return empty
    if isinstance(data, dict):
        data = data.get("data")
    if not isinstance(data, list):
        return empty
    units = [row for row in data if isinstance(row, dict) and isinstance(row.get("polling_unit"), dict)]
    samples, with_sheet = [], 0
    for row in units:
        document = row.get("document")
        url = document.get("url") if isinstance(document, dict) else None
        url = url if isinstance(url, str) and url.startswith("https://") else None
        if url:
            with_sheet += 1
        if len(samples) < 5:
            unit = row["polling_unit"]
            samples.append({"code": str(unit.get("pu_code") or unit.get("code") or ""),
                            "name": str(unit.get("name") or ""), "sheet_url": url})
    return {"recognised": bool(units), "units": len(units), "with_sheet": with_sheet, "samples": samples}


def run_test(ward_id: str = SAMPLE_WARD, transport: httpx.BaseTransport | None = None) -> dict:
    if not OBJECT_ID.fullmatch(ward_id):
        raise ValueError("A ward ID is 24 letters and numbers.")
    url = f"{BASE}/elections/{ELECTION_2023_GOVERNORSHIP}/pus?ward={ward_id}"
    headers = {"User-Agent": "PollEye-IReV-Monitor/1.0", "Accept": "application/json"}
    result = {"url": url, "status": None, "content_type": "", "preview": "", "error": None, **summarize("")}
    try:
        with httpx.Client(timeout=httpx.Timeout(20, connect=8), follow_redirects=False,
                          headers=headers, transport=transport) as client:
            with client.stream("GET", url) as response:
                body = b""
                for chunk in response.iter_bytes():
                    body += chunk
                    if len(body) > MAX_BYTES:
                        result["error"] = "The answer was larger than 2 MB, so reading stopped."
                        break
                result["status"] = response.status_code
                result["content_type"] = response.headers.get("content-type", "")
    except httpx.HTTPError as exc:
        result["error"] = f"Could not reach IReV: {type(exc).__name__}"
        return result
    text = body.decode("utf-8", errors="replace")
    result["preview"] = text[:3000]
    if result["status"] == 200:
        result.update(summarize(text))
    return result
