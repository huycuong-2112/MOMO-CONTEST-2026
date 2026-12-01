import sqlite3
from concurrent.futures import ThreadPoolExecutor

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


def bill_members(owner, in_bills=True):
    return [payer["name"] for payer in owner.control.get("/demo/accounts").json() if payer["inBills"] is in_bills]


def linked(owner, *names):
    """Khai báo từng người trong database rồi mở máy của họ."""
    return [owner.add_user(name) for name in names]


def test_a_bill_only_records_names(owner):
    cuong, = linked(owner, "Cường")
    bill = owner.create_bill(breakfast("Nguyên", "Cường", "Quỳnh")).json()["bill"]
    assert bill_members(owner) == ["Mai"]  # Nguyên là tên Mai dùng trong bill
    assert bill_members(owner, in_bills=False) == ["Lan", "Cường"]  # không tạo thêm Quỳnh
    assert [person.get("linked") for person in bill["people"]] == [True, None, None]
    assert cuong.get("/me/notifications").json() == cuong.get("/me/debts").json() == []
    assert all(item["unread"] == 0 for item in owner.control.get("/demo/accounts").json())
    viewed = cuong.get(f"/bills/{bill['id']}").json()  # mở xem vẫn chưa gắn
    assert "myRole" not in viewed and "linked" not in viewed["people"][1]


def test_saving_a_debt_links_the_person_with_the_same_name(owner, settings):
    bill_id = owner.create_bill(breakfast("Nguyên", "cường", "Quỳnh")).json()["bill"]["id"]
    cuong, quynh = linked(owner, "Cường", "Quỳnh")  # tạo sau bill, khác chữ hoa
    assert bill_members(owner) == ["Mai"]
    assert quynh.put(f"/me/debts/{bill_id}/person-1").json()["code"] == "SHARE_NAME_EXISTS"  # bill có phần ghi đúng tên Quỳnh
    assert "linked" not in owner.get(f"/bills/{bill_id}").json()["people"][1]
    assert [cuong.put(f"/me/debts/{bill_id}/person-1").status_code for _ in range(2)] == [201, 200]
    assert bill_members(owner) == ["Mai", "Cường"]
    assert cuong.get(f"/bills/{bill_id}").json()["myRole"] == "payer"
    person = owner.get(f"/bills/{bill_id}").json()["people"][1]
    assert (person["linked"], person["name"]) == (True, "Cường")  # "cường" đổi theo tên tài khoản
    with sqlite3.connect(settings.db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM audit_log WHERE action = 'share_linked'").fetchone()[0] == 1


def test_anyone_can_claim_a_listed_name_and_the_bill_shows_their_name(owner, payer, settings):
    """Lan ghi "Mai" và "Hùng" vào bill. Hương Mai ghi nợ phần "Mai", dù database cũng có người tên Mai."""
    mai, lan = owner, payer
    result = lan.create_bill(breakfast("Lan", "Mai", "Hùng", owner="Lan")).json()
    bill_id, qr = result["bill"]["id"], result["payments"]["person-1"]
    huong = mai.add_user("Hương Mai")

    def names():
        return [(item["name"], item.get("linked")) for item in lan.get(f"/bills/{bill_id}").json()["people"]]

    assert names() == [("Lan", True), ("Mai", None), ("Hùng", None)]
    assert huong.get(f"/bills/{bill_id}").json()["people"][1]["name"] == "Mai"  # chỉ xem thì chưa đổi
    assert [huong.put(f"/me/debts/{bill_id}/person-1").status_code for _ in range(2)] == [201, 200]
    assert names() == [("Lan", True), ("Hương Mai", True), ("Hùng", None)]
    assert [(debt["title"], debt["amount"], debt["recipient"]) for debt in huong.get("/me/debts").json()] == [("Ăn sáng", 120_000, "Lan")]
    assert huong.get(f"/bills/{bill_id}").json()["myRole"] == "payer"
    assert "Hương Mai: 120.000 ₫" in lan.post("/agent/messages", {"text": "Ai nợ tôi?"}).json()["reply"]

    # Người đến sau không lấy được phần này, kể cả người tên Mai. Tên trong bill giữ nguyên.
    late = mai.put(f"/me/debts/{bill_id}/person-1")
    assert (late.status_code, late.json()["code"], late.json()["message"]) == (403, "SHARE_NOT_ALLOWED", "Phần này đã thuộc về Hương Mai.")
    assert mai.get("/me/debts").json() == []
    # Một người chỉ nhận một phần trong một bill.
    assert huong.put(f"/me/debts/{bill_id}/person-2").json()["code"] == "SHARE_ALREADY_CLAIMED"
    assert mai.put(f"/me/debts/{bill_id}/person-2").status_code == 201
    assert names() == [("Lan", True), ("Hương Mai", True), ("Mai", True)]

    # Nhắc đúng người, và mã QR tạo trước khi đổi tên vẫn trả được.
    assert lan.post(f"/bills/{bill_id}/shares/person-1/reminders").status_code == 200
    assert len(huong.get("/me/notifications").json()) == 1 and mai.get("/me/notifications").json() == []
    assert huong.confirm(huong.prepare(qr).json()["paymentId"]).status_code == 200
    assert huong.get("/me/debts").json() == []
    assert (huong.wallet()["balance"], lan.wallet()["balance"]) == (1_130_000, 1_370_000)
    with sqlite3.connect(settings.db_path) as conn:
        details = [row[0] for row in conn.execute("SELECT detail FROM audit_log WHERE action = 'share_linked' ORDER BY rowid")]
    assert len(details) == 2 and '"previous_name": "Mai"' in details[0]


def test_the_bill_owner_cannot_claim_a_listed_name(owner):
    bill_id = owner.create_bill(breakfast("Mai", "Cường", owner="Mai")).json()["bill"]["id"]
    assert owner.put(f"/me/debts/{bill_id}/person-1").json()["code"] == "SHARE_NOT_ALLOWED"
    assert owner.get(f"/bills/{bill_id}").json()["people"][1]["name"] == "Cường"


def test_two_people_claiming_at_once_give_one_winner(owner):
    bill_id = owner.create_bill(breakfast("Mai", "Bạn mới", owner="Mai")).json()["bill"]["id"]
    phones = linked(owner, "Cường", "Quỳnh")
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda phone: phone.put(f"/me/debts/{bill_id}/person-1").status_code, phones))
    assert sorted(results) == [201, 403]
    winner = ("Cường", "Quỳnh")[results.index(201)]
    assert owner.get(f"/bills/{bill_id}").json()["people"][1]["name"] == winner
    assert sorted(len(phone.get("/me/debts").json()) for phone in phones) == [0, 1]


