import sqlite3

import pytest
from conftest import open_phones, start
from test_users import by_name, edit, profile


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
