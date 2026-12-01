import sqlite3

import pytest
from conftest import COFFEE_QR, Phone, dinner, open_phones, start

from src.db import Database, now_ms
from src.services import sessions


def profile(name="Nguyên", **changes):
    return {"name": name, "phone": "0912345678", "email": "a@example.com", "bankName": "ACB",
            "bankAccount": "123456", "note": "Ghi chú", "balance": 2_000_000, **changes}


def by_name(phone, name):
    return next((item for item in phone.control.get("/users").json() if item["name"] == name), None)


def edit(phone, user, /, **changes):
    fields = ("name", "phone", "email", "bankName", "bankAccount", "note")
    return phone.control.call("PUT", f"/users/{user['id']}", json={**{key: user[key] for key in fields}, **changes})


def test_create_list_and_open_user(owner):
    response = owner.control.post("/users", profile(phone="+84 912.345-678", bankAccount="12 34 56", name="  Nguyên   Văn A "))
    assert response.status_code == 201
    user = response.json()
    expected = {"name": "Nguyên Văn A", "phone": "0912345678", "bankAccount": "123456", "email": "a@example.com",
                "balance": 2_000_000, "initialBalance": 2_000_000, "billCount": 0,
                "payable": 0, "receivable": 0, "canRename": True, "canDelete": True}
    assert {key: user[key] for key in expected} == expected
    assert [item["name"] for item in owner.control.get("/users").json()] == ["Mai", "Lan", "Nguyên Văn A"]
    token = owner.control.post(f"/demo/accounts/{user['id']}/tokens").json()["token"]
    assert Phone(owner.client, token).wallet()["balance"] == 2_000_000


@pytest.mark.parametrize(("changes", "field"), [
    ({"name": "  "}, "name"), ({"name": "A, B"}, "name"), ({"name": "x" * 61}, "name"), ({"phone": "123"}, "phone"),
    ({"phone": "09123456٧8"}, "phone"), ({"email": "sai"}, "email"), ({"bankName": ""}, "bankName"),
    ({"bankAccount": ""}, "bankAccount"), ({"bankAccount": "12-34"}, "bankAccount"),
    ({"balance": -1}, "balance"), ({"balance": 1.5}, "balance"), ({"balance": 10**13}, "balance"),
])
def test_invalid_fields_are_named(owner, changes, field):
    response = owner.control.post("/users", profile(**changes))
    assert (response.status_code, response.json()["field"]) == (422, field)
    assert len(owner.control.get("/users").json()) == 2


def test_optional_fields_and_zero_balance(owner):
    assert owner.control.post("/users", {"name": "Cường", "balance": 0}).status_code == 201
    assert owner.control.post("/users", {"name": "Quỳnh", "balance": 0}).status_code == 201


@pytest.mark.parametrize(("changes", "field"), [
    ({"name": "nguyên"}, "name"), ({"phone": "0912345678"}, "phone"),
    ({"bankName": "acb", "bankAccount": "123456"}, "bankAccount"),
])
def test_duplicates_are_rejected(owner, changes, field):
    owner.control.post("/users", profile())
    response = owner.control.post("/users", {"name": "Người khác", "balance": 0, **changes})
    assert (response.status_code, response.json()["code"], response.json()["field"]) == (409, "USER_DUPLICATE", field)


def test_only_the_session_token_can_use_the_database(client, owner, payer):
    user = owner.control.post("/users", profile()).json()
    other, _ = open_phones(client)
    path = f"/users/{user['id']}"
    assert payer.get("/users").json()["code"] == "SESSION_TOKEN_REQUIRED"
    assert payer.post("/users", profile("X")).json()["code"] == "SESSION_TOKEN_REQUIRED"
    assert payer.post("/users/samples").json()["code"] == "SESSION_TOKEN_REQUIRED"
    for phone, code in ((owner, "SESSION_TOKEN_REQUIRED"), (payer, "SESSION_TOKEN_REQUIRED"), (other.control, "USER_NOT_FOUND")):
        assert phone.get(path).json()["code"] == code
        assert phone.call("PUT", path, json=profile()).json()["code"] == code
        assert phone.call("DELETE", path).json()["code"] == code
    assert other.control.post("/users", profile()).status_code == 201  # phiên khác được dùng cùng thông tin
    assert client.get("/api/v1/users").status_code == 401


def test_update_profile_and_balance(owner):
    user = owner.control.post("/users", profile()).json()
    saved = edit(owner, user, name="Cường", phone="", balance=500_000, expectedBalance=2_000_000).json()
    assert (saved["name"], saved["phone"], saved["balance"], saved["initialBalance"]) == ("Cường", "", 500_000, 500_000)
    assert edit(owner, saved, balance=1).json()["code"] == "BALANCE_CHANGED"


