import hashlib
import hmac
import os
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import PollingUnit, TrendingVideo
from ..security import get_current_user
from ..models import User

router = APIRouter(prefix="/api/trending", tags=["Trending"])
VIDEO_DIR = Path(os.getenv("VOTEWATCH_VIDEO_DIR", "uploads/trending")).resolve()
MAX_VIDEO_BYTES = 100 * 1024 * 1024
ALLOWED_TYPES = {"video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov"}


def _public_video(row: TrendingVideo) -> dict:
    return {
        "id": row.id,
        "alias": row.author_alias,
        "caption": row.caption,
        "lga": row.lga,
        "ward": row.ward,
        "polling_unit": row.polling_unit_name,
        "created_at": row.created_at.isoformat(),
        "video_url": f"/api/trending/videos/{row.id}/file",
        "source_label": "Community upload",
        "likes": 0,
    }


@router.get("/videos")
def list_videos(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(TrendingVideo)
        .where(TrendingVideo.status == "published")
        .order_by(TrendingVideo.created_at.desc(), TrendingVideo.id.desc())
        .limit(60)
    ).all()
    return {"videos": [_public_video(row) for row in rows]}


@router.post("/videos", status_code=201)
async def upload_video(
    caption: str = Form(..., min_length=3, max_length=500),
    polling_unit_id: int = Form(..., gt=0),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    unit = db.get(PollingUnit, polling_unit_id)
    if not unit or (unit.state or "").strip().lower() != "rivers":
        raise HTTPException(400, "Choose a valid Rivers State polling unit.")
    extension = ALLOWED_TYPES.get((file.content_type or "").lower())
    if not extension:
        raise HTTPException(415, "Upload an MP4, WebM or MOV video.")
    content = await file.read(MAX_VIDEO_BYTES + 1)
    await file.close()
    if not content or len(content) > MAX_VIDEO_BYTES:
        raise HTTPException(413, "Video must be between 1 byte and 100 MB.")
    if not (content.startswith(b"\x00\x00\x00") or content.startswith(b"\x1aE\xdf\xa3") or content[4:8] == b"ftyp"):
        raise HTTPException(400, "The uploaded file does not appear to be a supported video.")
    alias_suffix = hmac.new(os.getenv("JWT_SECRET_KEY", "").encode(), str(user.id).encode(), hashlib.sha256).hexdigest()[:8].upper()
    alias = f"Observer_{alias_suffix}"
    VIDEO_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
    filename = f"{uuid4().hex}{extension}"
    path = VIDEO_DIR / filename
    try:
        with path.open("xb") as output:
            output.write(content)
        path.chmod(0o600)
        row = TrendingVideo(
            uploader_id=user.id,
            author_alias=alias,
            caption=caption.strip(),
            lga=unit.lga,
            ward=unit.ward,
            polling_unit_name=f"{unit.name} ({unit.code})",
            file_path=str(path),
            content_type=file.content_type or "video/mp4",
            file_size=len(content),
            status="published",
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return _public_video(row)
    except Exception:
        db.rollback()
        path.unlink(missing_ok=True)
        raise HTTPException(500, "The video could not be saved. Please try again.")


@router.get("/videos/{video_id}/file")
def get_video_file(video_id: int, db: Session = Depends(get_db)):
    row = db.get(TrendingVideo, video_id)
    if not row or row.status != "published":
        raise HTTPException(404, "Video not found.")
    path = Path(row.file_path).resolve()
    if not path.is_relative_to(VIDEO_DIR) or not path.is_file():
        raise HTTPException(404, "Video file is unavailable.")
    return FileResponse(path, media_type=row.content_type)


@router.get("/x")
async def x_conversations():
    token = os.getenv("X_BEARER_TOKEN", "").strip()
    if not token:
        return {
            "available": False,
            "message": "X API access is not configured yet.",
            "topics": [],
            "posts": [],
        }
    query = '(Rivers OR "Rivers State" OR INEC OR polling unit OR election) -is:retweet'
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(
                "https://api.x.com/2/tweets/search/recent",
                params={"query": query, "max_results": 50, "tweet.fields": "created_at,public_metrics,lang"},
                headers={"Authorization": f"Bearer {token}"},
            )
        if response.status_code != 200:
            return {"available": False, "message": "X conversations are temporarily unavailable.", "topics": [], "posts": []}
        data = response.json().get("data", [])
        counts = Counter(tag.lower() for post in data for tag in re.findall(r"#[\w]+", post.get("text", "")))
        topics = [{"name": tag, "mentions": count} for tag, count in counts.most_common(10)]
        posts = [{
            "id": post["id"],
            "text": post.get("text", ""),
            "created_at": post.get("created_at"),
            "likes": post.get("public_metrics", {}).get("like_count", 0),
            "reposts": post.get("public_metrics", {}).get("retweet_count", 0),
            "url": f"https://x.com/i/web/status/{post['id']}",
        } for post in data[:20]]
        return {"available": True, "topics": topics, "posts": posts, "updated_at": datetime.now(timezone.utc).isoformat()}
    except Exception:
        return {"available": False, "message": "X conversations are temporarily unavailable.", "topics": [], "posts": []}
