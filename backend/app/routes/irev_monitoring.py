"""Read-only monitor for administrator-supplied public INEC IReV links."""
import hashlib
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import SessionLocal, get_db
from ..models import AuditLog, IrevPortalPublication, IrevPortalSource, PollingUnit, User
from ..political_parties import REGISTERED_POLITICAL_PARTIES
from ..security import require_admin
from ..services.irev_links import HOSTS, resolve_irev_link
from ..services.irev_live_test import SAMPLE_WARD, run_test

router = APIRouter(prefix="/api/admin/irev-monitoring", tags=["INEC IReV Live Monitoring"])
logger = logging.getLogger(__name__)
MAX_HTML_BYTES = 5 * 1024 * 1024
MAX_PDF_BYTES = 20 * 1024 * 1024
# INEC publishes some result PDFs from this dedicated public object-storage host.
# Keep it separate from source-page hosts so arbitrary external URLs remain blocked.
DOCUMENT_HOSTS = {"irev-results.lon1.digitaloceanspaces.com"}
UPLOAD_DIR = Path(os.getenv("IREV_DOCUMENT_DIR", "uploads/irev_portal")).resolve()
PU_CODE = re.compile(r"(?<!\d)(\d{2}/\d{2}/\d{2}/\d{3})(?!\d)")


class SourceCreate(BaseModel):
    label: str = Field(min_length=2, max_length=160)
    source_url: str = Field(min_length=10, max_length=2048)
    state: str = Field(default="Rivers", max_length=100)


class EnableSource(BaseModel):
    enabled: bool
    access_confirmed: bool = False
    check_interval_seconds: int = Field(default=300, ge=300, le=3600)


class PublicationReview(BaseModel):
    polling_unit_code: str = Field(min_length=1, max_length=50)
    party_results: dict[str, int]
    accredited_voters: int = Field(ge=0)
    valid_votes: int = Field(ge=0)
    rejected_votes: int = Field(ge=0)
    notes: str | None = Field(default=None, max_length=2000)


class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.anchor = None
        self.label = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a" and attrs.get("href"):
            self.anchor, self.label = attrs["href"], []
        elif tag in {"iframe", "embed"} and attrs.get("src"):
            self.links.append((attrs["src"], attrs.get("title") or tag))
        elif tag == "object" and attrs.get("data"):
            self.links.append((attrs["data"], attrs.get("title") or "document"))

    def handle_data(self, data):
        if self.anchor is not None:
            self.label.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self.anchor is not None:
            self.links.append((self.anchor, re.sub(r"\s+", " ", " ".join(self.label)).strip()[:500]))
            self.anchor, self.label = None, []


def _safe_url(value: str, base: str | None = None, *, allow_document_storage: bool = False) -> str | None:
    candidate = urljoin(base, value) if base else value
    try:
        parts = urlsplit(candidate)
        host = (parts.hostname or "").lower()
        allowed_hosts = HOSTS | (DOCUMENT_HOSTS if allow_document_storage else set())
        if parts.scheme != "https" or host not in allowed_hosts:
            return None
        if parts.username or parts.password or parts.fragment:
            return None
        return candidate
    except ValueError:
        return None


def _fetch_page(url: str) -> tuple[str, str]:
    current = _safe_url(url)
    if not current:
        raise ValueError("Use an approved public HTTPS INEC IReV URL.")
    headers = {"User-Agent": "PollEye-IReV-Monitor/1.0 (public result link checker)"}
    with httpx.Client(timeout=httpx.Timeout(20, connect=8), follow_redirects=False, headers=headers) as client:
        response = None
        for _ in range(4):
            response = client.get(current)
            if response.status_code not in {301, 302, 303, 307, 308}:
                break
            target = response.headers.get("location")
            current = _safe_url(target, current) if target else None
            if not current:
                raise ValueError("INEC redirected outside approved IReV domains; request stopped.")
        if response is None:
            raise ValueError("No response received from IReV.")
        response.raise_for_status()
        if "text/html" not in response.headers.get("content-type", "").lower():
            raise ValueError("The source URL did not return an HTML page.")
        if len(response.content) > MAX_HTML_BYTES:
            raise ValueError("The IReV page exceeded the 5 MB safety limit.")
        return response.content.decode(response.encoding or "utf-8", errors="replace"), current


