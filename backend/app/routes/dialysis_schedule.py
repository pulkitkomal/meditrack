from datetime import date, datetime

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException

from app.models import DialysisScheduleIn
from app.oauth2 import oauth2_scheme
from app.utils.security import get_current_user

router = APIRouter()


def get_db():
    from app.main import app
    return app.mongo_db


def serialize_entry(doc: dict) -> dict:
    next_date = doc["next_date"]
    return {
        "id": str(doc["_id"]),
        # Stored as YYYY-MM-DD / HH:MM strings so BSON can encode them and lexicographic sort matches order.
        "next_date": next_date.isoformat() if hasattr(next_date, "isoformat") else str(next_date),
        "time": doc.get("time") or "00:00",
        "notes": doc.get("notes"),
        "created_at": doc["created_at"].isoformat() + "Z",
        "updated_at": doc["updated_at"].isoformat() + "Z",
    }


def date_to_storage(value: date) -> str:
    return value.isoformat()


async def get_owned_entry(db, entry_id: str, user_id: str) -> dict:
    try:
        oid = ObjectId(entry_id)
    except InvalidId:
        raise HTTPException(status_code=404, detail="Dialysis schedule entry not found")
    entry = await db.dialysis_schedule.find_one({"_id": oid, "user_id": user_id})
    if not entry:
        raise HTTPException(status_code=404, detail="Dialysis schedule entry not found")
    return entry


@router.get("/")
async def list_schedule(token: str = Depends(oauth2_scheme), db=Depends(get_db)):
    """List dialysis schedule entries for the current user, soonest date first."""
    user = await get_current_user(token, db)
    cursor = db.dialysis_schedule.find({"user_id": str(user["_id"])}).sort([
        ("next_date", 1),
        ("time", 1),
    ])
    return [serialize_entry(doc) async for doc in cursor]


@router.post("/", status_code=201)
async def create_entry(body: DialysisScheduleIn, token: str = Depends(oauth2_scheme), db=Depends(get_db)):
    user = await get_current_user(token, db)
    now = datetime.utcnow().replace(microsecond=0)
    doc = {
        "user_id": str(user["_id"]),
        "next_date": date_to_storage(body.next_date),
        "time": body.time,
        "notes": body.notes,
        "created_at": now,
        "updated_at": now,
    }
    result = await db.dialysis_schedule.insert_one(doc)
    doc["_id"] = result.inserted_id
    return serialize_entry(doc)


@router.put("/{entry_id}")
async def update_entry(
    entry_id: str,
    body: DialysisScheduleIn,
    token: str = Depends(oauth2_scheme),
    db=Depends(get_db),
):
    user = await get_current_user(token, db)
    existing = await get_owned_entry(db, entry_id, str(user["_id"]))
    now = datetime.utcnow().replace(microsecond=0)
    update = {
        "next_date": date_to_storage(body.next_date),
        "time": body.time,
        "notes": body.notes,
        "updated_at": now,
    }
    await db.dialysis_schedule.update_one({"_id": existing["_id"]}, {"$set": update})
    return serialize_entry({**existing, **update})


@router.delete("/{entry_id}")
async def delete_entry(entry_id: str, token: str = Depends(oauth2_scheme), db=Depends(get_db)):
    user = await get_current_user(token, db)
    existing = await get_owned_entry(db, entry_id, str(user["_id"]))
    await db.dialysis_schedule.delete_one({"_id": existing["_id"]})
    return {"message": "Dialysis schedule entry deleted"}
