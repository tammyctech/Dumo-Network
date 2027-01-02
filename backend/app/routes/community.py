from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import User
from ..security import get_current_user, require_admin
from .notifications import create_notification_event
from ..services.push_service import push_admins

router=APIRouter(prefix="/api/community",tags=["Community"])
class NewPost(BaseModel):
    scope:str=Field(pattern="^(everyone|lga|ward|unit)$")
    polling_unit_id:int|None=None
    device_id:str=Field(min_length=8,max_length=80)
    display_name:str=Field(default="PollEye Guest",min_length=1,max_length=40)
    body:str=Field(min_length=1,max_length=2000)

def scope_key(db:Session,scope:str,unit_id:int|None):
    if scope=="everyone": return "everyone"
    if not unit_id: raise HTTPException(400,"Choose a polling unit for this community.")
    row=db.execute(text("SELECT id,lga,ward FROM polling_units WHERE id=:id AND state='Rivers'"),{"id":unit_id}).mappings().first()
    if not row: raise HTTPException(404,"Polling unit not found.")
    return str(row["id"] if scope=="unit" else f"{row['lga']}::{row['ward']}" if scope=="ward" else row["lga"])

@router.get("/posts")
def list_posts(scope:str=Query("everyone",pattern="^(everyone|lga|ward|unit)$"),polling_unit_id:int|None=None,device_id:str|None=None,db:Session=Depends(get_db)):
    key=scope_key(db,scope,polling_unit_id)
    rows=db.execute(text("""SELECT p.id,p.scope,p.display_name,p.body,p.created_at,(p.device_id=:device) IS TRUE AS mine,
      (SELECT count(*) FROM community_comments c WHERE c.post_id=p.id) AS comment_count
      FROM community_posts p WHERE p.scope=:scope AND p.scope_key=:key AND p.is_hidden=false
      ORDER BY p.created_at DESC LIMIT 100"""),{"scope":scope,"key":key,"device":device_id}).mappings().all()
    return {"posts":[{**dict(r),"created_at":r["created_at"].isoformat()} for r in rows]}

ADMIN_NAME="PollEye Admin"

def sender_name(requested:str,request:Request|None,db:Session)->str:
    """Only a signed-in administrator may post under an official-looking name."""
    header=request.headers.get("authorization","") if request else ""
    if header.lower().startswith("bearer "):
        try:
            if get_current_user(request,header[7:],None,db).role=="admin": return ADMIN_NAME
        except HTTPException:
            pass
    name=requested.strip()
    letters="".join(c for c in name.lower() if c.isalpha())
    if not name or any(word in letters for word in ("admin","official","inec")): return "PollEye Guest"
    return name

@router.post("/posts")
def create_post(payload:NewPost,db:Session=Depends(get_db),request:Request=None):
    key=scope_key(db,payload.scope,payload.polling_unit_id)
    recent=db.execute(text("""SELECT count(*) FROM community_posts WHERE device_id=:device
      AND created_at > now() - interval '60 seconds'"""),{"device":payload.device_id}).scalar() or 0
    if recent>=20: raise HTTPException(429,"Please wait a moment before posting again.")
    result=db.execute(text("""INSERT INTO community_posts
      (scope,scope_key,device_id,display_name,body,created_at,is_hidden)
      VALUES (:scope,:key,:device,:name,:body,:created,false) RETURNING id"""),
      {"scope":payload.scope,"key":key,"device":payload.device_id,"name":sender_name(payload.display_name,request,db),"body":payload.body.strip(),"created":datetime.now(timezone.utc)})
    post_id = result.scalar_one()
    # At most one phone notification a minute per room, so a busy chat does not flood phones.
    recent_alerts=db.execute(text("""SELECT count(*) FROM notification_events
      WHERE kind='community' AND scope=:scope AND scope_key=:key AND created_at > :since"""),
      {"scope":payload.scope,"key":key,"since":datetime.now(timezone.utc)-timedelta(seconds=60)}).scalar() or 0
    room={"everyone":"Everyone","lga":"your LGA","ward":"your ward","unit":"your polling unit"}[payload.scope]
    create_notification_event(
        db, title=f"New message in {room}",
        body="Tap to read it in Community.",
        kind="community", scope=payload.scope, scope_key=key,
        url="/community", push=not recent_alerts, exclude_device=payload.device_id,
    )
    db.commit()
    return {"id":post_id,"status":"published"}


