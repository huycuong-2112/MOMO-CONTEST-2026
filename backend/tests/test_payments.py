import shutil
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace

import pytest
from conftest import COFFEE_QR, POWER_QR, dinner, open_phones
from test_users import profile

from src.config import MIGRATIONS_DIR
from src.services import vietqr
from src.services.payments import is_negated
from src.textutil import find_amounts


@pytest.mark.parametrize(("text", "amounts"), [
    ("Chuyển 85.000 ₫ cho Linh theo QR.", [85_000]), ("85k", [85_000]), ("85 000 đồng", [85_000]),
    ("85.000đ", [85_000]),
    ("Cường 1 200k", [200_000]), ("Cường 1 200.000đ", [200_000]), ("cường 1 200 nghìn", [200_000]), ("1 200 000 đồng", [1_200_000]),
    ("1.200k", [1_200_000]), ("An 1 1,5 triệu", [1_500_000]), ("1,5 triệu", [1_500_000]), ("1.250 nghìn", [1_250_000]), ("2tr5", [2_500_000]),
    ("2 triệu 5 cho Lan", [2_500_000]), ("1 triệu 200 nghìn", [1_200_000]), ("1 triệu rưỡi", [1_500_000]),
    ("100k, không phải 90 nghìn", [100_000, 90_000]), ("chia 2 triệu 3 người", [2_000_000]),
    ("3 người tháng 11", []), ("20 trang", []),
])
def test_amounts_in_text(text, amounts):
    assert find_amounts(text) == amounts


@pytest.mark.parametrize(("text", "expected"), [
    ("Không chuyển", True), ("Đừng trả nhé", True), ("chưa muốn chuyển tiền", True), ("khong can chuyen", True),
    ("Đúng chuyển cho Linh", False), ("Dùng chuyển khoản", False), ("Chuyển cho Linh", False),
])
def test_negation(text, expected):
    assert is_negated(text) is expected


@pytest.mark.parametrize(("qr", "source"), [(COFFEE_QR, "messages"), (POWER_QR, "utilities")])
def test_sample_qr_changes_money_only_after_confirm(payer, qr, source):
    response = payer.prepare(qr, f"Chuyển {qr['amount'] // 1000}k theo QR", source)
    assert response.status_code == 200
    prepared = response.json()
    assert {key: prepared[key] for key in qr} == qr
    assert payer.wallet()["balance"] == 1_250_000
    receipt = payer.confirm(prepared["paymentId"]).json()
    assert receipt["simulated"] is True and receipt["transactionId"]
    assert {key: receipt[key] for key in qr} == qr
    assert payer.wallet()["balance"] == 1_250_000 - qr["amount"]


@pytest.mark.parametrize(("text", "code"), [
    ("Xin chào", "INTENT_UNCLEAR"), ("Không chuyển 85k", "INTENT_UNCLEAR"), ("Chưa trả đâu", "INTENT_UNCLEAR"),
    ("Chuyển 90k", "AMOUNT_MISMATCH"), ("Chuyển 85k à không 90k", "AMOUNT_MISMATCH"), ("Trả 1 triệu", "AMOUNT_MISMATCH"),
])
def test_unclear_or_mismatched_request(payer, text, code):
    response = payer.prepare(COFFEE_QR, text, "messages")
    assert (response.status_code, response.json()["code"]) == (422, code)


@pytest.mark.parametrize(("field", "value"), [("to", "Kẻ gian"), ("amount", 1_000), ("memo", "Khác")])
def test_changed_bill_qr_is_blocked(payer, field, value):
    response = payer.prepare({**COFFEE_QR, field: value})
    assert (response.status_code, response.json()["code"], response.json()["field"]) == (409, "QR_MISMATCH", f"qr.{field}")


def test_paid_or_missing_share_is_rejected(payer):
    assert payer.prepare({**COFFEE_QR, "ref": "ca-phe:linh"}).json()["code"] == "SHARE_CLOSED"
    assert payer.prepare({**COFFEE_QR, "ref": "ca-phe:ai-do"}).json()["code"] == "SHARE_NOT_FOUND"