def _extract_pdf(content: bytes) -> dict:
    if not content.startswith(b"%PDF-") or len(content) > MAX_PDF_BYTES:
        raise ValueError("The document is not a valid PDF within the 20 MB limit.")
    import fitz
    import pytesseract
    from PIL import Image, ImageOps, ImageEnhance
    from pytesseract import Output
    from io import BytesIO

    doc = fitz.open(stream=content, filetype="pdf")
    page_text = []
    layout_words = []
    header_words = []
    try:
        if not 1 <= doc.page_count <= 8:
            raise ValueError("Automatic extraction supports PDF documents of 1–8 pages.")
        for page in doc:
            native = page.get_text("text").strip()
            pixmap = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
            image = Image.open(BytesIO(pixmap.tobytes("png"))).convert("L")
            image = ImageOps.autocontrast(image)
            image = ImageEnhance.Contrast(image).enhance(1.35)
            if len(re.sub(r"\s+", "", native)) >= 40:
                page_text.append(native)
                if page.number == 0:
                    layout_words = []
            else:
                # Sparse-text mode preserves table cells better than a single
                # page-wide OCR pass on photographed EC8B forms.
                data = pytesseract.image_to_data(
                    image, config="--oem 1 --psm 11", output_type=Output.DICT
                )
                if page.number == 0:
                    header_data = pytesseract.image_to_data(
                        image, config="--oem 1 --psm 6", output_type=Output.DICT
                    )
                    for j, value in enumerate(header_data["text"]):
                        token = str(value).strip()
                        if not token or int(header_data["conf"][j]) < 10:
                            continue
                        header_words.append({
                            "text": token,
                            "x": int(header_data["left"][j]),
                            "y": int(header_data["top"][j]),
                            "w": int(header_data["width"][j]),
                            "h": int(header_data["height"][j]),
                            "page_width": image.width,
                            "page_height": image.height,
                        })
                words = []
                for i, value in enumerate(data["text"]):
                    token = str(value).strip()
                    if not token or int(data["conf"][i]) < 15:
                        continue
                    words.append({
                        "text": token,
                        "x": int(data["left"][i]),
                        "y": int(data["top"][i]),
                        "w": int(data["width"][i]),
                        "h": int(data["height"][i]),
                        "confidence": float(data["conf"][i]),
                        "page_width": image.width,
                        "page_height": image.height,
                    })
                if page.number == 0:
                    layout_words = words
                page_text.append(pytesseract.image_to_string(image, config="--oem 1 --psm 11"))
        raw = "\n".join(page_text)[:30000]
    finally:
        doc.close()

    lines = [re.sub(r"\s+", " ", line).strip() for line in raw.splitlines() if line.strip()]
    parties = {}
    party_warnings = []
    # EC8B party rows are a fixed table: party acronyms occupy the left column
    # and handwritten vote figures occupy the immediately adjacent figures
    # column. Pair OCR words by their vertical position, not by whole-page line
    # order, which often interleaves signatures and words-in-figures.
    if layout_words:
        width = layout_words[0]["page_width"]
        height = layout_words[0]["page_height"]
        for acronym, _full_name in REGISTERED_POLITICAL_PARTIES:
            labels = [
                word for word in layout_words
                if word["text"].upper().strip(".,:;|") == acronym
                and 0.34 <= word["y"] / height <= 0.79
                and 0.13 <= word["x"] / width <= 0.34
            ]
            if not labels:
                continue
            label = labels[0]
            row_y = label["y"] + label["h"] / 2
            candidates = [
                word for word in layout_words
                if 0.30 <= word["x"] / width <= 0.49
                and abs((word["y"] + word["h"] / 2) - row_y) <= height * 0.012
                and re.fullmatch(r"\d{1,4}", word["text"].replace(",", ""))
            ]
            if candidates:
                candidate = min(candidates, key=lambda word: abs((word["y"] + word["h"] / 2) - row_y))
                parties[acronym] = int(candidate["text"].replace(",", ""))
            else:
                party_warnings.append(f"No confidently read figure found in the figures column for {acronym}.")
    # Retain a conservative text fallback only where layout OCR did not identify
    # any party rows. It remains a proposal and is never auto-published as final.
    if not parties:
        for acronym, full_name in REGISTERED_POLITICAL_PARTIES:
            for line in lines:
                upper = line.upper()
                token = re.search(rf"(?<![A-Z]){re.escape(acronym)}(?![A-Z])", upper)
                if not token and full_name.upper() in upper:
                    token = re.search(re.escape(full_name.upper()), upper)
                if not token:
                    continue
                values = re.findall(r"(?<![A-Za-z])\d[\d,]*", upper[token.end():])
                if values:
                    parties[acronym] = int(values[-1].replace(",", ""))
                break

    def field(pattern):
        for i, line in enumerate(lines):
            if re.search(pattern, line, re.I):
                values = re.findall(r"(?<![A-Za-z])\d[\d,]*", " ".join(lines[i:i + 2]))
                if values:
                    try:
                        return int(values[-1].replace(",", ""))
                    except ValueError:
                        pass
        return None

    # The four INEC geographic code boxes are printed separately on the form.
    # Read their values from the upper-right code column and preserve leading
    # zeroes when a four-part polling-unit code can be assembled.
    code_parts = []
    if layout_words or header_words:
        source_words = layout_words + header_words
        width = source_words[0]["page_width"]
        height = source_words[0]["page_height"]
        code_tokens = sorted(
            [
                word for word in source_words
                if 0.72 <= word["x"] / width <= 0.94
                and 0.10 <= word["y"] / height <= 0.23
                and re.fullmatch(r"\d{1,3}", word["text"])
            ],
            key=lambda word: word["y"],
        )
        code_rows = []
        for word in code_tokens:
            if code_rows and abs(word["y"] - code_rows[-1]["y"]) <= height * 0.01:
                if len(word["text"]) > len(code_rows[-1]["text"]):
                    code_rows[-1] = word
            else:
                code_rows.append(word)
        code_parts = [
            word["text"].zfill(2 if index < 3 else 3)
            for index, word in enumerate(code_rows[:4])
        ]
    code_candidates = sorted(set(PU_CODE.findall(raw)))
    if not code_candidates and len(code_parts) == 4:
        code_candidates = ["/".join(code_parts)]

    return {
        "polling_unit_codes": code_candidates,
        "party_results": parties,
        "party_extraction_warnings": party_warnings,
        "accredited_voters": field(r"accredit"),
        "valid_votes": field(r"valid\s+votes?"),
        "rejected_votes": field(r"reject(?:ed|ions?)\s+(?:votes?|ballots?)"),
        "raw_text": raw,
        "ocr_method": "ec8b_layout_aware_tesseract" if layout_words else "embedded_pdf_text",
        "needs_human_review": True,
        "official": False,
    }


