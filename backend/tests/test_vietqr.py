import sqlite3

import pytest

from src.services.vietqr import Transfer, Unsupported, crc16, read


def field(tag, value, as_bytes=False):
    return f"{tag}{len(value.encode() if as_bytes else value):02d}{value}"


def make_qr(bank="970436", number="0000123456789", service="QRIBFTTA", amount=None, memo=None, name=None,
            currency="704", napas="A000000727", as_bytes=False):
    """QR giả, chỉ dùng để test."""
    def f(tag, value):
        return field(tag, value, as_bytes)

    target = f("00", bank) + f("01", number)
    body = f("00", "01") + f("01", "12" if amount else "11")
    body += f("38", f("00", napas) + f("01", target) + f("02", service)) + f("53", currency)
    body += (f("54", str(amount)) if amount is not None else "") + f("58", "VN")
    body += (f("59", name) if name else "") + (f("62", f("08", memo)) if memo else "") + "6304"
    return body + crc16(body.encode())


def test_crc_matches_published_check_value():
    assert crc16(b"123456789") == "29B1"  # giá trị kiểm tra chuẩn của CRC-16/CCITT-FALSE


def test_reads_every_field_and_leaves_missing_ones_empty():
    assert read(make_qr(amount=150_000, memo="Tien an trua", name="NGUYEN VAN A")) == Transfer(
        "970436", "0000123456789", False, 150_000, "Tien an trua", "NGUYEN VAN A")
    qr = read(make_qr(bank="999999"))
    assert (qr.amount, qr.memo, qr.recipient, qr.bank_name) == (None, None, None, "Ngân hàng mã 999999")
    assert read(make_qr(bank="971025")).bank_name == "MoMo"
    assert read(" " + make_qr()[:-4] + make_qr()[-4:].lower() + "\n").account_number == "0000123456789"


@pytest.mark.parametrize("as_bytes", [False, True])
def test_vietnamese_length_in_characters_or_bytes(as_bytes):
    assert read(make_qr(amount=1000, memo="Tiền ăn trưa", as_bytes=as_bytes)).memo == "Tiền ăn trưa"


@pytest.mark.parametrize(("value", "amount"), [("50000", 50_000), ("50000.00", 50_000), ("50000.", 50_000), ("0", None)])
def test_amount_formats(value, amount):
    assert read(make_qr(amount=value)).amount == amount


@pytest.mark.parametrize("value", ["-5", "1e5", "10.5", "abc", "9999999999999", "٥٠"])
def test_bad_amount_is_not_guessed(value):
    assert read(make_qr(amount=value)).label == "QR bị lỗi"


def test_any_changed_character_is_detected():
    payload = make_qr(amount=150_000, memo="Tien an")
    for index, char in enumerate(payload):
        changed = payload[:index] + ("1" if char != "1" else "2") + payload[index + 1:]
        assert isinstance(read(changed), Unsupported), index


def resign(body):
    return body + "6304" + crc16((body + "6304").encode())


@pytest.mark.parametrize("payload", [
    make_qr()[:-1], "000201", "000201" + "é" * 20, resign("000201389901"), resign("000201" + field("53", "704") * 2),
    make_qr(bank="97A436"), make_qr(number="12 34"), make_qr(number=""), make_qr(number="123", service="QRIBFTTC"),
    "000201\ud800" + "63041234",
])
def test_broken_payloads(payload):
    assert read(payload).label == "QR bị lỗi"


@pytest.mark.parametrize(("payload", "label"), [
    ("https://example.com/pay?a=1", "Liên kết"), ("momo://app", "Liên kết"), ("WIFI:T:WPA;S:nha;P:bimat;;", "QR Wi-Fi"),
    ("2|99|0900000000|TEN|email|0|0|1000", "QR MoMo riêng"), ("xin chào", "Nội dung khác"), ("   ", "Nội dung khác"),
    (make_qr(napas="A000000775"), "QR cửa hàng"), (make_qr(service="QRPUSH"), "QR cửa hàng"),
    (resign("000201" + field("26", "abc") + field("53", "704")), "QR cửa hàng"), (make_qr(currency="840"), "QR ngoại tệ"),
])
def test_other_qr_types(payload, label):
    assert read(payload).label == label


# ---- API
def prepare(phone, payload, **body):
    return phone.post("/payments/external/prepare", {"payload": payload, **body})