@router.get("/members")
def list_community_members(
    scope: str = Query("everyone", pattern="^(everyone|lga|ward|unit)$"),
    polling_unit_id: int | None = None,
    db: Session = Depends(get_db),
):
    """List active members with polling-unit assignments in a Community room."""
    key = scope_key(db, scope, polling_unit_id)
    conditions = ["u.is_active = true", "pu.state = 'Rivers'"]
    params: dict[str, object] = {}
    if scope == "unit":
        conditions.append("pu.id = :unit_id")
        params["unit_id"] = int(key)
    elif scope == "ward":
        lga, ward = key.split("::", 1)
        conditions.extend(["pu.lga = :lga", "pu.ward = :ward"])
        params.update({"lga": lga, "ward": ward})
    elif scope == "lga":
        conditions.append("pu.lga = :lga")
        params["lga"] = key
    rows = db.execute(text(f"""
        SELECT DISTINCT u.id, u.full_name, pu.name AS polling_unit_name,
               pu.code AS polling_unit_code, pu.lga, pu.ward
        FROM users u
        JOIN agent_assignments aa ON aa.agent_id = u.id
        JOIN polling_units pu ON pu.id = aa.polling_unit_id
        WHERE {" AND ".join(conditions)}
        ORDER BY u.full_name
        LIMIT 100
    """), params).mappings().all()
    return {
        "members": [
            {
                "id": int(row["id"]),
                "name": str(row["full_name"] or "Registered agent").strip().split()[0],
                "polling_unit": row["polling_unit_name"],
                "code": row["polling_unit_code"],
                "lga": row["lga"],
                "ward": row["ward"],
            }
            for row in rows
        ],
        "total": len(rows),
    }


