import csv
from datetime import date
from math import asin,cos,radians,sin,sqrt
from pathlib import Path

from fastapi import APIRouter,Depends,HTTPException
from pydantic import BaseModel,Field,model_validator
from sqlalchemy import select,text
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AuditLog,PollingUnit,User,Ward
from ..security import require_role

router=APIRouter(prefix="/api/nearby-polling-units",tags=["Polling unit locator"])

DATA_FILE=Path(__file__).resolve().parents[2]/"data"/"rivers_polling_unit_coordinates.csv"
SOURCE_DATE=date(2026,12,23)
SOURCE_TOTAL=6866
SOURCE_COORDINATES=6776
SOURCE="INEC CVR locator GPS coordinates; public community extraction (kcemenike/find-my-polling-unit, commit 9800e98, 2026-12-23)"
LGA_BY_CODE={
    "01":"Abua/Odual","02":"Ahoada East","03":"Ahoada West","04":"Akuku-Toru",
    "05":"Andoni","06":"Asari-Toru","07":"Bonny","08":"Degema","09":"Eleme",
    "10":"Emohua","11":"Etche","12":"Gokana","13":"Ikwerre","14":"Khana",
    "15":"Obio/Akpor","16":"Ogba/Egbema/Ndoni","17":"Ogu/Bolo","18":"Okrika",
    "19":"Omuma","20":"Opobo/Nkoro","21":"Oyigbo","22":"Port Harcourt","23":"Tai",
}

class Location(BaseModel):
    latitude:float=Field(ge=4,le=6)
    longitude:float=Field(ge=6,le=8)
    accuracy:float=Field(ge=0,le=100000)
    radius_km:float=Field(default=0.5,ge=0.1,le=0.5)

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
        if len({r.code for r in self.records})!=len(self.records):
            raise ValueError("Duplicate codes")
        return self

class CoordinateImportRequest(BaseModel):
    apply:bool=False

def distance(a,b,c,d):
    p,q=radians(a),radians(c)
    x=sin(radians(c-a)/2)**2+cos(p)*cos(q)*sin(radians(d-b)/2)**2
    return 12742000*asin(sqrt(min(1,max(0,x))))

def _clean(value:str)->str:
    return " ".join(value.strip().casefold().split())

def _validate_source_dataset(db:Session):
    if not DATA_FILE.is_file():
        raise HTTPException(503,"The polling-unit coordinate dataset is not available on this server.")
    with DATA_FILE.open("r",encoding="utf-8-sig",newline="") as handle:
        records=list(csv.DictReader(handle))
    if len(records)!=SOURCE_COORDINATES:
        raise HTTPException(500,f"Coordinate dataset integrity check failed: expected {SOURCE_COORDINATES} rows, found {len(records)}.")

    units={
        unit.code:unit
        for unit in db.scalars(select(PollingUnit).where(PollingUnit.state=="Rivers")).all()
    }
    wards={
        (_clean(ward.lga),int(ward.ward_number)):ward
        for ward in db.scalars(select(Ward).where(Ward.state=="Rivers")).all()
    }
    valid=[]
    errors=[]
    for row_number,row in enumerate(records,start=2):
        code=row["code"].strip()
        parts=code.split("/")
        lga_code=row["lga_code"].zfill(2)
        ward_code=row["ward_code"].zfill(2)
        if (len(parts)!=4 or parts[0]!="32" or parts[1]!=lga_code
            or parts[2]!=ward_code or len(parts[3])!=3 or not parts[3].isdigit()):
            errors.append(f"CSV row {row_number}: invalid polling-unit code {code}")
            continue
        canonical_lga=LGA_BY_CODE.get(lga_code)
        unit=units.get(code)
        if canonical_lga is None:
            errors.append(f"CSV row {row_number}: unknown LGA code {lga_code}")
            continue
        if unit is None:
            errors.append(f"CSV row {row_number}: no existing unit with code {code}")
            continue
        if _clean(unit.lga)!=_clean(canonical_lga):
            errors.append(f"CSV row {row_number}: LGA mismatch for {code}")
            continue
        ward=wards.get((_clean(unit.lga),int(ward_code)))
        if ward is None or _clean(unit.ward)!=_clean(ward.name):
            errors.append(f"CSV row {row_number}: ward relationship mismatch for {code}")
            continue
        try:
            latitude=float(row["latitude"])
            longitude=float(row["longitude"])
        except (TypeError,ValueError):
            errors.append(f"CSV row {row_number}: invalid coordinates for {code}")
            continue
        if not (4<=latitude<=6 and 6<=longitude<=8):
            errors.append(f"CSV row {row_number}: coordinates outside Rivers bounds for {code}")
            continue
        valid.append({
            "polling_unit_id":unit.id,"latitude":latitude,"longitude":longitude,
            "source":SOURCE,"source_date":SOURCE_DATE,
        })
    return valid,errors,len(units)

