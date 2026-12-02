import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor

import pytest
from conftest import Phone, open_phones, start
from test_users import by_name, edit, profile
from test_vietqr import make_qr

from src.db import Database
from src.services import vietqr


def inspect(phone, payload):
    return phone.post("/payments/qr/inspect", {"payload": payload}).json()


def prepare(phone, payload, **body):
    return phone.post("/payments/external/prepare", {"payload": payload, **body})


def user_qr(owner, name, **body):
    return owner.control.post(f"/users/{by_name(owner, name)['id']}/qr", body)


@pytest.fixture
def filled(owner):
    owner.control.post("/users/samples")
    return owner


@pytest.mark.parametrize(("name", "code"), [
    ("VCB", "970436"), ("vietcombank", "970436"), ("MB", "970422"), ("MBBank", "970422"), ("ACB Bank", "970416"),
    ("Techcombank", "970407"), ("momo", "971025"), ("Ngân hàng lạ", None), ("Viet", None), ("", None),
])
def test_bank_names_are_matched_exactly(name, code):
    assert vietqr.find_bin(name) == code


def test_every_bank_name_resolves_to_its_own_code():
    for code, name in vietqr.BANKS.items():
        assert vietqr.find_bin(name) == code
        assert vietqr.canonical_bank(name.upper()) == name


def test_built_qr_is_read_back():
    for amount, memo in ((None, ""), (150_000, "Tien an")):
        qr = vietqr.read(vietqr.build("970407", "DEMO000003", amount, memo))
        assert (qr.bank_name, qr.account_number, qr.amount, qr.memo) == ("Techcombank", "DEMO000003", amount, memo or None)
    assert vietqr.clean_memo("  Tiền Ăn & nước: Đức 🎉 ") == "Tien An nuoc Duc"


# ---- Đọc QR ra tên và số tài khoản
def test_any_phone_reads_name_and_account_from_database(filled, payer):
    qr = user_qr(filled, "Hùng", amount=150_000, memo="Tiền ăn").json()
    assert {key: qr[key] for key in ("bankName", "accountNumber", "amount", "memo", "isSample")} == {
        "bankName": "Techcombank", "accountNumber": "DEMO000003", "amount": 150_000, "memo": "Tien an", "isSample": True}
    info = inspect(payer, qr["payload"])
    assert (info["matchedName"], info["accountNumber"], info["bankName"]) == ("Hùng", "DEMO000003", "Techcombank")
    assert "isSelf" not in info and "nameDiffers" not in info
    for private in ("0900000003", "hung@example.com", "2500000", "Dữ liệu mẫu"):
        assert private not in json.dumps(info, ensure_ascii=False)


def test_bank_and_account_must_both_match(filled, client):
    payload = make_qr(bank="970407", number="DEMO000003")
    assert inspect(filled, make_qr(bank="970407", number="demo000003"))["matchedName"] == "Hùng"
    for other in (make_qr(bank="970436", number="DEMO000003"), make_qr(bank="970407", number="DEMO000004")):
        assert "matchedName" not in inspect(filled, other)
    stranger, _ = open_phones(client)
    assert "matchedName" not in inspect(stranger, payload)  # phiên khác không thấy


def test_card_numbers_are_never_matched(owner):
    owner.control.post("/users", profile(bankName="Vietcombank", bankAccount="9704000000001234"))
    assert inspect(owner, make_qr(number="9704000000001234"))["matchedName"] == "Nguyên"
    assert "matchedName" not in inspect(owner, make_qr(number="9704000000001234", service="QRIBFTTC"))


def test_aliases_are_saved_as_one_bank_and_old_ambiguous_rows_match_nobody(owner, settings):
    user = owner.control.post("/users", profile(bankName="vcb")).json()
    assert user["bankName"] == "Vietcombank"
    duplicate = owner.control.post("/users", {"name": "Khác", "balance": 0, "bankName": "Vietcombank", "bankAccount": "123456"})
    assert duplicate.json()["code"] == "USER_DUPLICATE"
    other = owner.control.post("/users", {"name": "Khác", "balance": 0}).json()
    with sqlite3.connect(settings.db_path) as conn:  # dữ liệu cũ, lưu trước khi app chuẩn hóa tên ngân hàng
        conn.execute("UPDATE accounts SET bank_name = 'VCB', bank_account = '123456' WHERE id = ?", (other["id"],))
    assert "matchedName" not in inspect(owner, make_qr(number="123456"))


def test_different_name_in_qr_is_reported(filled):
    def info(name):
        return inspect(filled, make_qr(bank="970407", number="DEMO000003", name=name))

    assert "nameDiffers" not in info("HUNG")
    assert (info("KE GIAN")["nameDiffers"], info("KE GIAN")["matchedName"], info("KE GIAN")["recipient"]) == (
        True, "Hùng", "KE GIAN")


