import sqlite3

import pytest
from conftest import Phone, dinner, open_phones

from src.config import MIGRATIONS_DIR
from src.db import Database
from src.repositories.accounts import hash_token


def breakfast(*names, owner="Nguyên", **changes):
    """Chia đều 360.000 ₫, phần của chủ bill đã trả."""
    people = [{"id": f"person-{index}", "name": name, "amount": 360_000 // len(names), "paid": name == owner}
              for index, name in enumerate(names)]
    return dinner(title="Ăn sáng", owner=owner, people=people, **changes)


def payer_names(owner, in_bills=True):
    return [payer["name"] for payer in owner.get("/demo/payers").json() if payer["inBills"] is in_bills]


def open_payer(owner, name) -> Phone:
    payer = next(item for item in owner.get("/demo/payers").json() if item["name"] == name)
    response = owner.post(f"/demo/payers/{payer['id']}/tokens")
    assert response.status_code == 201
    assert (response.json()["id"], response.json()["name"]) == (payer["id"], name)
    return Phone(owner.client, response.json()["token"])


def test_only_people_in_bills_become_payers(owner):
    assert payer_names(owner) == []
    assert payer_names(owner, in_bills=False) == ["Lan"]  # người trả của dữ liệu mẫu
    assert owner.create_bill(breakfast("Nguyên", "Cường", "Quỳnh")).status_code == 201
    assert payer_names(owner) == ["Cường", "Quỳnh"]  # Nguyên là chủ bill nên không có máy người trả
    owner.create_bill(breakfast("Mai", "cường", "Lan", owner="Mai"), key="key-87654321")
    assert sorted(payer_names(owner)) == ["Cường", "Lan", "Quỳnh"]  # dùng lại tài khoản Cường


def test_one_payer_is_enough_but_owner_alone_is_not(owner):
    assert owner.create_bill(breakfast("Cường", owner="Mai")).status_code == 201
    assert payer_names(owner) == ["Cường"]
    for names, bill_owner in ((("Mai",), "Mai"), (("Nguyên",), "Nguyên")):
        response = owner.create_bill(breakfast(*names, owner=bill_owner), key="key-87654321")
        assert (response.status_code, response.json()["field"]) == (422, "people")


def test_each_payer_has_own_wallet_debts_and_rights(owner):
    result = owner.create_bill(breakfast("Nguyên", "Cường", "Quỳnh")).json()
    bill_id = result["bill"]["id"]
    cuong, quynh = open_payer(owner, "Cường"), open_payer(owner, "Quỳnh")
    assert cuong.wallet() == {"balance": 1_250_000, "incoming": 0, "outgoing": 0}
    assert cuong.put(f"/me/debts/{bill_id}/person-1").status_code == 201
    assert cuong.put(f"/me/debts/{bill_id}/person-2").json()["code"] == "SHARE_NOT_ALLOWED"
    assert quynh.get("/me/debts").json() == []
    cuong.confirm(cuong.prepare(result["payments"]["person-1"]).json()["paymentId"])
    assert cuong.wallet() == {"balance": 1_130_000, "incoming": 0, "outgoing": 0}
    assert quynh.wallet()["balance"] == 1_250_000
    assert owner.wallet()["balance"] == 1_370_000
    assert owner.wallet()["incoming"] == 120_000


def test_new_payer_gets_matching_sample_share(owner):
    owner.create_bill(dinner())  # Mai, Lan, Minh
    minh = open_payer(owner, "Minh")
    assert minh.put("/me/debts/ca-phe/minh").status_code == 201
    assert minh.put("/me/debts/ca-phe/lan").json()["code"] == "SHARE_NOT_ALLOWED"


def test_payer_can_create_a_bill_for_owner_and_others(owner):
    owner.create_bill(breakfast("Cường", owner="Mai"))
    cuong = open_payer(owner, "Cường")
    assert cuong.create_bill(breakfast("Cường", "Mai", "Quỳnh", owner="Cường")).status_code == 201
    assert payer_names(owner) == ["Cường", "Quỳnh"]
    assert [item["sender"] for item in owner.get("/me/notifications").json()] == ["Cường"]


def test_only_owner_of_the_same_session_can_open_payers(client, owner, payer):
    owner.create_bill(breakfast("Nguyên", "Cường"))
    cuong = next(item for item in owner.get("/demo/payers").json() if item["name"] == "Cường")
    other_owner, _ = open_phones(client)
    assert payer.get("/demo/payers").json()["code"] == "OWNER_REQUIRED"
    assert payer.post(f"/demo/payers/{cuong['id']}/tokens").json()["code"] == "OWNER_REQUIRED"
    assert other_owner.post(f"/demo/payers/{cuong['id']}/tokens").json()["code"] == "PAYER_NOT_FOUND"
    assert client.get("/api/v1/demo/payers").status_code == 401


def test_several_tokens_work_and_are_removed_with_the_session(owner, settings):
    owner.create_bill(breakfast("Nguyên", "Cường"))
    first, second = open_payer(owner, "Cường"), open_payer(owner, "Cường")
    assert first.token != second.token
    assert first.get("/me/wallet").status_code == second.get("/me/wallet").status_code == 200
    assert first.token not in "\n".join(sqlite3.connect(settings.db_path).iterdump())
    owner.call("DELETE", "/demo/session")
    assert first.get("/me/wallet").status_code == 401
    for table in ("accounts", "account_tokens", "notifications"):
        assert sqlite3.connect(settings.db_path).execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0


# ---- Thông báo
def test_reminder_reaches_only_the_reminded_person(owner):
    bill_id = owner.create_bill(breakfast("Nguyên", "Cường", "Quỳnh")).json()["bill"]["id"]
    cuong, quynh = open_payer(owner, "Cường"), open_payer(owner, "Quỳnh")
    assert [item["kind"] for item in cuong.get("/me/notifications").json()] == ["bill"]
    owner.post(f"/bills/{bill_id}/shares/person-1/reminders")
    reminder, created = cuong.get("/me/notifications").json()
    assert isinstance(reminder.pop("id"), int) and isinstance(reminder.pop("createdAt"), int)
    assert reminder == {"kind": "reminder", "billId": bill_id, "personId": "person-1", "title": "Ăn sáng",
                        "sender": "Nguyên", "amount": 120_000, "paid": False, "read": False}
    assert created["kind"] == "bill"
    assert [item["kind"] for item in quynh.get("/me/notifications").json()] == ["bill"]
    assert owner.get("/me/notifications").json() == []
    assert {item["name"]: item["unread"] for item in owner.get("/demo/payers").json()} == {"Lan": 0, "Cường": 2, "Quỳnh": 1}


def test_reading_marks_older_notifications_of_the_same_share(owner):
    first = owner.create_bill(breakfast("Nguyên", "Cường")).json()["bill"]["id"]
    owner.create_bill(breakfast("Nguyên", "Cường", "Quỳnh"), key="key-87654321")
    owner.post(f"/bills/{first}/shares/person-1/reminders")
    cuong, quynh = open_payer(owner, "Cường"), open_payer(owner, "Quỳnh")
    latest = cuong.get("/me/notifications").json()[0]
    path = f"/me/notifications/{latest['id']}/read"
    assert quynh.post(path).json()["code"] == "NOTIFICATION_NOT_FOUND"
    assert cuong.post(path).status_code == cuong.post(path).status_code == 204
    assert [item["read"] for item in cuong.get("/me/notifications").json()] == [True, False, True]
    owner.post(f"/bills/{first}/shares/person-1/reminders")
    assert cuong.get("/me/notifications").json()[0]["read"] is False


def test_paid_share_has_no_unread_badge(owner):
    result = owner.create_bill(breakfast("Nguyên", "Cường")).json()
    cuong = open_payer(owner, "Cường")
    cuong.confirm(cuong.prepare(result["payments"]["person-1"]).json()["paymentId"])
    notice = cuong.get("/me/notifications").json()[0]
    assert (notice["paid"], notice["amount"]) == (True, 0)
    assert all(item["unread"] == 0 for item in owner.get("/demo/payers").json())


# ---- Nâng cấp dữ liệu cũ
def test_migration_keeps_old_data_and_creates_payers(tmp_path, make_client, settings):
    conn = sqlite3.connect(settings.db_path)
    conn.executescript((MIGRATIONS_DIR / "001_init.sql").read_text(encoding="utf-8"))
    now = 4_000_000_000_000
    conn.executescript(f"""
        CREATE TABLE schema_migrations (name TEXT PRIMARY KEY);
        INSERT INTO schema_migrations VALUES ('001_init.sql');
        INSERT INTO sessions VALUES ('s', {now});
        INSERT INTO accounts VALUES ('o', 's', 'owner', 'Mai', 900000, '{hash_token("token-owner")}');
        INSERT INTO accounts VALUES ('p', 's', 'payer', 'Lan', 800000, '{hash_token("token-lan")}');
        INSERT INTO bills VALUES (1, 's', 'b', 'Ăn sáng', 'Mai', '', 360000, NULL, 'o', {now});
        INSERT INTO shares VALUES ('s', 'b', 'person-0', 0, 'Nguyên', 120000, 120000, 'paid', 'owner_declared', 0, NULL);
        INSERT INTO shares VALUES ('s', 'b', 'person-1', 1, 'Cường', 120000, 0, 'open', NULL, 2, NULL);
        INSERT INTO shares VALUES ('s', 'b', 'lan', 2, 'Lan', 120000, 0, 'open', NULL, 0, 'p');
        INSERT INTO debts VALUES ('p', 's', 'b', 'lan', {now});
        INSERT INTO reminders VALUES (1, 's', 'b', 'person-1', 'o', 'simulated', {now});
    """)
    conn.close()
    client = make_client()
    owner, lan = Phone(client, "token-owner"), Phone(client, "token-lan")
    assert owner.wallet()["balance"] == 900_000
    assert lan.wallet() == {"balance": 800_000, "incoming": 0, "outgoing": 120_000}
    assert payer_names(owner) == ["Lan", "Cường"]
    cuong = open_payer(owner, "Cường")
    assert [item["kind"] for item in cuong.get("/me/notifications").json()] == ["reminder", "bill"]
    assert cuong.put("/me/debts/b/person-1").status_code == 201


def test_broken_migration_is_rolled_back(tmp_path, monkeypatch):
    for name, sql in (("001.sql", "CREATE TABLE a (id INTEGER PRIMARY KEY); CREATE TABLE b (a_id REFERENCES a(id));"),
                      ("002.sql", "CREATE TABLE c (id); INSERT INTO b VALUES (99);")):
        (tmp_path / name).write_text(sql, encoding="utf-8")
    monkeypatch.setattr("src.db.MIGRATIONS_DIR", tmp_path)
    db = Database(tmp_path / "broken.db")
    with pytest.raises(sqlite3.IntegrityError):
        db.migrate()
    conn = sqlite3.connect(db.path)
    assert conn.execute("SELECT name FROM schema_migrations").fetchall() == [("001.sql",)]
    assert conn.execute("SELECT name FROM sqlite_master WHERE name = 'c'").fetchone() is None
