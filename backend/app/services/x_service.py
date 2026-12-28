"""Read-only X election feed; cache is shared within each API process."""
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
_last_attempt = 0.0
_lock = asyncio.Lock()


def interval():
    try:
        return max(300, int(os.getenv("X_CACHE_SECONDS", "900")))
    except ValueError:
        return 900


def classify(text):
    words = text.casefold()
    return [name for name, terms in CATEGORIES.items() if any(re.search(r"(?<!\\w)" + re.escape(term), words) for term in terms)]


async def feed():
    global _cache, _last_attempt
    token = os.getenv("X_BEARER_TOKEN", "").strip()
    if not token:
        return {"available": False, "message": "X API access is not configured yet.", "posts": [], "topics": []}
    async with _lock:
        now = time.monotonic()
        if now - _last_attempt < interval():
            return _cache or {"available": False, "message": "Waiting before retrying X.", "posts": [], "topics": []}
        _last_attempt = now
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.get("https://api.x.com/2/tweets/search/recent", headers={"Authorization": "Bearer " + token}, params={"query": QUERY, "max_results": 30, "tweet.fields": "created_at,public_metrics,entities,attachments", "expansions": "author_id,attachments.media_keys", "user.fields": "name,username,profile_image_url", "media.fields": "type,url,preview_image_url"})
                response.raise_for_status()
            payload = response.json()
            includes = payload.get("includes", {})
            users = {u["id"]: u for u in includes.get("users", [])}
            media = {m["media_key"]: m for m in includes.get("media", [])}
            posts = []
            for item in payload.get("data", []):
                author = users.get(item.get("author_id"), {})
                metrics = item.get("public_metrics", {})
                text = item.get("text", "")
                posts.append({"id": item["id"], "text": text, "created_at": item.get("created_at"), "likes": metrics.get("like_count", 0), "reposts": metrics.get("retweet_count", 0), "replies": metrics.get("reply_count", 0), "url": "https://x.com/i/web/status/" + item["id"], "author": author.get("name", ""), "username": author.get("username", ""), "avatar": author.get("profile_image_url", ""), "media": [{"type": m.get("type"), "url": m.get("url") or m.get("preview_image_url")} for key in item.get("attachments", {}).get("media_keys", []) if (m := media.get(key)) and (m.get("url") or m.get("preview_image_url"))], "categories": classify(text)})
            counts = Counter(tag.casefold() for post in posts for tag in re.findall(r"#[\\w]+", post["text"]))
            _cache = {"available": True, "posts": posts, "topics": [{"name": tag, "mentions": count} for tag, count in counts.most_common(10)], "updated_at": datetime.now(timezone.utc).isoformat()}
        except (httpx.HTTPError, ValueError, KeyError):
            log.exception("X feed retrieval failed")
            if _cache:
                return {**_cache, "message": "Showing last successful update; X is temporarily unavailable."}
            return {"available": False, "message": "X conversations are temporarily unavailable.", "posts": [], "topics": []}
        return _cache