def test_paying_under_another_name_is_helping_and_keeps_the_name(owner):
    result = owner.create_bill(breakfast("Mai", "Cường", owner="Mai")).json()
    bill_id = result["bill"]["id"]
    quynh, = linked(owner, "Quỳnh")
    quynh.confirm(quynh.prepare(result["payments"]["person-1"]).json()["paymentId"])
    person = owner.get(f"/bills/{bill_id}").json()["people"][1]
    assert (person["name"], person["paid"], person.get("linked")) == ("Cường", True, None)
    assert quynh.put(f"/me/debts/{bill_id}/person-1").json()["code"] == "SHARE_CLOSED"


def test_paying_links_only_after_confirmation_and_only_the_named_person(owner):
    result = owner.create_bill(breakfast("Nguyên", "Cường", "Quỳnh")).json()
    bill_id = result["bill"]["id"]
    cuong, quynh = linked(owner, "Cường", "Quỳnh")

    def is_linked(index):
        return owner.get(f"/bills/{bill_id}").json()["people"][index].get("linked")

    prepared = cuong.prepare(result["payments"]["person-1"]).json()
    assert is_linked(1) is None  # mới xem thẻ, có thể hủy
    cuong.confirm(prepared["paymentId"])
    assert is_linked(1) is True
    assert cuong.get(f"/bills/{bill_id}").json()["myRole"] == "payer"
    cuong.confirm(cuong.prepare(result["payments"]["person-2"]).json()["paymentId"])  # trả giúp Quỳnh
    assert owner.get(f"/bills/{bill_id}").json()["people"][2]["paid"] is True
    assert is_linked(2) is None
    assert quynh.put(f"/me/debts/{bill_id}/person-2").json()["code"] == "SHARE_CLOSED"
    assert is_linked(2) is None