def test_old_form_cannot_overwrite_balance_after_a_payment(owner, payer):
    lan = by_name(owner, "Lan")
    payer.confirm(payer.prepare(COFFEE_QR).json()["paymentId"])
    assert edit(owner, lan, balance=9_000_000, expectedBalance=lan["balance"]).json()["code"] == "BALANCE_CHANGED"
    assert edit(owner, lan, note="Chỉ sửa ghi chú").json()["balance"] == 1_165_000


def test_detail_shows_related_bills_and_transactions(owner, payer):
    result = owner.create_bill(dinner()).json()
    assert (by_name(owner, "Mai")["receivable"], by_name(owner, "Lan")["payable"]) == (240_000, 265_000)
    payer.put(f"/me/debts/{result['bill']['id']}/lan")
    assert by_name(owner, "Lan")["payable"] == 265_000 + 120_000
    payer.confirm(payer.prepare(result["payments"]["lan"]).json()["paymentId"])
    lan = owner.control.get(f"/users/{by_name(owner, 'Lan')['id']}").json()
    mai = owner.control.get(f"/users/{by_name(owner, 'Mai')['id']}").json()
    assert (lan["billCount"], lan["payable"], lan["transactionCount"]) == (1, 265_000, 1)
    assert [(item["direction"], item["amount"]) for item in lan["transactions"]] == [("out", 120_000)]
    assert (mai["receivable"], mai["transactions"][0]["direction"]) == (120_000, "in")


def test_people_are_protected_only_after_they_are_linked(owner):
    bill = owner.create_bill(dinner()).json()["bill"]
    assert by_name(owner, "Minh") is None  # chỉ ghi tên, không tạo người dùng
    phone = owner.add_user("Minh")
    minh = by_name(owner, "Minh")
    assert (minh["canRename"], minh["canDelete"], minh["payable"]) == (True, True, 0)
    assert phone.put(f"/me/debts/{bill['id']}/minh").status_code == 201
    minh = by_name(owner, "Minh")
    assert (minh["canRename"], minh["canDelete"], minh["payable"]) == (False, False, 120_000)
    assert edit(owner, minh, name="Khác").json()["code"] == "USER_IN_USE"
    assert edit(owner, minh, phone="0900000099").json()["phone"] == "0900000099"
    assert owner.control.call("DELETE", f"/users/{minh['id']}").json()["code"] == "USER_IN_USE"
    for name in ("Mai", "Lan"):
        assert owner.control.call("DELETE", f"/users/{by_name(owner, name)['id']}").json()["code"] == "USER_IN_USE"


def test_mai_is_deleted_like_anyone_else_and_not_recreated(client, owner):
    mai, lan = by_name(owner, "Mai"), by_name(owner, "Lan")
    assert (mai["canDelete"], lan["canDelete"]) == (True, False)  # dữ liệu mẫu cần Lan
    assert owner.control.call("DELETE", f"/users/{mai['id']}").status_code == 204
    assert owner.get("/me/wallet").status_code == 401
    edit(owner, lan, note="Đã sửa")
    again, _ = start(client, owner.session)
    assert [item["name"] for item in again.control.get("/users").json()] == ["Lan"]


def test_user_with_transactions_cannot_be_deleted(owner):
    user = owner.control.post("/users", profile()).json()
    phone = Phone(owner.client, owner.control.post(f"/demo/accounts/{user['id']}/tokens").json()["token"])
    phone.confirm(phone.prepare(COFFEE_QR).json()["paymentId"])
    assert owner.control.call("DELETE", f"/users/{user['id']}").json()["code"] == "USER_IN_USE"


def test_sample_shares_follow_renames_and_deletes(owner):
    user = owner.control.post("/users", {"name": "Minh", "balance": 0}).json()
    token = owner.control.post(f"/demo/accounts/{user['id']}/tokens").json()["token"]
    phone = Phone(owner.client, token)
    assert by_name(owner, "Minh")["payable"] == 0
    assert phone.put("/me/debts/ca-phe/minh").status_code == 201
    assert by_name(owner, "Minh")["payable"] == 85_000
    renamed = edit(owner, user, name="Minh B").json()
    assert renamed["payable"] == 0
    # Đổi tên rồi ghi nợ lại thì tên trong bill đổi theo, và vẫn chỉ có một thẻ nợ.
    assert phone.put("/me/debts/ca-phe/minh").status_code == 200
    assert "Minh B" in [person["name"] for person in phone.get("/bills/ca-phe").json()["people"]]
    assert len(phone.get("/me/debts").json()) == 1
    edit(owner, user, name="Minh B")
    assert owner.control.post("/users", {"name": "Minh", "balance": 0}).json()["payable"] == 0
    assert owner.control.call("DELETE", f"/users/{user['id']}").status_code == 204
    assert phone.get("/me/wallet").status_code == 401
    assert owner.get("/bills/ca-phe").status_code == 200


