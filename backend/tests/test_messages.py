import json
import sqlite3

import pytest
from conftest import COFFEE_QR, open_phones, start
from test_users import by_name, edit, profile

from src.services import vietqr


def send(phone, other, text="Chào bạn", key="message-key-1"):
    user_id = by_name(phone, other)["id"]
    return phone.post(f"/me/conversations/{user_id}/messages", {"text": text}, headers={"Idempotency-Key": key})


def read(phone, other):
    return phone.get(f"/me/conversations/{by_name(phone, other)['id']}/messages").json()


def unread(phone):
    return {row["name"]: row["unread"] for row in phone.control.get("/demo/accounts").json()}


def test_contacts_are_other_users_without_private_details(client, owner):
    owner.control.post("/users", profile())
    contacts = owner.get("/me/contacts").json()
    assert [item["name"] for item in contacts] == ["Lan", "Nguyên"]
    assert all(set(item) == {"id", "name"} for item in contacts)
    assert [item["name"] for item in owner.open("Nguyên").get("/me/contacts").json()] == ["Mai", "Lan"]
    assert [item["name"] for item in open_phones(client)[0].get("/me/contacts").json()] == ["Lan"]


def test_both_people_see_the_same_conversation(owner, payer):
    assert owner.get("/me/conversations").json() == []
    assert send(owner, "Lan", "  Chào Lan  ").status_code == 201
    assert send(payer, "Mai", "Chào Mai", "message-key-2").status_code == 201
    assert [(item["mine"], item["text"]) for item in read(owner, "Lan")] == [(True, "Chào Lan"), (False, "Chào Mai")]
    assert [(item["mine"], item["text"]) for item in read(payer, "Mai")] == [(False, "Chào Lan"), (True, "Chào Mai")]
    row = owner.get("/me/conversations").json()[0]
    assert (row["name"], row["text"], row["mine"], row["unread"]) == ("Lan", "Chào Mai", False, 1)


def test_other_people_cannot_see_the_conversation(client, owner, payer):
    owner.control.post("/users", profile())
    nguyen = owner.open("Nguyên")
    send(owner, "Lan", "Riêng tư")
    assert nguyen.get("/me/conversations").json() == read(nguyen, "Mai") == read(nguyen, "Lan") == []
    stranger, _ = open_phones(client)
    path = f"/me/conversations/{by_name(owner, 'Lan')['id']}"
    assert stranger.get(path + "/messages").json()["code"] == "USER_NOT_FOUND"
    assert stranger.post(path + "/read", {"lastId": 1}).json()["code"] == "USER_NOT_FOUND"
    sent = stranger.post(path + "/messages", {"text": "x"}, headers={"Idempotency-Key": "message-key-9"})
    assert sent.json()["code"] == "USER_NOT_FOUND"
    assert owner.control.get("/me/conversations").status_code == 401


def test_resending_does_not_duplicate(owner, payer):
    first, again = send(owner, "Lan"), send(owner, "Lan")
    assert (first.status_code, again.status_code) == (201, 200)
    assert first.json() == again.json()
    assert send(owner, "Lan", "Nội dung khác").json()["code"] == "IDEMPOTENCY_CONFLICT"
    assert send(payer, "Mai").status_code == 201  # người khác dùng cùng mã vẫn được
    assert len(read(owner, "Lan")) == 2


def test_reading_only_covers_seen_messages_from_that_person(owner, payer):
    owner.control.post("/users", profile())
    nguyen = owner.open("Nguyên")
    first = send(owner, "Lan").json()["id"]
    send(owner, "Lan", "Tin sau", "message-key-2")
    send(nguyen, "Lan", "Của Nguyên", "message-key-3")
    assert unread(owner) == {"Mai": 0, "Lan": 3, "Nguyên": 0}
    path = f"/me/conversations/{by_name(payer, 'Mai')['id']}/read"
    assert payer.post(path, {"lastId": first}).status_code == 204
    assert [item["read"] for item in read(payer, "Mai")] == [True, False]
    assert [(item["name"], item["unread"]) for item in payer.get("/me/conversations").json()] == [("Nguyên", 1), ("Mai", 1)]
    owner.post(f"/me/conversations/{by_name(owner, 'Lan')['id']}/read", {"lastId": 10**6})  # người gửi không tự đánh dấu hộ
    assert unread(owner)["Lan"] == 2


@pytest.mark.parametrize("text", ["", "   ", "x" * 1001])
def test_invalid_text_is_rejected(owner, text):
    assert send(owner, "Lan", text).json()["field"] == "text"


def test_cannot_message_self(owner):
    assert send(owner, "Mai").json()["code"] == "SELF_MESSAGE"