def test_inspect_returns_details_without_changing_anything(client, payer, settings):
    assert payer.post("/payments/qr/inspect", {"payload": make_qr(amount=150_000, memo="Tien an")}).json() == {
        "kind": "transfer", "label": "Vietcombank · 0000123456789", "bankName": "Vietcombank",
        "accountNumber": "0000123456789", "accountType": "account", "amount": 150_000, "memo": "Tien an"}
    secret = payer.post("/payments/qr/inspect", {"payload": "WIFI:T:WPA;S:nha;P:bimat;;"})
    assert secret.json()["kind"] == "unsupported" and "bimat" not in secret.text
    assert payer.post("/payments/qr/inspect", {"payload": "x" * 4301}).status_code == 422
    assert client.post("/api/v1/payments/qr/inspect", json={"payload": "x"}).status_code == 401
    assert sqlite3.connect(settings.db_path).execute("SELECT COUNT(*) FROM payment_intents").fetchone()[0] == 0


@pytest.fixture
def known(owner):
    """Chủ tài khoản của make_qr() có trong database."""
    owner.control.post("/users", {"name": "Anh Ba", "balance": 0, "bankName": "Vietcombank", "bankAccount": "0000123456789"})
    return owner


def test_external_transfer_is_simulated_once_and_unverified(known, payer, settings):
    prepared = prepare(payer, make_qr(amount=150_000, memo="Tien an")).json()
    expected = {"to": "Anh Ba", "amount": 150_000, "memo": "Tien an", "bankName": "Vietcombank",
                "accountNumber": "0000123456789", "recipientVerified": False, "recipientMatched": True}
    assert {key: prepared[key] for key in expected} == expected
    assert payer.wallet()["balance"] == 1_250_000
    first, again = payer.confirm(prepared["paymentId"]).json(), payer.confirm(prepared["paymentId"]).json()
    assert first == again and first["simulated"] is True
    assert {key: first[key] for key in expected} == expected
    assert payer.wallet()["balance"] == 1_100_000
    rows = sqlite3.connect(settings.db_path).execute("SELECT content, outcome FROM transactions").fetchall()
    assert len(rows) == 1 and rows[0][1] == "receipt" and "Vietcombank 0000123456789" in rows[0][0]


def test_missing_values_come_from_user_but_qr_values_are_locked(known, payer):
    assert prepare(payer, make_qr()).json()["code"] == "AMOUNT_REQUIRED"
    assert prepare(payer, make_qr(), amount=0).json()["code"] == "VALIDATION_ERROR"
    open_qr = prepare(payer, make_qr(), amount=20_000, memo="Cà phê").json()
    assert (open_qr["to"], open_qr["amount"], open_qr["memo"]) == ("Anh Ba", 20_000, "Cà phê")
    fixed = make_qr(amount=150_000, memo="Tien an")
    assert prepare(payer, fixed, amount=1_000).json()["code"] == "QR_MISMATCH"
    assert prepare(payer, fixed, memo="Khac").json()["code"] == "QR_MISMATCH"
    assert prepare(payer, fixed, amount=150_000, memo="Tien an").status_code == 200
    assert prepare(payer, "https://example.com").json()["code"] == "QR_UNSUPPORTED"
    assert prepare(payer, make_qr()[:-4] + "0000", amount=1).json()["code"] == "QR_UNSUPPORTED"


def test_card_transfers_are_refused_and_never_store_the_number(payer, settings):
    card = "9704000000001234"  # không lưu số thẻ nên không thể đối chiếu chủ thẻ
    assert prepare(payer, make_qr(number=card, service="QRIBFTTC", amount=10_000)).json()["code"] == "RECIPIENT_NOT_FOUND"
    assert card not in "\n".join(sqlite3.connect(settings.db_path).iterdump())


def test_external_memo_never_settles_a_bill_and_balance_is_checked(known, payer):
    prepared = prepare(payer, make_qr(amount=85_000, memo="ca-phe:lan")).json()
    assert payer.confirm(prepared["paymentId"]).status_code == 200
    assert payer.get("/bills/ca-phe").json()["people"][0]["paid"] is False
    large = prepare(payer, make_qr(), amount=2_000_000).json()
    assert payer.confirm(large["paymentId"]).json()["code"] == "INSUFFICIENT_BALANCE"


def test_external_payment_belongs_to_one_account(known, owner, payer):
    prepared = prepare(payer, make_qr(amount=1_000)).json()
    assert owner.confirm(prepared["paymentId"]).json()["code"] == "PAYMENT_NOT_FOUND"
