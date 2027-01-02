"""Preview a pasted news or social link, then push it to users."""
import ipaddress
import socket
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import NotificationImage, User
from ..security import require_admin
from .notifications import MAX_IMAGE_BYTES, _image_type, create_notification_event

router = APIRouter(prefix="/api/admin/link-push", tags=["Push a link"])


def _public(url: str) -> None:
    """Refuse anything but ordinary public https addresses."""
    parts = urlsplit(url)
    try:
        if parts.scheme != "https" or not parts.hostname or parts.port not in (None, 443):
            raise ValueError
        found = socket.getaddrinfo(parts.hostname, 443)
        if not all(ipaddress.ip_address(item[4][0]).is_global for item in found):
            raise ValueError
    except (ValueError, OSError):
        raise HTTPException(400, "Paste a public https link.")


def _download(url: str, limit: int) -> tuple[bytes, str, str]:
    with httpx.Client(timeout=15, headers={"User-Agent": "PollEye/1.0 (link preview)"}) as client:
        for _ in range(5):
            _public(url)  # checked again after every redirect
            with client.stream("GET", url) as response:
                if response.is_redirect:
                    url = urljoin(url, response.headers.get("location", ""))
                    continue
                response.raise_for_status()
                data = b""
                for chunk in response.iter_bytes():
                    data += chunk
                    if len(data) > limit:
                        break
                return data, response.encoding or "utf-8", url
    raise httpx.HTTPError("Too many redirects")


class _Meta(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.meta: dict[str, str] = {}
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "meta" and values.get("content"):
            self.meta.setdefault(values.get("property") or values.get("name") or "", values["content"])
        self._in_title = tag == "title"

    def handle_endtag(self, tag):
        self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data


class Link(BaseModel):
    url: str = Field(min_length=10, max_length=500)


@router.post("/preview")
def preview(payload: Link, admin: User = Depends(require_admin)):
    try:
        data, encoding, final = _download(payload.url.strip(), 2_000_000)
        page = _Meta()
        page.feed(data.decode(encoding, errors="replace"))
    except (httpx.HTTPError, LookupError) as error:
        raise HTTPException(502, "That site did not let PollEye read the link. Type the title and text yourself.") from error
    meta = page.meta
    image = meta.get("og:image") or meta.get("twitter:image") or ""
    return {
        "title": " ".join((meta.get("og:title") or page.title).split())[:120],
        "body": " ".join((meta.get("og:description") or meta.get("description") or "").split())[:600],
        "image_url": urljoin(final, image) if image else "",
    }


class LinkPush(Link):
    title: str = Field(min_length=2, max_length=120)
    body: str = Field(min_length=2, max_length=2000)
    image_url: str = Field(default="", max_length=2000)


def _keep_image(db: Session, url: str) -> str:
    """Store our own copy, because social media picture links expire."""
    try:
        data, _, _ = _download(url, MAX_IMAGE_BYTES)
    except (httpx.HTTPError, HTTPException):
        return ""
    kind = _image_type(data)
    if not kind or len(data) > MAX_IMAGE_BYTES:
        return ""
    image = NotificationImage(id=uuid4().hex, content_type=kind, data=data,
                              created_at=datetime.now(timezone.utc))
    db.add(image)
    db.flush()
    return f"/api/notifications/media/{image.id}"


@router.post("", status_code=201)
def push_link(payload: LinkPush, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    url = payload.url.strip()
    _public(url)
    image = _keep_image(db, payload.image_url) if payload.image_url else ""
    create_notification_event(
        db, title=payload.title, body=payload.body, kind="announcement",
        url=url, image_url=image, created_by=admin.id,
    )
    db.commit()
    missed = bool(payload.image_url) and not image
    return {"message": "Sent without the picture, which could not be copied." if missed else "Link sent."}
