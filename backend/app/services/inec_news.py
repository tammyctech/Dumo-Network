"""Alert phones when a new press release appears on INEC's website."""
import re
from html.parser import HTMLParser
from urllib.parse import urljoin

import httpx
from sqlalchemy import select

from ..database import SessionLocal
from ..models import NotificationEvent
from ..routes.notifications import create_notification_event

HOME = "https://www.inecnigeria.org/"
PRESS = re.compile(r"https://(www\.)?inecnigeria\.org/press/[a-z0-9-]+/?")
MAX_ALERTS = 2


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


def fetch() -> list[tuple[str, str]]:
    response = httpx.get(HOME, timeout=20, follow_redirects=True, headers={"User-Agent": "PollEye/1.0"})
    response.raise_for_status()
    return headlines(response.text)


class NewsWatcher:
    def __init__(self) -> None:
        self.seen: set[str] | None = None

    def check(self, session_factory=SessionLocal) -> None:
        items = fetch()
        if not items:
            return
        # The first look only notes what is already there, so a restart sends no old news.
        if self.seen is None:
            self.seen = {url for url, _ in items}
            return
        fresh = [item for item in items if item[0] not in self.seen][:MAX_ALERTS]
        if not fresh:
            return
        with session_factory() as db:
            for url, title in fresh:
                if db.scalar(select(NotificationEvent.id).where(NotificationEvent.url == url).limit(1)) is None:
                    create_notification_event(
                        db, title=title, kind="inec_news", url=url,
                        body="New on INEC's website. Tap to read it.",
                    )
            db.commit()
        self.seen.update(url for url, _ in items)


watcher = NewsWatcher()