@router.post("/publications/{publication_id}/review")
def review_publication(
    publication_id: int,
    payload: PublicationReview,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Save administrator-corrected IReV figures separately from raw OCR output."""
    item = db.get(IrevPortalPublication, publication_id)
    if item is None:
        raise HTTPException(404, "IReV publication not found.")
    code = re.sub(r"\s+", "", payload.polling_unit_code.strip())
    if not re.fullmatch(r"\d{2}/\d{2}/\d{2}/\d{3}", code):
        raise HTTPException(400, "Polling-unit code must use the format 00/00/00/000.")
    normalized = {}
    for party, votes in payload.party_results.items():
        acronym = str(party).strip().upper()
        if acronym not in {name for name, _ in REGISTERED_POLITICAL_PARTIES}:
            raise HTTPException(400, f"Unrecognised political party: {acronym}.")
        if isinstance(votes, bool) or not isinstance(votes, int) or votes < 0:
            raise HTTPException(400, f"Vote count for {acronym} must be a nonnegative integer.")
        normalized[acronym] = votes
    if not normalized:
        raise HTTPException(400, "Enter at least one party vote figure.")
    before = dict(item.extraction_data or {})
    old_status = item.extraction_status
    old_code = item.polling_unit_code
    reviewed = {
        "polling_unit_code": code,
        "party_results": normalized,
        "accredited_voters": payload.accredited_voters,
        "valid_votes": payload.valid_votes,
        "rejected_votes": payload.rejected_votes,
        "notes": payload.notes.strip() if payload.notes and payload.notes.strip() else None,
        "reviewed_by": admin.id,
        "reviewed_by_name": admin.full_name,
        "reviewed_at": datetime.now(timezone.utc).isoformat(),
        "needs_human_review": False,
        "official": False,
    }
    item.extraction_data = {**before, "reviewed_data": reviewed, "needs_human_review": False}
    item.polling_unit_code = code
    item.extraction_status = "reviewed"
    db.add(AuditLog(
        user_id=admin.id, action="review_irev_publication",
        table_name="irev_portal_publications", record_id=item.id,
        old_data={"extraction_status": old_status, "polling_unit_code": old_code, "extraction_data": before},
        new_data={"polling_unit_code": code, "party_results": normalized,
                  "accredited_voters": payload.accredited_voters,
                  "valid_votes": payload.valid_votes, "rejected_votes": payload.rejected_votes},
    ))
    db.commit()
    return {"publication": _publication_json(db, item)}


def _download_and_extract(item: IrevPortalPublication) -> None:
    url = _safe_url(item.document_url, allow_document_storage=True)
    if not url:
        raise ValueError("Document URL is outside approved INEC IReV domains.")
    headers = {"User-Agent": "PollEye-IReV-Monitor/1.0 (public result document reader)"}
    with httpx.Client(timeout=httpx.Timeout(30, connect=8), follow_redirects=False, headers=headers) as client:
        response = client.get(url)
        if response.status_code in {301, 302, 303, 307, 308}:
            target = _safe_url(response.headers.get("location", ""), url, allow_document_storage=True)
            if not target:
                raise ValueError("Document redirected outside approved IReV domains.")
            response = client.get(target)
        response.raise_for_status()
        content = response.content
    if len(content) > MAX_PDF_BYTES:
        raise ValueError("The PDF exceeds the 20 MB safety limit.")
    digest = hashlib.sha256(content).hexdigest()
    if item.document_sha256 == digest and item.extraction_data:
        item.extraction_status = "unchanged"
        return
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    path = UPLOAD_DIR / (digest + ".pdf")
    path.write_bytes(content)
    item.source_file_path = str(path)
    item.document_sha256 = digest
    extracted = _extract_pdf(content)
    codes = extracted.get("polling_unit_codes") or []
    if not item.polling_unit_code and len(codes) == 1:
        item.polling_unit_code = codes[0]
    item.extraction_data = extracted
    item.extraction_status = "needs_human_review"


def _source_json(s):
    return {"id": s.id, "label": s.label, "source_url": s.source_url, "state": s.state,
            "external_election_id": s.external_election_id, "election_type": s.election_type,
            "enabled": s.enabled, "access_confirmed": s.access_confirmed,
            "check_interval_seconds": s.check_interval_seconds,
            "last_checked_at": s.last_checked_at.isoformat() if s.last_checked_at else None,
            "last_status": s.last_status, "last_error": s.last_error}


def _publication_json(db, item):
    extracted_codes = (item.extraction_data or {}).get("polling_unit_codes") or []
    code = item.polling_unit_code or (extracted_codes[0] if len(extracted_codes) == 1 else None)
    matches = db.scalars(select(PollingUnit).where(PollingUnit.code == code)).all() if code else []
    return {"id": item.id, "document_url": item.document_url, "link_label": item.link_label,
            "polling_unit_code": code, "polling_unit_name": item.polling_unit_name,
            "first_seen_at": item.first_seen_at.isoformat(), "last_seen_at": item.last_seen_at.isoformat(),
            "document_sha256": item.document_sha256, "extraction_status": item.extraction_status,
            "extraction_data": item.extraction_data,
            "mapping_status": "exact_code_match" if len(matches) == 1 else "ambiguous_code" if matches else "unmatched",
            "votewatch_polling_unit_id": matches[0].id if len(matches) == 1 else None}


def _check(db, source):
    now = datetime.now(timezone.utc)
    html, final_url = _fetch_page(source.source_url)
    parser = LinkParser()
    parser.feed(html)
    # IReV is a JavaScript-rendered application on some elections. In addition
    # to ordinary anchors, inspect URL strings embedded in its public HTML/JSON
    # bootstrap payload. This does not call private APIs or bypass access controls.
    discovered = list(parser.links)
    decoded_html = unescape(html)
    embedded = re.findall(
        r"""https?://[^"'<>\\s]+|https?:\/\/[^"'<>\\s]+|\/[^"'<>\\s]+""",
        decoded_html,
        flags=re.I,
    )
    for candidate in embedded:
        candidate = candidate.replace(r"\/", "/").replace(r"\u0026", "&").rstrip("),;]")
        if ".pdf" in candidate.lower() or "pdf" in candidate.lower():
            discovered.append((candidate, "Embedded public-page document reference"))
    new_count = 0
    documents = []
    seen_urls = set()
    for href, label in discovered:
        url = _safe_url(href, final_url, allow_document_storage=True)
        if not url or url in seen_urls:
            continue
        seen_urls.add(url)
        parts = urlsplit(url)
        combined = (parts.path + "?" + parts.query).lower()
        if ".pdf" not in combined and not ("pdf" in combined and re.search(r"result|ec8", label, re.I)):
            continue
        key = hashlib.sha256(url.encode()).hexdigest()
        item = db.scalar(select(IrevPortalPublication).where(
            IrevPortalPublication.source_id == source.id,
            IrevPortalPublication.external_key == key))
        match = PU_CODE.search(label + " " + url)
        if item is None:
            item = IrevPortalPublication(
                source_id=source.id, external_key=key, document_url=url, link_label=label[:500] or None,
                polling_unit_code=match.group(1) if match else None,
                polling_unit_name=(label[:200] or None), first_seen_at=now, last_seen_at=now)
            db.add(item)
            db.flush()
            new_count += 1
            try:
                _download_and_extract(item)
            except Exception as exc:
                item.extraction_status = "download_failed" if isinstance(exc, (httpx.HTTPError, ValueError)) else "extraction_unavailable"
                logger.info("IReV publication %s queued for review: %s", item.id, exc)
        else:
            item.last_seen_at = now
        documents.append({"url": url, "label": label, "publication_id": item.id})
    source.last_checked_at = now
    source.last_status = "checked"
    source.last_error = None
    db.commit()
    title = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    return {"source": _source_json(source), "page_url": final_url,
            "page_title": re.sub(r"\s+", " ", title.group(1)).strip()[:200] if title else None,
            "links_seen": len(parser.links), "pdf_links": len(documents),
            "new_publications": new_count, "publications": documents,
            "note": "Discovered PDF references exposed in public HTML anchors and embedded page data. Results loaded only after browser execution may still require an authorised browser adapter."}