def test_payment_updates_share_wallets_and_debts_once(owner, payer):
    result = owner.create_bill(dinner()).json()
    bill_id = result["bill"]["id"]
    payer.put(f"/me/debts/{bill_id}/lan")
    payment_id = payer.prepare(result["payments"]["lan"]).json()["paymentId"]
    first, again = payer.confirm(payment_id), payer.confirm(payment_id)
    assert first.status_code == again.status_code == 200
    assert first.json() == again.json()
    assert payer.wallet() == {"balance": 1_130_000, "incoming": 0, "outgoing": 180_000}
    assert owner.wallet() == {"balance": 1_370_000, "incoming": 120_000, "outgoing": 0}
    assert owner.get(f"/bills/{bill_id}").json()["people"][1] == {
        "id": "lan", "name": "Lan", "amount": 120_000, "paid": True, "reminders": 0, "linked": True}
    assert all(debt["billId"] != bill_id for debt in payer.get("/me/debts").json())
    assert payer.put(f"/me/debts/{bill_id}/lan").json()["code"] == "SHARE_CLOSED"
    assert owner.post(f"/bills/{bill_id}/shares/lan/reminders").json()["code"] == "SHARE_CLOSED"


def test_paying_for_someone_else_is_allowed(payer):
    prepared = payer.prepare({**COFFEE_QR, "ref": "ca-phe:minh"}).json()
    assert payer.confirm(prepared["paymentId"]).status_code == 200


def test_sample_debt_disappears_when_paid(payer):
    qr = {"to": "Linh", "amount": 120_000, "memo": "Vé xem phim", "ref": "phim:lan"}
    payer.confirm(payer.prepare(qr).json()["paymentId"])
    assert [debt["billId"] for debt in payer.get("/me/debts").json()] == ["taxi"]


def test_insufficient_balance_changes_nothing(payer):
    for _ in range(2):
        payer.confirm(payer.prepare(POWER_QR).json()["paymentId"])
    prepared = payer.prepare(POWER_QR).json()
    response = payer.confirm(prepared["paymentId"])
    assert (response.status_code, response.json()["code"]) == (409, "INSUFFICIENT_BALANCE")
    assert payer.wallet()["balance"] == 1_250_000 - 2 * 428_000


def _parallel(calls):
    with ThreadPoolExecutor(len(calls)) as pool:
        return [future.result() for future in [pool.submit(call) for call in calls]]


def test_concurrent_confirmations_of_one_payment_charge_once(payer, settings):
    payment_id = payer.prepare(COFFEE_QR).json()["paymentId"]
    responses = _parallel([lambda: payer.confirm(payment_id)] * 8)
    assert {response.status_code for response in responses} == {200}
    assert len({response.json()["transactionId"] for response in responses}) == 1
    assert payer.wallet()["balance"] == 1_165_000
    assert sqlite3.connect(settings.db_path).execute("SELECT COUNT(*) FROM transactions").fetchone()[0] == 1


def test_two_phones_paying_one_share_only_one_succeeds(owner, payer):
    ids = [(phone, phone.prepare(COFFEE_QR).json()["paymentId"]) for phone in (owner, payer)]
    responses = _parallel([lambda phone=phone, pid=pid: phone.confirm(pid) for phone, pid in ids])
    assert sorted(response.status_code for response in responses) == [200, 409]
    assert owner.wallet()["balance"] + payer.wallet()["balance"] == 2_500_000 - 85_000


# ---- Đối soát tiền về
def _incoming(phone, txn_id, amount, content):
    return phone.post("/simulator/incoming", {"txnId": txn_id, "amount": amount, "content": content})


def test_partial_then_full_payment_and_duplicate_transaction(owner, payer):
    result = owner.create_bill(dinner()).json()
    ref = result["payments"]["lan"]["ref"]
    bill_id = result["bill"]["id"]
    payer.put(f"/me/debts/{bill_id}/lan")
    stale = payer.prepare(result["payments"]["lan"]).json()["paymentId"]

    first = _incoming(owner, "bank-1", 50_000, f"Lan tra {ref}").json()
    assert (first["outcome"], first["duplicate"], first["simulated"]) == ("partial", False, True)
    again = _incoming(owner, "bank-1", 50_000, f"Lan tra {ref}").json()
    assert (again["outcome"], again["duplicate"]) == ("partial", True)
    person = owner.get(f"/bills/{bill_id}").json()["people"][1]
    assert (person["paid"], person["status"], person["paidAmount"]) == (False, "partial", 50_000)
    debt = next(item for item in payer.get("/me/debts").json() if item["billId"] == bill_id)
    assert debt["amount"] == 70_000
    assert owner.wallet()["incoming"] == 190_000
    assert owner.wallet()["balance"] == 1_300_000

    # Thẻ xác nhận và QR cũ không còn đúng số tiền.
    assert payer.confirm(stale).json()["code"] == "AMOUNT_MISMATCH"
    assert payer.prepare(result["payments"]["lan"]).json()["code"] == "QR_MISMATCH"

    conflict = _incoming(owner, "bank-1", 60_000, f"Lan tra {ref}")
    assert (conflict.status_code, conflict.json()["code"]) == (409, "IDEMPOTENCY_CONFLICT")
    assert _incoming(owner, "bank-2", 70_000, ref).json()["outcome"] == "matched"
    assert _incoming(owner, "bank-3", 10_000, ref).json()["outcome"] == "surplus"
    assert owner.get(f"/bills/{bill_id}").json()["people"][1]["paid"] is True
    assert "status" not in owner.get(f"/bills/{bill_id}").json()["people"][1]