# ---- Chuyển tiền mô phỏng
def test_transfer_credits_matched_user_once_and_ignores_typed_name(filled, payer):
    qr = user_qr(filled, "Hùng", amount=150_000).json()
    prepared = prepare(payer, qr["payload"], recipient="Tên giả").json()
    assert (prepared["to"], prepared["recipientMatched"], prepared["recipientVerified"]) == ("Hùng", True, False)
    assert by_name(filled, "Hùng")["balance"] == 2_500_000
    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(lambda _: payer.confirm(prepared["paymentId"]).json(), range(6)))
    assert len({item["transactionId"] for item in results}) == 1
    assert results[0]["recipientMatched"] is True
    assert payer.wallet()["balance"] == 1_100_000
    hung = filled.control.get(f"/users/{by_name(filled, 'Hùng')['id']}").json()
    assert hung["balance"] == 2_650_000
    assert [(item["direction"], item["amount"]) for item in hung["transactions"]] == [("in", 150_000)]


def test_unknown_recipients_are_refused_before_anything_is_stored(filled, payer, settings):
    before = {item["name"]: item["balance"] for item in filled.control.get("/users").json()}
    # Tên ghi trong QR hay do trình duyệt gửi lên không làm người lạ thành người quen.
    for response in (prepare(payer, make_qr(amount=1_000), recipient="Hùng"), prepare(payer, make_qr()),
                     prepare(payer, make_qr(amount=1_000, name="Hung")), prepare(payer, make_qr(amount=1_000), request="Chuyển tiền")):
        assert (response.status_code, response.json()["code"]) == (422, "RECIPIENT_NOT_FOUND")
        assert "Từ chối chuyển tiền" in response.json()["message"]
    assert {item["name"]: item["balance"] for item in filled.control.get("/users").json()} == before
    with sqlite3.connect(settings.db_path) as conn:
        assert conn.execute("SELECT (SELECT COUNT(*) FROM payment_intents) + (SELECT COUNT(*) FROM transactions)").fetchone()[0] == 0


def test_cards_prepared_before_this_rule_cannot_be_confirmed(filled, payer, settings):
    prepared = prepare(payer, user_qr(filled, "Hùng", amount=1_000).json()["payload"]).json()
    with sqlite3.connect(settings.db_path) as conn:
        conn.execute("UPDATE payment_intents SET payee_account_id = NULL, payee = 'Người lạ'")
    assert payer.confirm(prepared["paymentId"]).json()["code"] == "RECIPIENT_NOT_FOUND"
    assert payer.wallet()["balance"] == 1_250_000


def test_cannot_transfer_to_self(filled, payer):
    payload = user_qr(filled, "Lan", amount=1_000).json()["payload"]
    assert inspect(payer, payload)["isSelf"] is True
    assert prepare(payer, payload).json()["code"] == "SELF_TRANSFER"
    assert "isSelf" not in inspect(filled, payload)


@pytest.mark.parametrize("change", ["delete", "rename", "account", "bank", "swap"])
def test_changed_recipient_must_be_read_again(filled, payer, change):
    user = by_name(filled, "Hùng")
    prepared = prepare(payer, user_qr(filled, "Hùng", amount=1_000).json()["payload"]).json()
    if change == "delete":
        filled.control.call("DELETE", f"/users/{user['id']}")
    elif change == "swap":  # số tài khoản được chuyển cho người khác
        edit(filled, user, bankName="", bankAccount="")
        edit(filled, by_name(filled, "Trang"), bankName="Techcombank", bankAccount="DEMO000003")
    else:
        edit(filled, user, **{"rename": {"name": "Khác"}, "account": {"bankAccount": "DEMO999999"},
                              "bank": {"bankName": "ACB"}}[change])
    assert payer.confirm(prepared["paymentId"]).json()["code"] == "RECIPIENT_CHANGED"
    assert payer.wallet()["balance"] == 1_250_000


def test_low_balance_changes_neither_side(filled, payer):
    prepared = prepare(payer, user_qr(filled, "Hùng", amount=9_000_000).json()["payload"]).json()
    assert payer.confirm(prepared["paymentId"]).json()["code"] == "INSUFFICIENT_BALANCE"
    assert (payer.wallet()["balance"], by_name(filled, "Hùng")["balance"]) == (1_250_000, 2_500_000)


