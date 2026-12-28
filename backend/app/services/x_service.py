"""Read-only X election feed with success-only caching and safe diagnostics."""
import asyncio
import logging
import os
import re
import time
from collections import Counter
from datetime import datetime, timezone

import httpx

log = logging.getLogger(__name__)
QUERY = '("Rivers State" OR #RiversDecides OR "Port Harcourt" OR INEC OR #NigeriaDecides) (election OR vote OR voting OR results OR polling OR INEC) -is:retweet'
CATEGORIES = {
    "election": ("election", "vote", "voting", "polling"),
    "results": ("result", "collation", "declared"),
    "inec": ("inec",),
    "incidents": ("delay", "violence", "disruption", "incident", "security"),
}
_cache = None
_last_success = 0.0
_last_attempt = 0.0
_last_error = None
_last_http_status = None
_lock = asyncio.Lock()


def interval():
    try:
        return max(300, int(os.getenv("X_CACHE_SECONDS", "900")))
    except ValueError:
        return 900


def classify(text):
    words = text.casefold()
    return [name for name, terms in CATEGORIES.items()
            if any(re.search(r"(?<!\w)" + re.escape(term), words) for term in terms)]


def status():
    return {
        "token_configured": bool(os.getenv("X_BEARER_TOKEN", "").strip()),
        "last_success_at": _cache.get("updated_at") if _cache else None,
        "last_error": _last_error,
        "last_http_status": _last_http_status,
    }


async def feed(force=False):
    global _cache, _last_success, _last_attempt, _last_error, _last_http_status
    token = os.getenv("X_BEARER_TOKEN", "").strip()
    if not token:
        _last_error = "X_BEARER_TOKEN is not set on the backend service."
        _last_http_status = None
        return {"available": False, "message": _last_error, "posts": [], "topics": []}

    async with _lock:
        now = time.monotonic()
        if not force and _cache and now - _last_success < interval():
            return _cache
        # Briefly throttle failed requests; successful responses use the full cache interval.
        if not force and not _cache and now - _last_attempt < 60:
            return {"available": False, "message": _last_error or "X retry cooldown; try again shortly.", "posts": [], "topics": []}
        _last_attempt = now
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                response = await client.get(
                    "https://api.x.com/2/tweets/search/recent",
                    headers={"Authorization": "Bearer " + token},
                    params={
                        "query": QUERY,
                        "max_results": 30,
                        "tweet.fields": "created_at,public_metrics,entities,attachments",
                        "expansions": "author_id,attachments.media_keys",
                        "user.fields": "name,username,profile_image_url",
                        "media.fields": "type,url,preview_image_url",
                    },
                )
                _last_http_status = response.status_code
                response.raise_for_status()
                payload = response.json()

            includes = payload.get("includes", {})
            users = {u["id"]: u for u in includes.get("users", [])}
            media = {m["media_key"]: m for m in includes.get("media", [])}
            posts = []
            for item in payload.get("data", []):
                author = users.get(item.get("author_id"), {})
                metrics = item.get("public_metrics", {})
                post_text = item.get("text", "")
                posts.append({
                    "id": item["id"],
                    "text": post_text,
                    "created_at": item.get("created_at"),
                    "likes": metrics.get("like_count", 0),
                    "reposts": metrics.get("retweet_count", 0),
                    "replies": metrics.get("reply_count", 0),
                    "url": "https://x.com/i/web/status/" + item["id"],
                    "author": author.get("name", ""),
                    "username": author.get("username", ""),
                    "avatar": author.get("profile_image_url", ""),
                    "media": [
                        {"type": m.get("type"), "url": m.get("url") or m.get("preview_image_url")}
                        for key in item.get("attachments", {}).get("media_keys", [])
                        if (m := media.get(key)) and (m.get("url") or m.get("preview_image_url"))
                    ],
                    "categories": classify(post_text),
                })
            counts = Counter(tag.casefold() for post in posts for tag in re.findall(r"#[\w]+", post["text"]))
            _cache = {
                "available": True,
                "posts": posts,
                "topics": [{"name": tag, "mentions": count} for tag, count in counts.most_common(10)],
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            _last_success = time.monotonic()
            _last_error = None
            _last_http_status = response.status_code
            return _cache
        except httpx.HTTPStatusError as exc:
            _last_http_status = exc.response.status_code
            _last_error = f"X API returned HTTP {exc.response.status_code}."
            log.warning("X API request failed with HTTP %s", exc.response.status_code)
        except httpx.RequestError as exc:
            _last_http_status = None
            _last_error = "Could not reach the X API. Check backend network access."
            log.warning("X API network request failed: %s", type(exc).__name__)
        except (ValueError, KeyError, TypeError):
            _last_error = "X API returned an unexpected response format."
            log.exception("Could not parse X API response")

        if _cache:
            return {**_cache, "message": _last_error + " Showing the last successful update."}
        return {"available": False, "message": _last_error or "X conversations are temporarily unavailable.", "posts": [], "topics": []}