@router.post("/search")
def nearby(location:Location,db:Session=Depends(get_db)):
    mapped=db.scalar(text("""SELECT count(*) FROM polling_unit_coordinates c JOIN polling_units p ON p.id=c.polling_unit_id WHERE p.state='Rivers'""")) or 0
    total=db.scalar(text("SELECT count(*) FROM polling_units WHERE state='Rivers'")) or 0
    rows=db.execute(text("""SELECT p.id,p.code,p.name,p.lga,p.ward,c.latitude,c.longitude,c.source,c.source_date FROM polling_units p JOIN polling_unit_coordinates c ON c.polling_unit_id=p.id WHERE p.state='Rivers'""")).mappings()
    units=[]
    for row in rows:
        d=distance(location.latitude,location.longitude,row["latitude"],row["longitude"])
        if d<=location.radius_km*1000:
            units.append({**dict(row),"source_date":row["source_date"].isoformat(),"distance_m":round(d)})
    units.sort(key=lambda r:(r["distance_m"],r["code"]))
    return {"units":units[:100],"count":len(units),"limited":len(units)>100,"accuracy_m":location.accuracy,"mapped_count":mapped,"total_count":total}

@router.post("/admin/coordinate-import")
def import_coordinate_dataset(
    payload:CoordinateImportRequest,
    db:Session=Depends(get_db),
    user:User=Depends(require_role("admin")),
):
    valid,errors,existing_total=_validate_source_dataset(db)
    if errors:
        return {
            "status":"validation_failed","dry_run":not payload.apply,
            "source_total":SOURCE_TOTAL,"source_coordinates":SOURCE_COORDINATES,
            "existing_rivers_units":existing_total,"valid_records":len(valid),
            "error_count":len(errors),"errors":errors[:50],
            "message":"No coordinates were written. Resolve the reported mismatches first.",
        }
    if not payload.apply:
        return {
            "status":"ready","dry_run":True,"source_total":SOURCE_TOTAL,
            "source_coordinates":SOURCE_COORDINATES,"existing_rivers_units":existing_total,
            "valid_records":len(valid),"error_count":0,
            "message":"All source records passed exact-code, LGA, ward and coordinate checks. No database changes were made.",
        }
    try:
        db.execute(text("""
            INSERT INTO polling_unit_coordinates
                (polling_unit_id,latitude,longitude,source,source_date)
            VALUES
                (:polling_unit_id,:latitude,:longitude,:source,:source_date)
            ON CONFLICT (polling_unit_id) DO UPDATE SET
                latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,
                source=EXCLUDED.source,source_date=EXCLUDED.source_date
        """),valid)
        db.add(AuditLog(
            user_id=user.id,action="IMPORT_POLLING_UNIT_COORDINATES",
            table_name="polling_unit_coordinates",record_id=0,
            old_data=None,new_data={
                "imported":len(valid),"source_date":SOURCE_DATE.isoformat(),
                "source":"INEC CVR locator community extraction",
            },
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(500,"Coordinate import failed; the database transaction was rolled back.") from exc
    mapped=db.scalar(text("""
        SELECT count(*) FROM polling_unit_coordinates c
        JOIN polling_units p ON p.id=c.polling_unit_id WHERE p.state='Rivers'
    """)) or 0
    total=db.scalar(text("SELECT count(*) FROM polling_units WHERE state='Rivers'")) or 0
    return {
        "status":"imported","dry_run":False,"imported":len(valid),
        "mapped_count":mapped,"total_count":total,
        "missing_count":max(total-mapped,0),
        "message":"Coordinate import completed successfully.",
    }

@router.post("/coordinates")
def import_coordinates(payload:Batch,db:Session=Depends(get_db),user:User=Depends(require_role("admin"))):
    codes=[r.code for r in payload.records]
    units={u.code:u.id for u in db.scalars(select(PollingUnit).where(PollingUnit.state=="Rivers",PollingUnit.code.in_(codes)))}
    missing=[c for c in codes if c not in units]
    if missing:
        raise HTTPException(422,detail={"message":"Unknown polling-unit codes","codes":missing})
    try:
        for r in payload.records:
            db.execute(text("""INSERT INTO polling_unit_coordinates(polling_unit_id,latitude,longitude,source,source_date) VALUES (:id,:lat,:lon,:source,:source_date) ON CONFLICT (polling_unit_id) DO UPDATE SET latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,source=EXCLUDED.source,source_date=EXCLUDED.source_date"""),{"id":units[r.code],"lat":r.latitude,"lon":r.longitude,"source":r.source,"source_date":r.source_date})
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"imported":len(codes)}