# ---- Tạo QR
def test_qr_needs_supported_bank_and_session_token(owner, payer, client):
    assert user_qr(owner, "Mai").json()["code"] == "BANK_REQUIRED"
    owner.control.post("/users", profile(bankName="Ngân hàng lạ"))
    assert user_qr(owner, "Nguyên").json()["code"] == "BANK_UNSUPPORTED"
    edit(owner, by_name(owner, "Nguyên"), bankName="ACB")
    assert user_qr(owner, "Nguyên").json()["isSample"] is False
    assert user_qr(owner, "Nguyên", amount=0).json()["code"] == "VALIDATION_ERROR"
    assert user_qr(owner, "Nguyên", memo="x" * 51).json()["code"] == "VALIDATION_ERROR"
    path = f"/users/{by_name(owner, 'Nguyên')['id']}/qr"
    other, _ = open_phones(client)
    assert payer.post(path, {}).json()["code"] == "SESSION_TOKEN_REQUIRED"
    assert other.control.post(path, {}).json()["code"] == "USER_NOT_FOUND"
    assert "Techcombank" in owner.control.get("/users/banks").json()["banks"]
    assert payer.get("/users/banks").json()["code"] == "SESSION_TOKEN_REQUIRED"


# ---- Thông tin tùy chọn
def test_extra_fields_are_saved_edited_and_kept_after_restart(client, owner):
    extra = [{"label": "Lớp", "value": "A1"}, {"label": "Địa chỉ", "value": "Đà Nẵng"}]
    user = owner.control.post("/users", profile(extra=extra)).json()
    assert user["extra"] == extra
    assert edit(owner, user, extra=extra[:1]).json()["extra"] == extra[:1]
    new_owner, _ = start(client, owner.session)
    assert by_name(new_owner, "Nguyên")["extra"] == extra[:1]
    assert by_name(owner, "Mai")["extra"] == []


@pytest.mark.parametrize("extra", [
    [{"label": "", "value": "x"}], [{"label": "x", "value": " "}], [{"label": "x" * 41, "value": "x"}],
    [{"label": "Lớp", "value": "1"}, {"label": " lớp ", "value": "2"}],
    [{"label": str(index), "value": "x"} for index in range(11)],
])
def test_invalid_extra_fields(owner, extra):
    response = owner.control.post("/users", profile(extra=extra))
    assert (response.status_code, response.json()["code"]) == (422, "VALIDATION_ERROR")
    assert response.json()["field"].startswith("extra")


# ---- Điền dữ liệu mẫu cho người có sẵn
def test_samples_complete_untouched_people_but_not_edited_ones(filled, settings):
    for name in ("Cường", "Quỳnh", "Riêng"):
        filled.control.post("/users", {"name": name, "balance": 1_250_000})
    with Database(settings.db_path).write() as conn:
        # Người do bản cũ tự tạo từ tên trong bill, chưa ai sửa hồ sơ.
        conn.execute("UPDATE accounts SET managed = 0 WHERE name IN ('Cường', 'Quỳnh', 'Riêng')")
    edit(filled, by_name(filled, "Riêng"), note="Đã nhập")
    filled.control.post("/users", {"name": "Trùng", "balance": 0, "phone": "0900000101", "bankName": "ACB", "bankAccount": "DEMO000102"})
    assert filled.control.post("/users/samples").json() == {"created": 0, "updated": 2}
    assert filled.control.post("/users/samples").json() == {"created": 0, "updated": 0}
    cuong, quynh, private = (by_name(filled, name) for name in ("Cường", "Quỳnh", "Riêng"))
    assert (private["phone"], private["bankAccount"], private["note"]) == ("", "", "Đã nhập")
    assert cuong["balance"] == quynh["balance"] == 1_250_000
    rows = filled.control.get("/users").json()
    phones = [row["phone"] for row in rows if row["phone"]]
    banks = [(row["bankName"], row["bankAccount"]) for row in rows if row["bankAccount"]]
    assert len(phones) == len(set(phones)) and len(banks) == len(set(banks))
    for user in (cuong, quynh):
        assert user["bankAccount"].startswith("DEMO") and user["email"].endswith("@example.com")
        assert inspect(filled, user_qr(filled, user["name"]).json()["payload"])["matchedName"] == user["name"]


def test_opened_phone_can_pay_another_database_user(filled):
    trang = by_name(filled, "Trang")
    phone = Phone(filled.client, filled.control.post(f"/demo/accounts/{trang['id']}/tokens").json()["token"])
    prepared = prepare(phone, user_qr(filled, "Bình").json()["payload"], amount=200_000).json()
    phone.confirm(prepared["paymentId"])
    assert (by_name(filled, "Trang")["balance"], by_name(filled, "Bình")["balance"]) == (3_000_000, 1_000_000)
