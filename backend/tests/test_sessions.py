import sqlite3

from conftest import COFFEE_QR, dinner, open_phones

from src.db import Database, now_ms
from src.services import sessions


def test_token_is_required_and_error_is_flat_json(client):
    for headers in ({}, {"Authorization": "Bearer sai"}, {"Authorization": "Basic abc"}):
        response = client.get("/api/v1/me/wallet", headers=headers)
        assert response.status_code == 401
        assert set(response.json()) == {"code", "message"}
        assert response.json()["code"] == "SESSION_REQUIRED"


def test_database_keeps_only_token_hashes(owner, settings):
    dump = "\n".join(sqlite3.connect(settings.db_path).iterdump())
    assert owner.token not in dump


def test_sessions_are_isolated(client, owner, payer):
    bill = owner.create_bill(dinner()).json()["bill"]
    other_owner, other_payer = open_phones(client)
    assert other_payer.get(f"/bills/{bill['id']}").json()["code"] == "BILL_NOT_FOUND"
    assert other_owner.get("/me/bills").json() == []
    prepared = payer.prepare(COFFEE_QR).json()
    assert other_payer.confirm(prepared["paymentId"]).json()["code"] == "PAYMENT_NOT_FOUND"
    assert owner.confirm(prepared["paymentId"]).json()["code"] == "PAYMENT_NOT_FOUND"
    payer.confirm(prepared["paymentId"])
    assert other_payer.get("/bills/ca-phe").json()["people"][0]["paid"] is False


def test_delete_session_removes_all_of_its_data_only(client, owner, payer, settings):
    other_owner, _ = open_phones(client)
    owner.create_bill(dinner())
    payer.put("/me/debts/ca-phe/lan")
    payer.confirm(payer.prepare(COFFEE_QR).json()["paymentId"])
    owner.post("/simulator/incoming", {"txnId": "t1", "amount": 1000, "content": "x"})
    assert owner.control.call("DELETE", "/demo/session").status_code == 204
    assert payer.get("/me/wallet").status_code == 401
    assert payer.put("/me/debts/ca-phe/lan").status_code == 401
    assert other_owner.get("/me/wallet").status_code == 200
    conn = sqlite3.connect(settings.db_path)
    for table in ("transactions", "payment_intents", "idempotency_keys"):
        assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0
    for table in ("sessions", "session_tokens"):  # chỉ còn phiên kia
        assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 1
    assert conn.execute("SELECT COUNT(DISTINCT session_id) FROM audit_log").fetchone()[0] == 1


def test_expired_sessions_are_removed_and_data_survives_restart(make_client, settings):
    old_owner, _ = open_phones(make_client())
    db = Database(settings.db_path)
    with db.write() as conn:
        conn.execute("UPDATE sessions SET created_at = ?", (now_ms() - sessions.SESSION_LIFETIME - 1,))
    restarted = make_client()  # khởi động lại: migration chạy lần nữa và dọn phiên cũ
    assert old_owner.get("/me/wallet").status_code == 401
    owner, _ = open_phones(restarted)
    bill = owner.create_bill(dinner()).json()["bill"]
    owner.client = make_client()
    assert owner.get(f"/bills/{bill['id']}").json() == bill


def test_failed_transaction_is_rolled_back(client, owner, settings):
    db = Database(settings.db_path)
    try:
        with db.write() as conn:
            conn.execute("UPDATE accounts SET balance = 0")
            raise RuntimeError("lỗi giữa chừng")
    except RuntimeError:
        pass
    assert owner.wallet()["balance"] == 1_250_000


def test_database_error_returns_503(client, owner, monkeypatch):
    def broken(*_):
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr("src.services.wallet.summarize", broken)
    response = owner.get("/me/wallet")
    assert (response.status_code, response.json()["code"]) == (503, "SERVICE_UNAVAILABLE")
    assert "locked" not in response.text
