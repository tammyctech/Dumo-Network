"""The mobile app's colours, font and voter guide videos, edited by the administrator."""
import json
import re
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..database import get_db
from ..security import require_admin

router = APIRouter(prefix="/api/app-config", tags=["App Config"])

YOUTUBE = re.compile(r"^https://(www\.|m\.)?(youtube\.com/(watch\?v=|shorts/)|youtu\.be/)[\w-]{11}([?&][\w=&.%-]*)?$")


def _luminance(colour: str) -> float:
    def channel(value: int) -> float:
        part = value / 255
        return part / 12.92 if part <= 0.03928 else ((part + 0.055) / 1.055) ** 2.4

    red, green, blue = (channel(int(colour[i:i + 2], 16)) for i in (1, 3, 5))
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


class Theme(BaseModel):
    primary: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    header: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    background: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    font: Literal["roboto", "system", "serif", "condensed"] = "roboto"
    textScale: float = Field(default=1, ge=0.9, le=1.15)

    # A bad colour choice must not make the app unreadable for everyone.
    @field_validator("primary", "header")
    @classmethod
    def dark_enough(cls, value: str) -> str:
        if 1.05 / (_luminance(value) + 0.05) < 3:
            raise ValueError("is too light: white text would not be readable on it")
        return value.upper()

    @field_validator("background")
    @classmethod
    def light_enough(cls, value: str) -> str:
        if _luminance(value) < 0.75:
            raise ValueError("is too dark: choose a light background")
        return value.upper()


class Video(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    url: str = Field(max_length=300)

    @field_validator("url")
    @classmethod
    def youtube_only(cls, value: str) -> str:
        if not YOUTUBE.match(value.strip()):
            raise ValueError("must be a YouTube video link")
        return value.strip()


class ConfigUpdate(BaseModel):
    theme: Theme | None = None
    videos: list[Video] | None = Field(default=None, max_length=30)


def _read(db: Session) -> dict:
    rows = dict(db.execute(text("SELECT key, value FROM app_config")).all())
    return {"theme": json.loads(rows.get("theme", "null")), "videos": json.loads(rows.get("videos", "[]"))}


@router.get("")
def read_config(db: Session = Depends(get_db)):
    return _read(db)


@router.put("")
def save_config(payload: ConfigUpdate, db: Session = Depends(get_db), _=Depends(require_admin)):
    # Only what was sent is changed; an explicit "theme": null restores the original look.
    for key in payload.model_fields_set:
        value = getattr(payload, key)
        db.execute(text("DELETE FROM app_config WHERE key = :key"), {"key": key})
        if value is not None:
            data = value.model_dump() if key == "theme" else [video.model_dump() for video in value]
            db.execute(text("INSERT INTO app_config (key, value) VALUES (:key, :value)"),
                       {"key": key, "value": json.dumps(data)})
    db.commit()
    return _read(db)
