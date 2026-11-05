import asyncio
from datetime import datetime, timedelta

from tests.conftest import auth_header, make_user


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def test_add_and_list_todays_water_intake(client, db):
    user = run(make_user(db, "dialysis@example.com"))
    run(db.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"timezone": "UTC", "medical_conditions": ["Dialysis"]}},
    ))
    headers = auth_header(user)

    assert client.post("/api/water-intake/", json={"amount_ml": 50}, headers=headers).status_code == 201
    assert client.post("/api/water-intake/", json={"amount_ml": 100}, headers=headers).status_code == 201
    assert client.post("/api/water-intake/", json={"amount_ml": 150}, headers=headers).status_code == 201

    today = client.get("/api/water-intake/today", headers=headers)
    assert today.status_code == 200
    body = today.json()
    assert body["total_ml"] == 300
    assert body["presets_ml"] == [50, 100, 150]
    assert len(body["entries"]) == 3


def test_rejects_invalid_amounts(client, db):
    user = run(make_user(db, "bad@example.com"))
    headers = auth_header(user)
    assert client.post("/api/water-intake/", json={"amount_ml": 0}, headers=headers).status_code == 422
    assert client.post("/api/water-intake/", json={"amount_ml": 6000}, headers=headers).status_code == 422


def test_delete_entry_and_history(client, db):
    user = run(make_user(db, "history@example.com"))
    run(db.users.update_one({"_id": user["_id"]}, {"$set": {"timezone": "UTC"}}))
    headers = auth_header(user)

    created = client.post("/api/water-intake/", json={"amount_ml": 100}, headers=headers).json()
    yesterday = datetime.utcnow() - timedelta(days=1)
    run(db.water_intake.insert_one({
        "user_id": str(user["_id"]),
        "amount_ml": 200,
        "timestamp": yesterday,
        "source": "web",
    }))

    history = client.get("/api/water-intake/history?days=7", headers=headers)
    assert history.status_code == 200
    days = history.json()["days"]
    assert days[0]["total_ml"] == 100
    assert any(d["total_ml"] == 200 for d in days)

    assert client.delete(f"/api/water-intake/{created['id']}", headers=headers).status_code == 200
    today = client.get("/api/water-intake/today", headers=headers).json()
    assert today["total_ml"] == 0
    assert today["entries"] == []


def test_cannot_delete_another_users_entry(client, db):
    alice = run(make_user(db, "alice-water@example.com"))
    bob = run(make_user(db, "bob-water@example.com"))
    created = client.post("/api/water-intake/", json={"amount_ml": 50}, headers=auth_header(alice)).json()
    assert client.delete(f"/api/water-intake/{created['id']}", headers=auth_header(bob)).status_code == 404
