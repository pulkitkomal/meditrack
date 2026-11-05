import logging
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Query

from app.models import WaterIntakeIn
from app.oauth2 import oauth2_scheme
from app.services.chat_context import user_timezone
from app.utils.security import get_current_user

logger = logging.getLogger("medical-records-app")

router = APIRouter()


def get_db():
    from app.main import app
    return app.mongo_db


def serialize_entry(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "amount_ml": doc["amount_ml"],
        "timestamp": doc["timestamp"].isoformat() + "Z",
        "source": doc.get("source", "web"),
    }


def day_bounds_utc(tz: ZoneInfo, day) -> tuple[datetime, datetime]:
    """Return naive-UTC [start, end) covering a calendar day in the user's timezone."""
    start_local = datetime(day.year, day.month, day.day, tzinfo=tz)
    end_local = start_local + timedelta(days=1)
    start_utc = start_local.astimezone(timezone.utc).replace(tzinfo=None)
    end_utc = end_local.astimezone(timezone.utc).replace(tzinfo=None)
    return start_utc, end_utc


async def get_owned_entry(db, entry_id: str, user_id: str) -> dict:
    try:
        oid = ObjectId(entry_id)
    except InvalidId:
        raise HTTPException(status_code=404, detail="Water intake entry not found")
    entry = await db.water_intake.find_one({"_id": oid, "user_id": user_id})
    if not entry:
        raise HTTPException(status_code=404, detail="Water intake entry not found")
    return entry


@router.get("/today")
async def todays_intake(token: str = Depends(oauth2_scheme), db=Depends(get_db)):
    """Today's total and individual entries (resets at midnight in the user's timezone)."""
    user = await get_current_user(token, db)
    user_id = str(user["_id"])
    tz = user_timezone(user)
    today = datetime.now(tz).date()
    start_utc, end_utc = day_bounds_utc(tz, today)
    cursor = db.water_intake.find({
        "user_id": user_id,
        "timestamp": {"$gte": start_utc, "$lt": end_utc},
    }).sort("timestamp", -1)
    entries = [serialize_entry(doc) async for doc in cursor]
    total_ml = sum(e["amount_ml"] for e in entries)
    return {
        "date": today.isoformat(),
        "timezone": tz.key,
        "total_ml": total_ml,
        "entries": entries,
        "presets_ml": [50, 100, 150],
    }


@router.get("/history")
async def intake_history(
    token: str = Depends(oauth2_scheme),
    db=Depends(get_db),
    days: int = Query(30, ge=1, le=365),
):
    """Daily totals for the past N days (including today), newest first."""
    user = await get_current_user(token, db)
    user_id = str(user["_id"])
    tz = user_timezone(user)
    today = datetime.now(tz).date()
    history = []
    for offset in range(days):
        day = today - timedelta(days=offset)
        start_utc, end_utc = day_bounds_utc(tz, day)
        pipeline = [
            {"$match": {"user_id": user_id, "timestamp": {"$gte": start_utc, "$lt": end_utc}}},
            {"$group": {"_id": None, "total_ml": {"$sum": "$amount_ml"}, "count": {"$sum": 1}}},
        ]
        rows = await db.water_intake.aggregate(pipeline).to_list(length=1)
        total_ml = int(rows[0]["total_ml"]) if rows else 0
        count = int(rows[0]["count"]) if rows else 0
        if total_ml or offset == 0:
            history.append({"date": day.isoformat(), "total_ml": total_ml, "count": count})
    return {"timezone": tz.key, "days": history}


@router.post("/", status_code=201)
async def add_intake(body: WaterIntakeIn, token: str = Depends(oauth2_scheme), db=Depends(get_db)):
    user = await get_current_user(token, db)
    ts = body.timestamp or datetime.utcnow()
    doc = {
        "user_id": str(user["_id"]),
        "amount_ml": body.amount_ml,
        "timestamp": ts.replace(microsecond=ts.microsecond // 1000 * 1000),
        "source": "web",
    }
    result = await db.water_intake.insert_one(doc)
    doc["_id"] = result.inserted_id
    return serialize_entry(doc)


@router.delete("/{entry_id}")
async def delete_intake(entry_id: str, token: str = Depends(oauth2_scheme), db=Depends(get_db)):
    user = await get_current_user(token, db)
    existing = await get_owned_entry(db, entry_id, str(user["_id"]))
    await db.water_intake.delete_one({"_id": existing["_id"]})
    return {"message": "Water intake entry deleted"}