def test_overpaid_and_unmatched_transactions(owner, payer):
    result = owner.create_bill(dinner()).json()
    refs = {person: payment["ref"] for person, payment in result["payments"].items()}
    assert _incoming(owner, "a", 130_000, refs["lan"]).json()["outcome"] == "overpaid"
    person = owner.get(f"/bills/{result['bill']['id']}").json()["people"][1]
    assert (person["paid"], person["status"], person["paidAmount"]) == (True, "overpaid", 130_000)
    assert owner.wallet()["incoming"] == 120_000
    assert _incoming(owner, "b", 1_000, "không có mã").json()["outcome"] == "unmatched"
    assert _incoming(owner, "c", 1_000, "ca-phe:lan").json()["outcome"] == "unmatched"  # bill của người khác
    assert _incoming(owner, "d", 1_000, " ".join(refs.values())).json()["outcome"] == "unmatched"
    assert _incoming(payer, "e", 120_000, refs["minh"]).json()["outcome"] == "unmatched"
    assert owner.get(f"/bills/{result['bill']['id']}").json()["people"][2]["paid"] is False


# ---- Nói với Agent để chuyển theo VietQR trên màn hình
def by_voice(phone, request, amount=None, number="123456"):
    return phone.post("/payments/external/prepare", {"payload": vietqr.build("970416", number, amount), "request": request})


def test_voice_transfer_by_vietqr_reads_amount_and_finds_recipient(owner):
    owner.control.post("/users", profile())
    prepared = by_voice(owner, "Chuyển tiền theo QR", 20_000).json()
    assert (prepared["to"], prepared["amount"], prepared["recipientMatched"], prepared["provider"]) == ("Nguyên", 20_000, True, "rules")
    assert by_voice(owner, "Chuyển 50k cho bạn mình").json()["amount"] == 50_000
    assert owner.wallet()["balance"] == 1_250_000  # chưa xác nhận


@pytest.mark.parametrize(("request_text", "amount", "code"), [
    ("chào", 20_000, "INTENT_UNCLEAR"), ("Đừng chuyển 20k", 20_000, "INTENT_UNCLEAR"), ("Chuyển 30k", 20_000, "AMOUNT_MISMATCH"),
    ("Chuyển tiền", None, "AMOUNT_REQUIRED"), ("Chuyển 30k à nhầm chuyển 40k", None, "AMOUNT_MISMATCH"),
    ("Chuyển tiền. thôi không chuyển 50k nữa", None, "INTENT_UNCLEAR"),
])
def test_voice_transfer_by_vietqr_keeps_every_check(owner, request_text, amount, code):
    owner.control.post("/users", profile())
    assert by_voice(owner, request_text, amount).json()["code"] == code


def test_voice_transfer_ignores_form_amount_and_rejects_own_account(owner):
    owner.control.post("/users", profile())
    body = {"payload": vietqr.build("970416", "123456"), "request": "Chuyển tiền", "amount": 999_000}
    assert owner.post("/payments/external/prepare", body).json()["code"] == "AMOUNT_REQUIRED"
    assert by_voice(owner.open("Nguyên"), "Chuyển tiền", 20_000).json()["code"] == "SELF_TRANSFER"


def test_request_check_only_accepts_transfer_requests(owner):
    assert owner.post("/payments/request/check", {"request": "Chuyển tiền"}).status_code == 204
    for text in ("chào", "đừng chuyển"):
        assert owner.post("/payments/request/check", {"request": text}).json()["code"] == "INTENT_UNCLEAR"


@pytest.mark.parametrize("changes", [
    {"to": "Người lạ"}, {"amount": 427_000}, {"memo": "Khác"}, {"ref": "demo-khac"}, {"ref": "khong-co:lan"},
])
def test_home_made_app_qr_cannot_pretend_to_be_a_sample_payee(payer, changes):
    assert payer.prepare({**POWER_QR, **changes}, "Chuyển tiền").json()["code"] == "RECIPIENT_NOT_FOUND"
    assert payer.prepare(POWER_QR, "Chuyển tiền").status_code == 200