def test_only_the_latest_messages_are_returned_in_order(owner, monkeypatch):
    monkeypatch.setattr("src.services.messages.LIMIT", 2)
    for number in range(3):
        send(owner, "Lan", str(number), f"message-key-{number}")
    assert [item["text"] for item in read(owner, "Lan")] == ["1", "2"]


def test_messages_follow_renames_deletes_and_restarts(client, owner, settings):
    user = owner.control.post("/users", profile()).json()
    send(owner, "Nguyên", "Bí mật")
    edit(owner, user, name="Cường")
    assert owner.get("/me/conversations").json()[0]["name"] == "Cường"
    conn = sqlite3.connect(settings.db_path)
    assert "Bí mật" not in str(conn.execute("SELECT * FROM audit_log").fetchall())
    again, _ = start(client, owner.session)
    assert again.get("/me/conversations").json() == []
    assert owner.control.call("DELETE", f"/users/{user['id']}").status_code == 204
    assert owner.get("/me/conversations").json() == []
    send(owner, "Lan", "Tin cuối", "message-key-2")
    owner.control.call("DELETE", "/demo/session")
    assert conn.execute("SELECT COUNT(*) FROM messages").fetchone()[0] == 0


# ---- Mã QR trong tin nhắn
def send_qr(phone, other, qr, text="", key="message-key-1"):
    user_id = by_name(phone, other)["id"]
    return phone.post(f"/me/conversations/{user_id}/messages", {"text": text, "qr": qr}, headers={"Idempotency-Key": key})


def test_receive_qr_sent_in_chat_can_be_paid_by_the_other_person(owner, payer):
    owner.control.post("/users", profile())
    nguyen = owner.open("Nguyên")
    qr = nguyen.post("/me/qr", {"amount": 85_000}).json()["payload"]
    sent = send_qr(nguyen, "Lan", qr)
    assert sent.status_code == 201
    assert payer.get("/me/conversations").json()[0]["text"] == "Đã gửi mã QR"
    received = read(payer, "Nguyên")[0]
    assert (received["qr"], received["qrLabel"], received["text"]) == (qr, "ACB · 123456 · 85.000 ₫", "")
    prepared = payer.post("/payments/external/prepare", {"payload": received["qr"]}).json()
    assert prepared["to"] == "Nguyên"
    payer.confirm(prepared["paymentId"])
    assert (payer.wallet()["balance"], nguyen.wallet()["balance"]) == (1_165_000, 2_085_000)


def test_bill_qr_is_cleaned_and_text_messages_have_no_qr_fields(owner, payer):
    send_qr(owner, "Lan", json.dumps({**COFFEE_QR, "secret": "x"}), "Phần của bạn")
    send(owner, "Lan", "Chỉ chữ", "message-key-2")
    with_qr, only_text = read(payer, "Mai")
    assert json.loads(with_qr["qr"]) == COFFEE_QR
    assert (with_qr["qrLabel"], with_qr["text"]) == ("Linh · 85.000 ₫", "Phần của bạn")
    assert "qr" not in only_text and "qrLabel" not in only_text


def test_resending_compares_the_qr_too(owner):
    first, second = (vietqr.build("970416", number) for number in ("111111", "222222"))
    assert [send_qr(owner, "Lan", first).status_code for _ in range(2)] == [201, 200]
    assert send_qr(owner, "Lan", second).json()["code"] == "IDEMPOTENCY_CONFLICT"
    assert len(read(owner, "Lan")) == 1


CARD = vietqr.build("970416", "9704160000001234")[:-4].replace("QRIBFTTA", "QRIBFTTC")


@pytest.mark.parametrize("qr", [
    "WIFI:S:nha;P:matkhau;;", "https://example.com", "chữ thường", vietqr.build("970416", "123456")[:-1] + "!",
    CARD + vietqr.crc16(CARD.encode()), json.dumps({"to": "x", "amount": -1, "memo": "", "ref": ""}), "[" * 4000,
], ids=["Wi-Fi", "liên kết", "chữ", "QR hỏng", "số thẻ", "sai số tiền", "JSON lồng sâu"])
def test_only_valid_transfer_qrs_are_stored(owner, settings, qr):
    response = send_qr(owner, "Lan", qr)
    assert (response.status_code, response.json()["code"], response.json()["field"]) == (422, "QR_UNSUPPORTED", "qr")
    assert "matkhau" not in response.text and "9704160000001234" not in response.text
    assert read(owner, "Lan") == []


def test_too_long_or_empty_qr_is_rejected(owner):
    for qr in ("", "x" * 4301):
        assert send_qr(owner, "Lan", qr, "chữ").json()["code"] == "VALIDATION_ERROR"
