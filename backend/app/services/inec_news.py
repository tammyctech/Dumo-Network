"""Alert phones when a new press release appears on INEC's website."""
import logging
import re
from html.parser import HTMLParser
from urllib.parse import urljoin

import httpx
from sqlalchemy import select, text

from ..database import SessionLocal
from ..models import NotificationEvent
from ..routes.notifications import create_notification_event

HOME = "https://www.inecnigeria.org/"
PRESS = re.compile(r"https://(www\.)?inecnigeria\.org/press/[a-z0-9-]+/?")
MAX_ALERTS = 2
IMAGE = re.compile(r"https://([a-z0-9-]+\.)?inecnigeria\.org/\S+$")
logger = logging.getLogger(__name__)


class _Links(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.found: dict[str, str] = {}
        self._url: str | None = None
        self._text: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            url = urljoin(HOME, dict(attrs).get("href") or "")
            self._url, self._text = (url if PRESS.fullmatch(url) else None), []

    def handle_data(self, data):
        if self._url:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self._url:
            text = " ".join("".join(self._text).split())
            # Image and "Read more" links carry no headline.
            if len(text) > len(self.found.get(self._url, "")):
                self.found[self._url] = text
            self._url = None


def headlines(html: str) -> list[tuple[str, str]]:
    parser = _Links()
    parser.feed(html)
    return [
        (url, text if len(text) > 15 else url.rstrip("/").rsplit("/", 1)[1].replace("-", " ").capitalize())
        for url, text in parser.found.items()
    ]


def _get(url: str) -> str:
    response = httpx.get(url, timeout=20, follow_redirects=True, headers={"User-Agent": "PollEye/1.0"})
    response.raise_for_status()
    return response.text


def fetch() -> list[tuple[str, str]]:
    return headlines(_get(HOME))


class _Article(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.meta: dict[str, str] = {}
        self.images: list[str] = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "meta" and values.get("content"):
            self.meta.setdefault(values.get("property") or values.get("name") or "", values["content"])
        elif tag == "img" and values.get("src"):
            self.images.append(values["src"])


def details(html: str, url: str) -> tuple[str, str]:
    """The release's picture and opening words, where the page gives them."""
    parser = _Article()
    parser.feed(html)
    uploaded = [src for src in parser.images if "/uploads/" in src and "logo" not in src.lower()]
    for candidate in [parser.meta.get("og:image", ""), *uploaded]:
        image = urljoin(url, candidate) if candidate else ""
        # Only INEC's own pictures are shown as INEC's.
        if IMAGE.match(image) and "logo" not in image.lower() and len(image) <= 500:
            break
    else:
        image = ""
    summary = parser.meta.get("og:description") or parser.meta.get("description") or ""
    return image, " ".join(summary.split())[:600]


def article(url: str) -> tuple[str, str]:
    try:
        return details(_get(url), url)
    except Exception:
        logger.warning("Could not read INEC release %s", url)
        return "", ""


class NewsWatcher:
    """What has been seen is kept in the database, so a restart misses nothing."""

    def check(self, session_factory=SessionLocal) -> None:
        items = fetch()
        if not items:
            return
        with session_factory() as db:
            db.execute(text("CREATE TABLE IF NOT EXISTS inec_seen (url VARCHAR(500) PRIMARY KEY)"))
            seen = set(db.execute(text("SELECT url FROM inec_seen")).scalars())
            # The very first look only notes what is there, so no old news goes out.
            # Later, anything over the limit stays unseen and goes out on the next check.
            fresh = [item for item in items if item[0] not in seen][:MAX_ALERTS] if seen else []
            for url, title in fresh:
                if db.scalar(select(NotificationEvent.id).where(NotificationEvent.url == url).limit(1)) is None:
                    image, summary = article(url)
                    create_notification_event(
                        db, title=title, kind="inec_news", url=url, image_url=image,
                        body=summary or "New on INEC's website. Tap to read it.",
                    )
            for url, _ in (fresh if seen else items):
                db.execute(text("INSERT INTO inec_seen (url) VALUES (:url)"), {"url": url})
            db.commit()


watcher = NewsWatcher()
