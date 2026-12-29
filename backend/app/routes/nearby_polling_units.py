from datetime import date
from math import asin,cos,radians,sin,sqrt
from fastapi import APIRouter,Depends,HTTPException
from pydantic import BaseModel,Field,model_validator
from sqlalchemy import select,text
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import PollingUnit,User
from ..security import require_role
router=APIRouter(prefix="/api/nearby-polling-units",tags=["Polling unit locator"])
class Location(BaseModel):
    latitude:float=Field(ge=4,le=6)
    longitude:float=Field(ge=6,le=8)
    accuracy:float=Field(ge=0,le=100000)
    radius_km:float=Field(default=5,ge=0.1,le=25)
class Coordinate(BaseModel):
    code:str=Field(min_length=1,max_length=50)
    latitude:float=Field(ge=4,le=6)
    longitude:float=Field(ge=6,le=8)
    source:str=Field(min_length=1,max_length=500)
    source_date:date
class Batch(BaseModel):
    records:list[Coordinate]=Field(min_length=1,max_length=1000)
    @model_validator(mode="after")
    def unique_codes(self):
        if len({r.code for r in self.records})!=len(self.records): raise ValueError("Duplicate codes")
        return self
def distance(a,b,c,d):
    p,q=radians(a),radians(c)
    x=sin(radians(c-a)/2)**2+cos(p)*cos(q)*sin(radians(d-b)/2)**2
    return 12742000*asin(sqrt(min(1,max(0,x))))
@router.post("/search")
def nearby(location:Location,db:Session=Depends(get_db)):
    mapped=db.scalar(text("""SELECT count(*) FROM polling_unit_coordinates c JOIN polling_units p ON p.id=c.polling_unit_id WHERE p.state='Rivers'""")) or 0
    total=db.scalar(text("SELECT count(*) FROM polling_units WHERE state='Rivers'")) or 0
    rows=db.execute(text("""SELECT p.id,p.code,p.name,p.lga,p.ward,c.latitude,c.longitude,c.source,c.source_date FROM polling_units p JOIN polling_unit_coordinates c ON c.polling_unit_id=p.id WHERE p.state='Rivers'""")).mappings()
    units=[]
    for row in rows:
        d=distance(location.latitude,location.longitude,row["latitude"],row["longitude"])
        if d<=location.radius_km*1000: units.append({**dict(row),"source_date":row["source_date"].isoformat(),"distance_m":round(d)})
    units.sort(key=lambda r:(r["distance_m"],r["code"]))
    return {"units":units[:100],"count":len(units),"limited":len(units)>100,"accuracy_m":location.accuracy,"mapped_count":mapped,"total_count":total}
@router.post("/coordinates")
def import_coordinates(payload:Batch,db:Session=Depends(get_db),user:User=Depends(require_role("admin"))):
    codes=[r.code for r in payload.records]
    units={u.code:u.id for u in db.scalars(select(PollingUnit).where(PollingUnit.state=="Rivers",PollingUnit.code.in_(codes)))}
    missing=[c for c in codes if c not in units]
    if missing: raise HTTPException(422,detail={"message":"Unknown polling-unit codes","codes":missing})
    for r in payload.records:
        db.execute(text("""INSERT INTO polling_unit_coordinates(polling_unit_id,latitude,longitude,source,source_date) VALUES (:id,:lat,:lon,:source,:source_date) ON CONFLICT (polling_unit_id) DO UPDATE SET latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,source=EXCLUDED.source,source_date=EXCLUDED.source_date"""),{"id":units[r.code],"lat":r.latitude,"lon":r.longitude,"source":r.source,"source_date":r.source_date})
    db.commit()
    return {"imported":len(codes)}