def test_a_failed_payment_links_nobody(owner):
    result = owner.create_bill(breakfast("Nguyên", "Cường")).json()
    cuong = owner.add_user("Cường", balance=10)
    prepared = cuong.prepare(result["payments"]["person-1"]).json()
    assert cuong.confirm(prepared["paymentId"]).json()["code"] == "INSUFFICIENT_BALANCE"
    assert "linked" not in owner.get(f"/bills/{result['bill']['id']}").json()["people"][1]


def test_one_payer_is_enough_but_owner_alone_is_not(owner):
    assert owner.create_bill(breakfast("Cường", owner="Mai")).status_code == 201
    for names, bill_owner in ((("Mai",), "Mai"), (("Nguyên",), "Nguyên")):
        response = owner.create_bill(breakfast(*names, owner=bill_owner), key="key-87654321")
        assert (response.status_code, response.json()["field"]) == (422, "people")


def test_each_payer_has_own_wallet_debts_and_rights(owner):
    result = owner.create_bill(breakfast("Nguyên", "Cường", "Quỳnh")).json()
    bill_id = result["bill"]["id"]
    cuong, quynh = linked(owner, "Cường", "Quỳnh")
    assert cuong.wallet() == {"balance": 1_250_000, "incoming": 0, "outgoing": 0}
    assert cuong.put(f"/me/debts/{bill_id}/person-1").status_code == 201
    assert cuong.put(f"/me/debts/{bill_id}/person-2").json()["code"] == "SHARE_ALREADY_CLAIMED"
    assert quynh.get("/me/debts").json() == []
    cuong.confirm(cuong.prepare(result["payments"]["person-1"]).json()["paymentId"])
    assert cuong.wallet() == {"balance": 1_130_000, "incoming": 0, "outgoing": 0}
    assert quynh.wallet()["balance"] == 1_250_000
    assert owner.wallet()["balance"] == 1_370_000
    assert owner.wallet()["incoming"] == 120_000


def test_sample_share_is_linked_by_its_own_person(owner):
    minh, = linked(owner, "Minh")
    assert "myRole" not in minh.get("/bills/ca-phe").json()
    assert minh.put("/me/debts/ca-phe/minh").status_code == 201
    assert minh.put("/me/debts/ca-phe/lan").json()["code"] == "SHARE_NOT_ALLOWED"


def test_only_the_session_token_can_open_phones(client, owner, payer):
    linked(owner, "Cường")
    cuong = next(item for item in owner.control.get("/demo/accounts").json() if item["name"] == "Cường")
    other_owner, _ = open_phones(client)
    assert payer.get("/demo/accounts").json()["code"] == "SESSION_TOKEN_REQUIRED"
    assert payer.post(f"/demo/accounts/{cuong['id']}/tokens").json()["code"] == "SESSION_TOKEN_REQUIRED"
    assert other_owner.control.post(f"/demo/accounts/{cuong['id']}/tokens").json()["code"] == "USER_NOT_FOUND"
    assert client.get("/api/v1/demo/accounts").status_code == 401


def test_several_tokens_work_and_are_removed_with_the_session(owner, settings):
    first, second = owner.add_user("Cường"), owner.open("Cường")
    bill_id = owner.create_bill(breakfast("Nguyên", "Cường")).json()["bill"]["id"]
    first.put(f"/me/debts/{bill_id}/person-1")
    owner.post(f"/bills/{bill_id}/shares/person-1/reminders")
    assert first.token != second.token
    assert first.get("/me/wallet").status_code == second.get("/me/wallet").status_code == 200
    assert first.token not in "\n".join(sqlite3.connect(settings.db_path).iterdump())
    owner.control.call("DELETE", "/demo/session")
    assert first.get("/me/wallet").status_code == 401
    for table in ("accounts", "account_tokens", "notifications"):
        assert sqlite3.connect(settings.db_path).execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0


