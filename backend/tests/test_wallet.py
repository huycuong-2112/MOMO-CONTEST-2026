import pytest
from conftest import LINH_QR, dinner, open_phones, start
from test_users import by_name, profile


def top_up(phone, amount, key="topup-key-1"):
    return phone.post("/me/top-ups", {"amount": amount}, headers={"Idempotency-Key": key})


def manual(phone, **changes):
    body = {"bankName": "ACB", "accountNumber": "123456", "amount": 100_000, "memo": "Trả tiền", **changes}
    return phone.post("/payments/manual/prepare", body)


# ---- Nạp tiền
def test_top_up_updates_database_once_and_survives_restart(client, owner):
    first, again = top_up(owner, 500_000), top_up(owner, 500_000)
    assert first.json() == again.json()
    assert first.json()["balance"] == owner.wallet()["balance"] == 1_750_000
    mai = by_name(owner, "Mai")
    assert (mai["balance"], mai["initialBalance"]) == (1_750_000, 1_750_000)
    assert top_up(owner, 1).json()["code"] == "IDEMPOTENCY_CONFLICT"
    assert top_up(owner, 1, "topup-key-2").json()["balance"] == 1_750_001
    again, _ = start(client, owner.session)
    assert again.wallet()["balance"] == 1_750_001
    assert again.get("/me/transactions").json() == []


def test_same_top_up_key_on_two_phones_is_independent(owner, payer):
    assert top_up(owner, 1000).json()["balance"] == top_up(payer, 1000).json()["balance"] == 1_251_000


@pytest.mark.parametrize("amount", [0, -1, 1.5, "1000", 10**13])
def test_invalid_top_up_is_rejected(owner, amount):
    assert top_up(owner, amount).json()["field"] == "amount"
    assert owner.wallet()["balance"] == 1_250_000


def test_top_up_cannot_pass_the_limit_and_needs_a_key(owner):
    assert top_up(owner, 10**12).json()["code"] == "BALANCE_LIMIT"
    assert owner.post("/me/top-ups", {"amount": 1000}).status_code == 422
    assert (owner.wallet()["balance"], owner.get("/me/transactions").json()) == (1_250_000, [])


# ---- Nhận tiền
def test_own_qr_can_be_scanned_by_another_phone(owner):
    assert owner.post("/me/qr", {}).json()["code"] == "BANK_REQUIRED"
    owner.control.post("/users", profile())
    nguyen = owner.open("Nguyên")
    qr = nguyen.post("/me/qr", {"amount": 50_000, "memo": "Cà phê"}).json()
    assert (qr["bankName"], qr["accountNumber"], qr["amount"], qr["memo"]) == ("ACB", "123456", 50_000, "Ca phe")
    assert nguyen.post("/payments/qr/inspect", {"payload": qr["payload"]}).json()["isSelf"] is True
    prepared = owner.post("/payments/external/prepare", {"payload": qr["payload"]}).json()
    assert (prepared["to"], prepared["recipientMatched"]) == ("Nguyên", True)
    owner.confirm(prepared["paymentId"])
    assert (owner.wallet()["balance"], nguyen.wallet()["balance"]) == (1_200_000, 2_050_000)


# ---- Chuyển tiền nhập tay
def test_manual_transfer_finds_recipient_and_moves_money_once(owner):
    owner.control.post("/users", profile())
    prepared = manual(owner, bankName="acb", accountNumber="123 456").json()
    assert (prepared["to"], prepared["bankName"], prepared["accountNumber"]) == ("Nguyên", "ACB", "123456")
    assert (prepared["recipientMatched"], prepared["recipientVerified"]) == (True, False)
    assert owner.wallet()["balance"] == 1_250_000  # chưa xác nhận thì chưa trừ tiền
    assert owner.confirm(prepared["paymentId"]).json() == owner.confirm(prepared["paymentId"]).json()
    nguyen = owner.open("Nguyên")
    assert (owner.wallet()["balance"], nguyen.wallet()["balance"]) == (1_150_000, 2_100_000)
    assert manual(nguyen).json()["code"] == "SELF_TRANSFER"


def test_manual_transfer_needs_both_bank_and_number_to_match(owner):
    owner.control.post("/users", profile())
    for changes in ({"bankName": "BIDV"}, {"accountNumber": "654321"}):
        assert manual(owner, **changes).json()["code"] == "RECIPIENT_NOT_FOUND"
    assert owner.wallet()["balance"] == 1_250_000


def test_manual_recipient_is_checked_again_and_stays_in_the_session(client, owner):
    user = owner.control.post("/users", profile()).json()
    stranger, _ = open_phones(client)
    assert manual(stranger).json()["code"] == "RECIPIENT_NOT_FOUND"
    prepared = manual(owner).json()
    owner.control.call("DELETE", f"/users/{user['id']}")
    assert owner.confirm(prepared["paymentId"]).json()["code"] == "RECIPIENT_CHANGED"
    assert owner.wallet()["balance"] == 1_250_000


@pytest.mark.parametrize(("changes", "field"), [
    ({"bankName": "Ngân hàng lạ"}, "bankName"), ({"accountNumber": "12-34"}, "accountNumber"),
    ({"accountNumber": "1"}, "accountNumber"), ({"amount": 0}, "amount"),
])
def test_invalid_manual_transfer_names_the_field(owner, changes, field):
    response = manual(owner, **changes)
    assert (response.status_code, response.json()["field"]) == (422, field)


def test_manual_transfer_cannot_exceed_balance(owner):
    owner.control.post("/users", profile())
    prepared = manual(owner, amount=1_250_001).json()
    assert owner.confirm(prepared["paymentId"]).json()["code"] == "INSUFFICIENT_BALANCE"


# ---- Lịch sử
def test_history_shows_both_sides_newest_first(owner, payer):
    assert owner.get("/me/transactions").json() == []
    owner.control.post("/users", profile())
    nguyen = owner.open("Nguyên")
    top_up(owner, 500_000)
    owner.confirm(manual(owner).json()["paymentId"])
    owner.confirm(owner.prepare(LINH_QR).json()["paymentId"])
    rows = owner.get("/me/transactions").json()
    assert all(row.pop("id") and row.pop("createdAt") for row in rows)
    assert rows == [
        {"direction": "out", "amount": 85_000, "title": "Tiền cà phê", "counterparty": "Linh"},
        {"direction": "out", "amount": 100_000, "title": "Trả tiền", "counterparty": "Nguyên", "bank": "ACB · 123456"},
        {"direction": "in", "amount": 500_000, "title": "Nạp tiền"},
    ]
    received = nguyen.get("/me/transactions").json()
    assert [(row["direction"], row["title"], row["counterparty"]) for row in received] == [("in", "Trả tiền", "Mai")]
    assert "bank" not in received[0]
    assert payer.get("/me/transactions").json() == []


def test_history_includes_bill_payments(owner, payer):
    result = owner.create_bill(dinner()).json()
    payer.confirm(payer.prepare(result["payments"]["lan"]).json()["paymentId"])
    assert [(row["direction"], row["title"], row["counterparty"]) for row in owner.get("/me/transactions").json()] == [("in", "Ăn tối", "Lan")]
    assert [(row["direction"], row["title"], row["counterparty"]) for row in payer.get("/me/transactions").json()] == [("out", "Ăn tối", "Mai")]


def test_wallet_tools_need_a_phone_token(owner):
    for path, body in (("/me/qr", {}), ("/payments/manual/prepare", {"bankName": "ACB", "accountNumber": "123456", "amount": 1})):
        assert owner.control.post(path, body).status_code == 401
    assert owner.control.get("/me/transactions").status_code == 401
