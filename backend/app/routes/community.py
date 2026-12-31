from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session
from ..database import get_db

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

@router.post("/posts")
def create_post(payload:NewPost,db:Session=Depends(get_db)):
    key=scope_key(db,payload.scope,payload.polling_unit_id)
    recent=db.execute(text("""SELECT count(*) FROM community_posts WHERE device_id=:device
      AND created_at > now() - interval '60 seconds'"""),{"device":payload.device_id}).scalar() or 0
    if recent>=20: raise HTTPException(429,"Please wait a moment before posting again.")
    result=db.execute(text("""INSERT INTO community_posts
      (scope,scope_key,device_id,display_name,body,created_at,is_hidden)
      VALUES (:scope,:key,:device,:name,:body,:created,false) RETURNING id"""),
      {"scope":payload.scope,"key":key,"device":payload.device_id,"name":payload.display_name.strip() or "PollEye Guest","body":payload.body.strip(),"created":datetime.now(timezone.utc)})
    db.commit()
    return {"id":result.scalar_one(),"status":"published"}