@router.post("/test-2023")
def test_2023_connection(ward_id: str = SAMPLE_WARD, _: User = Depends(require_admin)):
    try:
        return run_test(ward_id.strip())
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.get("/sources")
def list_sources(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = db.scalars(select(IrevPortalSource).order_by(IrevPortalSource.created_at.desc())).all()
    return {"sources": [_source_json(row) for row in rows]}


@router.post("/sources", status_code=201)
def create_source(payload: SourceCreate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    if payload.state.strip().casefold() != "rivers":
        raise HTTPException(400, "PollEye IReV monitoring is restricted to Rivers State.")
    try:
        parsed = resolve_irev_link(payload.source_url)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    url = parsed["url"]
    existing = db.scalar(select(IrevPortalSource).where(IrevPortalSource.source_url == url))
    if existing:
        return {"source": _source_json(existing), "created": False}
    source = IrevPortalSource(created_by=admin.id, label=payload.label.strip(), source_url=url,
        election_type=parsed.get("election_type"), external_election_id=parsed.get("election_id"), state="Rivers")
    db.add(source)
    db.commit()
    db.refresh(source)
    return {"source": _source_json(source), "created": True, "parsed_link": parsed}


@router.post("/sources/{source_id}/check")
def check_source(source_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    source = db.get(IrevPortalSource, source_id)
    if source is None:
        raise HTTPException(404, "IReV source not found.")
    try:
        return _check(db, source)
    except Exception as exc:
        db.rollback()
        source.last_checked_at = datetime.now(timezone.utc)
        source.last_status = "error"
        source.last_error = str(exc)[:1000]
        db.commit()
        raise HTTPException(502, "IReV page check failed: " + str(exc)[:250])


@router.post("/sources/{source_id}/settings")
def update_settings(source_id: int, payload: EnableSource, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    source = db.get(IrevPortalSource, source_id)
    if source is None:
        raise HTTPException(404, "IReV source not found.")
    if payload.enabled and not payload.access_confirmed:
        raise HTTPException(400, "Confirm automated access is permitted by INEC's terms or written authorisation.")
    source.enabled = payload.enabled
    source.access_confirmed = payload.access_confirmed if payload.enabled else False
    source.check_interval_seconds = payload.check_interval_seconds
    db.commit()
    return {"source": _source_json(source), "scheduler_enabled": os.getenv("IREV_MONITOR_ENABLED", "false").lower() == "true"}


@router.get("/publications")
def list_publications(source_id: int | None = None, limit: int = 100, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    query = select(IrevPortalPublication).order_by(IrevPortalPublication.first_seen_at.desc()).limit(max(1, min(limit, 200)))
    if source_id is not None:
        query = query.where(IrevPortalPublication.source_id == source_id)
    rows = db.scalars(query).all()
    return {"publications": [_publication_json(db, item) for item in rows]}


@router.post("/publications/{publication_id}/extract")
def extract_publication(publication_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    item = db.get(IrevPortalPublication, publication_id)
    if item is None:
        raise HTTPException(404, "IReV publication not found.")
    try:
        _download_and_extract(item)
        db.commit()
        return {"publication": _publication_json(db, item)}
    except Exception as exc:
        db.rollback()
        raise HTTPException(422, "Could not extract IReV PDF: " + str(exc)[:250])


def check_due_sources() -> None:
    if os.getenv("IREV_MONITOR_ENABLED", "false").strip().lower() != "true":
        return
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        sources = db.scalars(select(IrevPortalSource).where(
            IrevPortalSource.enabled.is_(True), IrevPortalSource.access_confirmed.is_(True))).all()
        for source in sources:
            if source.last_checked_at and now - source.last_checked_at < timedelta(seconds=source.check_interval_seconds):
                continue
            try:
                _check(db, source)
            except Exception as exc:
                db.rollback()
                source.last_checked_at = datetime.now(timezone.utc)
                source.last_status = "error"
                source.last_error = str(exc)[:1000]
                db.commit()
                logger.warning("Scheduled IReV check failed for source %s", source.id, exc_info=True)
