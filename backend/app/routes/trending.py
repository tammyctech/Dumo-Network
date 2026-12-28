import os
import logging
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import TrendingVideo
from ..services.x_service import feed, interval

logger = logging.getLogger(__name__)
LGAS = ["Abua/Odual","Ahoada East","Ahoada West","Akuku-Toru","Andoni","Asari-Toru","Bonny","Degema","Eleme","Emohua","Etche","Gokana","Ikwerre","Khana","Obio/Akpor","Ogba/Egbema/Ndoni","Ogu/Bolo","Okrika","Omuma","Opobo/Nkoro","Oyigbo","Port Harcourt","Tai"]

router = APIRouter(prefix="/api/trending", tags=["Trending"])
VIDEO_DIR = Path(os.getenv("VOTEWATCH_VIDEO_DIR", "uploads/trending")).resolve()
MAX_VIDEO_BYTES = 100 * 1024 * 1024
ALLOWED_TYPES = {"video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov"}


def _public_video(row: TrendingVideo) -> dict:
    return {
        "id": row.id,
        "alias": row.author_alias,
        "caption": row.caption,
        "state": row.state,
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
    caption: str = Form("", max_length=500),
    state: str = Form(...),
    lga: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    if state.strip().casefold() not in {"rivers", "rivers state"}:
        raise HTTPException(400, "Choose Rivers State.")
    lga = next((name for name in LGAS if name.casefold() == lga.strip().casefold()), None)
    if not lga:
        raise HTTPException(400, "Choose a valid Rivers State LGA.")
    extension = ALLOWED_TYPES.get((file.content_type or "").lower())
    if not extension:
        raise HTTPException(415, "Upload an MP4, WebM or MOV video.")
    content = await file.read(MAX_VIDEO_BYTES + 1)
    await file.close()
    if not content or len(content) > MAX_VIDEO_BYTES:
        raise HTTPException(413, "Video must be between 1 byte and 100 MB.")
    if not (content.startswith(b"\x00\x00\x00") or content.startswith(b"\x1aE\xdf\xa3") or content[4:8] == b"ftyp"):
        raise HTTPException(400, "The uploaded file does not appear to be a supported video.")
    alias_suffix = uuid4().hex[:8].upper()
    alias = f"Observer_{alias_suffix}"
    filename = f"{uuid4().hex}{extension}"
    path = VIDEO_DIR / filename
    try:
        VIDEO_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
        with path.open("xb") as output:
            output.write(content)
        path.chmod(0o600)
        row = TrendingVideo(
            uploader_id=None,
            author_alias=alias,
            caption=caption.strip(),
            state="Rivers",
            lga=lga,
            ward="",
            polling_unit_name="",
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
        logger.exception("Reel save failed")
        try:
            path.unlink(missing_ok=True)
        except OSError:
            logger.exception("Could not clean failed reel")
        raise HTTPException(500, "The video could not be saved. The server storage or database is unavailable; please try again later.")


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
async def x_conversations(lga: str = "", category: str = "all", refresh: bool = False):
    if lga and lga not in LGAS:
        raise HTTPException(400, "Invalid LGA")
    if category not in {"all", "election", "results", "inec", "incidents", "media", "trending"}:
        raise HTTPException(400, "Invalid category")
    result = await feed(force=refresh)
    posts = result.get("posts", [])
    if lga:
        posts = [p for p in posts if lga.casefold() in p["text"].casefold()]
    if category in {"election", "results", "inec", "incidents"}:
        posts = [p for p in posts if category in p["categories"]]
    elif category == "media":
        posts = [p for p in posts if p["media"]]
    elif category == "trending":
        posts = sorted(posts, key=lambda p: p["likes"] + p["reposts"], reverse=True)
    return {**result, "posts": posts}


@router.get("/x/status")
async def x_status(refresh: bool = False):
    result = await feed(force=refresh)
    from ..services.x_service import status as x_service_status
    return {
        "available": result["available"],
        "updated_at": result.get("updated_at"),
        "message": result.get("message"),
        "refresh_seconds": interval(),
        **x_service_status(),
    }