def test_owner_cannot_pay_or_save_their_own_bill(owner, payer, settings):
    """Mai tự trả phần của Lan thì phần đó không được đánh dấu đã trả."""
    created = owner.create_bill(dinner()).json()
    bill_id, qr = created["bill"]["id"], created["payments"]["lan"]
    blocked = owner.prepare(qr)
    assert (blocked.status_code, blocked.json()["code"]) == (409, "SELF_TRANSFER")
    assert owner.put(f"/me/debts/{bill_id}/lan").json()["code"] == "SHARE_NOT_ALLOWED"
    # Thẻ được tạo trước khi có quy tắc này cũng không xác nhận được.
    old = payer.prepare(qr).json()["paymentId"]
    with sqlite3.connect(settings.db_path) as conn:
        conn.execute("UPDATE payment_intents SET account_id = (SELECT created_by FROM bills WHERE id = ?) WHERE id = ?", (bill_id, old))
    assert owner.confirm(old).json()["code"] == "SELF_TRANSFER"
    assert owner.get(f"/bills/{bill_id}").json()["people"][1]["paid"] is False
    assert owner.wallet()["balance"] == 1_250_000 and owner.get("/me/transactions").json() == []
    assert payer.confirm(payer.prepare(qr).json()["paymentId"]).status_code == 200  # người khác vẫn trả được


def test_wrong_amount_explains_both_amounts(payer):
    message = payer.prepare({**COFFEE_QR}, "Trả 200k").json()["message"]
    assert "QR ghi 85.000 ₫" in message and "chuyển 200.000 ₫" in message and "chưa tạo giao dịch" in message


def test_bill_card_says_whose_share_is_being_paid(owner):
    """Hùng mở phần của Lan: thẻ phải cho biết đây là trả giúp."""
    people = [{"id": name, "name": label, "amount": 120_000, "paid": label == "Mai"}
              for name, label in (("mai", "Mai"), ("lan", "Lan"), ("hung", "Hùng"))]
    created = owner.create_bill(dinner(people=people)).json()
    bill_id, qrs = created["bill"]["id"], created["payments"]
    hung, huong = owner.add_user("Hùng"), owner.add_user("Hương")

    def card(phone, person):
        prepared = phone.prepare(qrs[person]).json()
        return prepared["shareOf"], prepared.get("helping")

    assert card(hung, "lan") == ("Lan", True)
    assert card(hung, "hung") == ("Hùng", None)  # đúng tên, chưa ghi nợ
    assert card(huong, "lan") == ("Lan", True)
    assert huong.put(f"/me/debts/{bill_id}/lan").status_code == 201
    assert card(huong, "lan") == ("Hương", None)  # đã nhận phần này
    assert card(hung, "lan") == ("Hương", True)
    assert "shareOf" not in hung.prepare(POWER_QR).json()


def test_upgrade_removes_only_the_linh_payee_and_keeps_old_transfers(settings, make_client, tmp_path, monkeypatch):
    """Database đang dùng: có một giao dịch cũ tới Linh và một thẻ chưa xác nhận."""
    linh = {"to": "Linh", "amount": 85_000, "memo": "Tiền cà phê", "ref": "demo-linh"}
    old = tmp_path / "old-migrations"
    old.mkdir()
    for file in MIGRATIONS_DIR.glob("*.sql"):
        if file.name < "010":
            shutil.copy(file, old)
    with monkeypatch.context() as patch:
        patch.setattr("src.db.MIGRATIONS_DIR", old)
        _, lan = open_phones(make_client())
        lan.confirm(lan.prepare(linh).json()["paymentId"])
        pending = lan.prepare(linh).json()["paymentId"]
    upgraded = replace(lan, client=make_client())
    assert upgraded.prepare(linh).json()["code"] == "RECIPIENT_NOT_FOUND"
    assert upgraded.confirm(pending).json()["code"] == "RECIPIENT_NOT_FOUND"
    assert upgraded.wallet()["balance"] == 1_165_000
    assert [(item["title"], item["counterparty"]) for item in upgraded.get("/me/transactions").json()] == [("Tiền cà phê", "Linh")]
    with sqlite3.connect(settings.db_path) as conn:
        assert conn.execute("SELECT ref FROM demo_payees").fetchall() == [("demo-an-binh",)]
    # Bill mẫu của Linh và QR điện nước vẫn dùng được.
    assert upgraded.prepare(COFFEE_QR).status_code == upgraded.prepare(POWER_QR).status_code == 200