@router.post("/presence")
def update_presence(device_id:str=Query(...,min_length=8,max_length=80),polling_unit_id:int|None=None,db:Session=Depends(get_db)):
    # Presence is anonymous: only a random installation ID and room scope are stored.
    db.execute(text("""
      CREATE TABLE IF NOT EXISTS community_room_presence (
        device_id VARCHAR(80) NOT NULL,
        scope VARCHAR(20) NOT NULL,
        scope_key VARCHAR(150) NOT NULL,
        last_seen_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (device_id, scope, scope_key)
      )
    """))
    db.execute(text("CREATE INDEX IF NOT EXISTS ix_community_presence_room_seen ON community_room_presence (scope, scope_key, last_seen_at)"))
    rooms=[("everyone","everyone")]
    if polling_unit_id:
        unit=db.execute(text("SELECT id,lga,ward,code,name FROM polling_units WHERE id=:id AND state='Rivers'"),{"id":polling_unit_id}).mappings().first()
        if not unit:
            raise HTTPException(404,"Polling unit not found.")
        rooms.extend([
            ("lga",str(unit["lga"])),
            ("ward",f"{unit['lga']}::{unit['ward']}"),
            ("unit",str(unit["id"]))
        ])
    now=datetime.now(timezone.utc)
    # The app checks in every 30 seconds. Only the first check-in for a unit is a new save.
    newly_saved=bool(polling_unit_id) and db.execute(text("""
      INSERT INTO community_room_presence (device_id,scope,scope_key,last_seen_at)
      VALUES (:device,'unit',:key,:seen) ON CONFLICT (device_id,scope,scope_key) DO NOTHING
    """),{"device":device_id,"key":str(polling_unit_id),"seen":now}).rowcount==1
    for room_scope,key in rooms:
        db.execute(text("""
          INSERT INTO community_room_presence (device_id,scope,scope_key,last_seen_at)
          VALUES (:device,:scope,:key,:seen)
          ON CONFLICT (device_id,scope,scope_key)
          DO UPDATE SET last_seen_at=EXCLUDED.last_seen_at
        """),{"device":device_id,"scope":room_scope,"key":key,"seen":now})
    db.commit()
    if newly_saved:
        push_admins(db, kind="admin_unit", title="Polling Unit Saved",
                    body=f"{unit['code']} - {unit['name']}, {unit['lga']}")
    stats={}
    for room_scope,key in rooms:
        row=db.execute(text("""
          SELECT count(*) FILTER (WHERE last_seen_at > now() - interval '30 days') AS members,
                 count(*) FILTER (WHERE last_seen_at > now() - interval '2 minutes') AS online
          FROM community_room_presence WHERE scope=:scope AND scope_key=:key
        """),{"scope":room_scope,"key":key}).mappings().one()
        assigned_conditions = ["u.is_active = true", "pu.state = 'Rivers'"]
        assigned_params: dict[str, object] = {}
        if room_scope == "unit":
            assigned_conditions.append("pu.id = :unit_id")
            assigned_params["unit_id"] = int(key)
        elif room_scope == "ward":
            lga, ward = key.split("::", 1)
            assigned_conditions.extend(["pu.lga = :lga", "pu.ward = :ward"])
            assigned_params.update({"lga": lga, "ward": ward})
        elif room_scope == "lga":
            assigned_conditions.append("pu.lga = :lga")
            assigned_params["lga"] = key
        assigned_count = db.execute(text(f"""
          SELECT count(DISTINCT u.id)
          FROM users u
          JOIN agent_assignments aa ON aa.agent_id = u.id
          JOIN polling_units pu ON pu.id = aa.polling_unit_id
          WHERE {" AND ".join(assigned_conditions)}
        """), assigned_params).scalar() or 0
        # Presence is installation-based and anonymous; use the larger count to
        # avoid losing registered assigned members when their devices have not
        # opened Community yet, without pretending we can deduplicate identities.
        stats[room_scope]={"members":max(int(row["members"] or 0), int(assigned_count)),"online":int(row["online"] or 0)}
    return {"rooms":stats,"updated_at":now.isoformat()}


@router.get("/admin/presence")
def admin_polling_unit_presence(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Anonymous installation activity grouped by selected Rivers polling unit."""
    rows = db.execute(text("""
      SELECT pu.id AS polling_unit_id, pu.name AS polling_unit_name,
             pu.code AS polling_unit_code, pu.lga, pu.ward,
             COUNT(DISTINCT p.device_id) FILTER (
               WHERE p.last_seen_at > now() - interval '2 minutes'
             ) AS active_devices,
             MAX(p.last_seen_at) AS last_seen_at
      FROM community_room_presence p
      JOIN polling_units pu
        ON p.scope='unit' AND p.scope_key=CAST(pu.id AS VARCHAR)
      WHERE lower(pu.state)='rivers'
        AND p.last_seen_at > now() - interval '30 days'
      GROUP BY pu.id, pu.name, pu.code, pu.lga, pu.ward
      ORDER BY MAX(p.last_seen_at) DESC
      LIMIT 100
    """)).mappings().all()
    recent = db.execute(text("""
      SELECT pu.id AS polling_unit_id, pu.name AS polling_unit_name,
             pu.code AS polling_unit_code, pu.lga, pu.ward, p.last_seen_at
      FROM community_room_presence p
      JOIN polling_units pu ON p.scope='unit' AND p.scope_key=CAST(pu.id AS VARCHAR)
      WHERE lower(pu.state)='rivers' AND p.last_seen_at > now() - interval '2 minutes'
      ORDER BY p.last_seen_at DESC LIMIT 30
    """)).mappings().all()
    return {"activity": [
      {**dict(row), "active_devices": int(row["active_devices"] or 0),
       "last_seen_at": row["last_seen_at"].isoformat() if row["last_seen_at"] else None}
      for row in rows
    ], "recent_selections": [
      {**dict(row), "last_seen_at": row["last_seen_at"].isoformat()}
      for row in recent
    ]}