def test_mai_can_be_renamed_and_creates_bills_with_new_name(owner):
    mai = by_name(owner, "Mai")
    assert edit(owner, mai, name="Nguyên").status_code == 200
    assert owner.get("/demo/me").json() == {"name": "Nguyên"}
    people = [{"id": "a", "name": "Nguyên", "amount": 1000, "paid": True}, {"id": "b", "name": "Mai", "amount": 1000}]
    assert owner.create_bill(dinner(owner="Nguyên", total=2000, people=people)).status_code == 201
    assert [item["name"] for item in owner.control.get("/demo/accounts").json() if item["inBills"]] == ["Nguyên"]


# ---- Dữ liệu mẫu
def test_samples_fill_blanks_once_without_changing_entered_data(owner):
    lan = by_name(owner, "Lan")
    edit(owner, lan, phone="0988888888", balance=77, expectedBalance=1_250_000)
    owner.control.post("/users", {"name": "Riêng", "balance": 5, "phone": "0900000003", "bankName": "bidv", "bankAccount": "demo000005"})
    assert owner.control.post("/users/samples").json() == {"created": 5, "updated": 2}
    assert owner.control.post("/users/samples").json() == {"created": 0, "updated": 0}
    lan = by_name(owner, "Lan")
    assert (lan["phone"], lan["balance"], lan["bankName"]) == ("0988888888", 77, "MB Bank")
    assert by_name(owner, "Hùng")["phone"] == ""
    assert (by_name(owner, "Bình")["bankName"], by_name(owner, "Bình")["bankAccount"]) == ("", "")
    assert by_name(owner, "Riêng")["balance"] == 5
    assert len(owner.control.get("/users").json()) == 8


# ---- Bắt đầu lại
def test_restart_keeps_users_but_not_activity(client, owner, payer):
    edit(owner, by_name(owner, "Mai"), name="Nguyên", balance=900_000, expectedBalance=1_250_000)
    edit(owner, by_name(owner, "Lan"), phone="0988888888")
    owner.control.post("/users", profile("Minh"))
    owner.create_bill(dinner(owner="Nguyên", total=1000, people=[{"id": "x", "name": "Tạm", "amount": 1000}]))
    payer.confirm(payer.prepare(COFFEE_QR).json()["paymentId"])
    new_owner, new_payer = start(client, owner.session)
    assert [item["name"] for item in new_owner.control.get("/users").json()] == ["Nguyên", "Lan", "Minh"]
    assert by_name(new_owner, "Nguyên")["balance"] == 900_000
    assert (by_name(new_owner, "Minh")["bankAccount"], by_name(new_owner, "Minh")["payable"]) == ("123456", 0)
    assert (by_name(new_owner, "Lan")["phone"], new_payer.wallet()["balance"]) == ("0988888888", 1_250_000)
    assert new_owner.get("/me/bills").json() == []
    assert all(item["transactionCount"] == 0 for item in new_owner.control.get("/users").json())
    # Gửi lại vì mất phản hồi vẫn giữ được người dùng. Xóa phiên cũ không ảnh hưởng phiên mới.
    again, _ = start(client, owner.session)
    assert by_name(again, "Minh")
    owner.control.call("DELETE", "/demo/session")
    assert by_name(new_owner, "Minh")
    third, _ = start(client, new_owner.session)
    assert by_name(third, "Minh")["balance"] == 2_000_000


def test_restart_with_phone_or_invalid_token_uses_defaults(client, owner, payer):
    owner.control.post("/users", profile())
    for token in (payer.token, owner.token, "sai"):
        new_owner, _ = start(client, token)
        assert [item["name"] for item in new_owner.control.get("/users").json()] == ["Mai", "Lan"]


def test_entered_users_are_not_removed_after_seven_days(make_client, settings):
    client = make_client()
    kept, _ = open_phones(client)
    expired, _ = open_phones(client)
    kept.control.post("/users", profile())
    with Database(settings.db_path).write() as conn:
        conn.execute("UPDATE sessions SET created_at = ?", (now_ms() - sessions.SESSION_LIFETIME - 1,))
    make_client()
    assert by_name(kept, "Nguyên")
    assert expired.control.get("/users").status_code == 401


def test_audit_log_has_no_personal_data(owner, settings):
    user = owner.control.post("/users", profile()).json()
    edit(owner, user, note="Bí mật")
    owner.control.call("DELETE", f"/users/{user['id']}")
    rows = sqlite3.connect(settings.db_path).execute("SELECT detail FROM audit_log").fetchall()
    text = str(rows)
    assert len(rows) == 5  # mở 2 máy, rồi tạo, sửa và xóa người dùng
    for value in ("Nguyên", "0912345678", "example.com", "123456", "Bí mật"):
        assert value not in text.replace(user["id"], "")
