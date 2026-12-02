"""Dữ liệu mẫu thật của app, và bản nâng cấp 011 xóa dữ liệu mẫu của Linh."""
import json
import shutil
import sqlite3
from dataclasses import replace

import pytest
from conftest import POWER_QR, dinner, open_phones

from src.config import MIGRATIONS_DIR
from src.db import Database
from src.repositories import bills, debts
from src.repositories.bills import Bill, Share

pytestmark = pytest.mark.real_seed
LINH_QR = {"to": "Linh", "amount": 85_000, "memo": "Tiền cà phê", "ref": "demo-linh"}
COFFEE_QR = {"to": "Linh", "amount": 85_000, "memo": "Cà phê", "ref": "ca-phe:lan"}
TAXI_QR = {"to": "Minh", "amount": 60_000, "memo": "Taxi", "ref": "taxi:lan"}


def test_new_sessions_have_only_the_taxi_sample(owner, payer, settings):
    assert payer.get("/bills/taxi").json() == {
        "id": "taxi", "title": "Taxi", "owner": "Minh", "note": "Tiền xe về nhà", "total": 60_000, "myRole": "payer",
        "people": [{"id": "lan", "name": "Lan", "amount": 60_000, "paid": False, "reminders": 0, "linked": True}]}
    assert [debt["title"] for debt in payer.get("/me/debts").json()] == ["Taxi"]
    assert owner.get("/me/debts").json() == []
    for bill_id in ("ca-phe", "phim"):
        assert payer.get(f"/bills/{bill_id}").json()["code"] == "BILL_NOT_FOUND"
    assert "Linh" not in "\n".join(sqlite3.connect(settings.db_path).iterdump())
    # Ghi nợ lại bill mẫu không tạo khoản thứ hai. Trả xong thì khoản này biến mất.
    assert payer.put("/me/debts/taxi/lan").status_code == 200
    assert payer.confirm(payer.prepare(TAXI_QR).json()["paymentId"]).status_code == 200
    assert payer.get("/me/debts").json() == []


def chat(*texts):
    return {"turns": [{"text": text, "answer": {"kind": "other", "provider": "rules", "reply": "Đã rõ."}} for text in texts]}


def chat_texts(phone):
    return [turn["text"] for turn in phone.get("/agent/chat").json()["turns"]]


def test_upgrade_removes_all_linh_samples_but_never_a_real_user(settings, make_client, tmp_path, monkeypatch):
    old = tmp_path / "old-migrations"
    old.mkdir()
    for file in MIGRATIONS_DIR.glob("*.sql"):
        if file.name < "010":
            shutil.copy(file, old)
    with monkeypatch.context() as patch:
        patch.setattr("src.db.MIGRATIONS_DIR", old)
        client = make_client()
        mai, lan = open_phones(client)
        other_mai, other_lan = open_phones(client)
        linh = other_mai.add_user("Linh")  # người thật, ở phiên khác
        with Database(settings.db_path).write() as conn:
            for session_id, lan_id in conn.execute("SELECT session_id, id FROM accounts WHERE name = 'Lan'").fetchall():
                def share(bill_id, amount, reminders):
                    return Share(bill_id, "lan", "Lan", amount, 0, "open", reminders, lan_id)

                bills.insert(conn, session_id, Bill("ca-phe", "Cà phê", "Linh", "", 170_000, None, None, [
                    share("ca-phe", 85_000, 3), Share("ca-phe", "linh", "Linh", 85_000, 85_000, "paid", 0, None)]))
                bills.insert(conn, session_id, Bill("phim", "Vé xem phim", "Linh", "", 120_000, None, None, [share("phim", 120_000, 1)]))
                debts.insert(conn, lan_id, session_id, "phim", "lan", 1)
                conn.execute("INSERT INTO notifications (session_id, account_id, bill_id, person_id, kind, created_at)"
                             " VALUES (?, ?, 'phim', 'lan', 'reminder', 1)", (session_id, lan_id))
                conn.execute("INSERT INTO reminders (session_id, bill_id, person_id, account_id, created_at)"
                             " VALUES (?, 'phim', 'lan', ?, 1)", (session_id, lan_id))
        for qr in (LINH_QR, COFFEE_QR, POWER_QR):
            assert lan.confirm(lan.prepare(qr).json()["paymentId"]).status_code == 200
        pending = lan.prepare(LINH_QR).json()["paymentId"]
        assert lan.call("PUT", "/agent/chat", json=chat("Tôi nợ Linh", "Bạn linh hoạt ghê", "Số dư")).status_code == 204
        assert mai.call("PUT", "/agent/chat", json=chat("Chào")).status_code == 204
        # Người thật tên Linh có bill, khoản thu và đoạn chat.
        people = [{"id": "linh", "name": "Linh", "amount": 1_000, "paid": True}, {"id": "lan", "name": "Lan", "amount": 1_000}]
        created = linh.create_bill(dinner(owner="Linh", total=2_000, people=people)).json()
        assert other_lan.confirm(other_lan.prepare(created["payments"]["lan"]).json()["paymentId"]).status_code == 200
        assert other_lan.call("PUT", "/agent/chat", json=chat("Linh nợ tôi không?")).status_code == 204

    client = make_client()
    lan, mai, linh, other_lan = (replace(phone, client=client) for phone in (lan, mai, linh, other_lan))
    # Dữ liệu mẫu biến mất ở mọi phiên. Số dư của Lan chỉ còn trừ tiền điện nước.
    for phone in (lan, other_lan):
        assert [debt["title"] for debt in phone.get("/me/debts").json()] == ["Taxi"]
        assert phone.get("/bills/ca-phe").json()["code"] == phone.get("/bills/phim").json()["code"] == "BILL_NOT_FOUND"
        assert phone.get("/me/notifications").json() == []
    assert [row["counterparty"] for row in lan.get("/me/transactions").json()] == ["Điện nước An Bình"]
    assert lan.wallet()["balance"] == 1_250_000 - 428_000
    assert lan.confirm(pending).json()["code"] == "PAYMENT_NOT_FOUND"
    assert lan.prepare(LINH_QR).json()["code"] == lan.prepare(COFFEE_QR).json()["code"] == "RECIPIENT_NOT_FOUND"
    assert chat_texts(lan) == ["Bạn linh hoạt ghê", "Số dư"] and chat_texts(mai) == ["Chào"]
    # Người thật tên Linh và mọi dữ liệu của họ giữ nguyên.
    assert linh.wallet() == {"balance": 1_251_000, "incoming": 0, "outgoing": 0}
    assert [bill["owner"] for bill in linh.get("/me/bills").json()] == ["Linh"]
    assert [row["counterparty"] for row in other_lan.get("/me/transactions").json()] == ["Linh"]
    assert other_lan.wallet()["balance"] == 1_249_000
    assert chat_texts(other_lan) == ["Linh nợ tôi không?"]
    with sqlite3.connect(settings.db_path) as conn:
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        assert conn.execute("SELECT ref FROM demo_payees").fetchall() == [("demo-an-binh",)]
        for table in ("shares", "debts", "reminders", "notifications", "transactions", "payment_intents"):
            assert conn.execute(f"SELECT COUNT(*) FROM {table} WHERE bill_id IN ('ca-phe', 'phim')").fetchone()[0] == 0
        assert json.loads(conn.execute("SELECT turns FROM agent_chats LIMIT 1").fetchone()[0])
