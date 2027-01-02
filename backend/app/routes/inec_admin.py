"""Let an administrator browse INEC releases and choose which to push."""
import logging
import re
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import NotificationEvent, User
from ..security import require_admin
from ..services import inec_news
from .notifications import create_notification_event

router = APIRouter(prefix="/api/admin/inec-news", tags=["INEC news"])
ARCHIVE = "https://wp1.inecnigeria.org/chairman-news-and-events/"
# INEC's current news portal, as linked from its homepage.
FEED = "https://inecnews.com/feed/"
HOSTS = {"inecnews.com", "www.inecnews.com", "inecnigeria.org", "www.inecnigeria.org", "wp1.inecnigeria.org"}


def _allowed(url: str) -> bool:
    parts = urlsplit(url)
    return parts.scheme == "https" and parts.netloc in HOSTS


class _Headings(HTMLParser):
    """Collect the links that are headlines on an archive page."""

    def __init__(self) -> None:
        super().__init__()
        self.found: dict[str, str] = {}
        self._depth = 0
        self._url = ""
        self._text: list[str] = []

    def handle_starttag(self, tag, attrs):
        if re.fullmatch(r"h[1-6]", tag):
            self._depth += 1
        elif tag == "a" and self._depth:
            url = urljoin(ARCHIVE, dict(attrs).get("href") or "")
            # Old links point at the main site, which has since been rebuilt.
            url = re.sub(r"^https?://(www\.)?inecnigeria\.org/", "https://wp1.inecnigeria.org/", url)
            self._url, self._text = (url if _allowed(url) else ""), []

    def handle_data(self, data):
        if self._url:
            self._text.append(data)

    def handle_endtag(self, tag):
        if re.fullmatch(r"h[1-6]", tag):
            self._depth = max(0, self._depth - 1)
        elif tag == "a" and self._url:
            title = " ".join("".join(self._text).split())
            if len(title) > 15:
                self.found[self._url] = title
            self._url = ""


def archive_headlines(html: str) -> list[tuple[str, str]]:
    parser = _Headings()
    parser.feed(html)
    return list(parser.found.items())


@router.get("")
def list_inec_news(
    source: str = Query("latest", pattern="^(latest|archive)$"),
    page: int = Query(1, ge=1, le=500),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        if source == "latest":
            found = inec_news.fetch()
        else:
            feed = ElementTree.fromstring(inec_news._get(f"{FEED}?paged={page}").strip())
            found = [(item.findtext("link", "").strip(), " ".join(item.findtext("title", "").split()))
                     for item in feed.iter("item")]
            found = [(url, title) for url, title in found if title and _allowed(url)]
    except Exception as error:
        logging.getLogger(__name__).warning("INEC %s page %s failed: %r", source, page, error)
        raise HTTPException(502, "Could not read INEC's website. Please try again.") from error
    if not found:
        raise HTTPException(502, "No headlines found on this INEC page.")
    sent = set(db.scalars(select(NotificationEvent.url).where(
        NotificationEvent.url.in_([url for url, _ in found]))))
    return {"items": [{"url": url, "title": title, "sent": url in sent} for url, title in found]}


class PushRelease(BaseModel):
    url: str = Field(max_length=500)
    title: str = Field(min_length=2, max_length=300)


@router.post("/push", status_code=201)
def push_inec_news(
    payload: PushRelease,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if not _allowed(payload.url):
        raise HTTPException(400, "Only INEC website links can be sent.")
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        # Two taps at once must not send the same release twice.
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:url))"), {"url": payload.url})
    if db.scalar(select(NotificationEvent.id).where(NotificationEvent.url == payload.url).limit(1)):
        raise HTTPException(409, "This release has already been sent.")
    image, summary = inec_news.article(payload.url)
    create_notification_event(
        db, title=payload.title, kind="inec_news", url=payload.url, image_url=image,
        body=summary or "From INEC's website. Tap to read it.", created_by=admin.id,
    )
    db.commit()
    return {"message": "Release sent."}