# ---- Thông báo
def test_reminder_needs_a_linked_person_and_reaches_only_them(owner):
    bill_id = owner.create_bill(breakfast("Nguyên", "Cường", "Quỳnh")).json()["bill"]["id"]
    cuong, quynh = linked(owner, "Cường", "Quỳnh")
    refused = owner.post(f"/bills/{bill_id}/shares/person-1/reminders")
    assert (refused.status_code, refused.json()["code"]) == (409, "SHARE_NOT_LINKED")
    assert "Cường" in refused.json()["message"]
    assert owner.get(f"/bills/{bill_id}").json()["people"][1]["reminders"] == 0
    assert cuong.get("/me/notifications").json() == []
    cuong.put(f"/me/debts/{bill_id}/person-1")
    assert owner.post(f"/bills/{bill_id}/shares/person-1/reminders").status_code == 200
    reminder, = cuong.get("/me/notifications").json()
    assert isinstance(reminder.pop("id"), int) and isinstance(reminder.pop("createdAt"), int)
    assert reminder == {"kind": "reminder", "billId": bill_id, "personId": "person-1", "title": "Ăn sáng",
                        "sender": "Nguyên", "amount": 120_000, "paid": False, "read": False}
    assert quynh.get("/me/notifications").json() == owner.get("/me/notifications").json() == []
    assert {item["name"]: item["unread"] for item in owner.control.get("/demo/accounts").json()} == {"Mai": 0, "Lan": 0, "Cường": 1, "Quỳnh": 0}


def test_reading_marks_older_notifications_of_the_same_share(owner):
    cuong, quynh = linked(owner, "Cường", "Quỳnh")
    first = owner.create_bill(breakfast("Nguyên", "Cường")).json()["bill"]["id"]
    second = owner.create_bill(breakfast("Nguyên", "Cường", "Quỳnh"), key="key-87654321").json()["bill"]["id"]
    for bill_id in (first, second):
        cuong.put(f"/me/debts/{bill_id}/person-1")
    for bill_id in (first, second, first):
        owner.post(f"/bills/{bill_id}/shares/person-1/reminders")
    latest = cuong.get("/me/notifications").json()[0]
    path = f"/me/notifications/{latest['id']}/read"
    assert quynh.post(path).json()["code"] == "NOTIFICATION_NOT_FOUND"
    assert cuong.post(path).status_code == cuong.post(path).status_code == 204
    assert [item["read"] for item in cuong.get("/me/notifications").json()] == [True, False, True]
    owner.post(f"/bills/{first}/shares/person-1/reminders")
    assert cuong.get("/me/notifications").json()[0]["read"] is False


def test_paid_share_has_no_unread_badge(owner):
    cuong, = linked(owner, "Cường")
    result = owner.create_bill(breakfast("Nguyên", "Cường")).json()
    cuong.put(f"/me/debts/{result['bill']['id']}/person-1")
    owner.post(f"/bills/{result['bill']['id']}/shares/person-1/reminders")
    cuong.confirm(cuong.prepare(result["payments"]["person-1"]).json()["paymentId"])
    notice = cuong.get("/me/notifications").json()[0]
    assert (notice["paid"], notice["amount"]) == (True, 0)
    assert all(item["unread"] == 0 for item in owner.control.get("/demo/accounts").json())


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
    # Token Owner cũ thành token của phiên. Mai mở máy như mọi người, token máy của Lan vẫn dùng được.
    owner, lan = Phone(client, "token-owner", "token-owner").open("Mai"), Phone(client, "token-lan")
    assert client.get("/api/v1/me/wallet", headers={"Authorization": "Bearer token-owner"}).status_code == 401
    assert owner.wallet()["balance"] == 900_000
    assert (owner.get("/bills/b").json()["myRole"], lan.get("/bills/b").json()["myRole"]) == ("owner", "payer")
    assert lan.wallet() == {"balance": 800_000, "incoming": 0, "outgoing": 120_000}
    assert bill_members(owner) == ["Lan", "Cường"]
    cuong = owner.open("Cường")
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
