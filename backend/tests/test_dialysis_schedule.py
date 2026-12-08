import asyncio

from tests.conftest import auth_header, make_user


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def test_create_list_update_delete_schedule(client, db):
    user = run(make_user(db, "dialysis-sched@example.com"))
    headers = auth_header(user)

    created = client.post(
        "/api/dialysis-schedule/",
        json={"next_date": "2026-12-01", "time": "09:30", "notes": "Morning session"},
        headers=headers,
    )
    assert created.status_code == 201
    body = created.json()
    assert body["next_date"] == "2026-12-01"
    assert body["time"] == "09:30"
    assert body["notes"] == "Morning session"
    entry_id = body["id"]

    listed = client.get("/api/dialysis-schedule/", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["id"] == entry_id

    updated = client.put(
        f"/api/dialysis-schedule/{entry_id}",
        json={"next_date": "2026-12-03", "time": "14:00", "notes": "Afternoon"},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json()["next_date"] == "2026-12-03"
    assert updated.json()["time"] == "14:00"
    assert updated.json()["notes"] == "Afternoon"

    assert client.delete(f"/api/dialysis-schedule/{entry_id}", headers=headers).status_code == 200
    assert client.get("/api/dialysis-schedule/", headers=headers).json() == []


def test_list_sorted_by_date_then_time(client, db):
    user = run(make_user(db, "sorted@example.com"))
    headers = auth_header(user)

    client.post(
        "/api/dialysis-schedule/",
        json={"next_date": "2026-12-01", "time": "15:00", "notes": "  "},
        headers=headers,
    )
    client.post(
        "/api/dialysis-schedule/",
        json={"next_date": "2026-12-01", "time": "08:00"},
        headers=headers,
    )
    client.post(
        "/api/dialysis-schedule/",
        json={"next_date": "2026-12-10", "time": "10:00"},
        headers=headers,
    )

    listed = client.get("/api/dialysis-schedule/", headers=headers).json()
    assert [(e["next_date"], e["time"]) for e in listed] == [
        ("2026-12-01", "08:00"),
        ("2026-12-01", "15:00"),
        ("2026-12-10", "10:00"),
    ]
    assert listed[0]["notes"] is None
    assert listed[1]["notes"] is None


def test_rejects_missing_date_or_time(client, db):
    user = run(make_user(db, "bad-sched@example.com"))
    headers = auth_header(user)
    assert client.post("/api/dialysis-schedule/", json={"notes": "no date"}, headers=headers).status_code == 422
    assert client.post(
        "/api/dialysis-schedule/",
        json={"next_date": "2026-12-01", "notes": "no time"},
        headers=headers,
    ).status_code == 422
    assert client.post(
        "/api/dialysis-schedule/",
        json={"next_date": "2026-12-01", "time": "25:00"},
        headers=headers,
    ).status_code == 422


def test_cannot_edit_or_delete_another_users_entry(client, db):
    alice = run(make_user(db, "alice-sched@example.com"))
    bob = run(make_user(db, "bob-sched@example.com"))
    created = client.post(
        "/api/dialysis-schedule/",
        json={"next_date": "2026-12-01", "time": "09:00", "notes": "Alice"},
        headers=auth_header(alice),
    ).json()
    entry_id = created["id"]

    assert client.put(
        f"/api/dialysis-schedule/{entry_id}",
        json={"next_date": "2026-12-02", "time": "10:00", "notes": "Bob"},
        headers=auth_header(bob),
    ).status_code == 404
    assert client.delete(f"/api/dialysis-schedule/{entry_id}", headers=auth_header(bob)).status_code == 404
