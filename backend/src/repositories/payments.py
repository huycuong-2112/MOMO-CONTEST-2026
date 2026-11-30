from sqlite3 import Connection, Row

from ..db import now_ms


def insert_intent(conn: Connection, **values) -> None:
    conn.execute(
        "INSERT INTO payment_intents (id, session_id, account_id, payee, amount, memo, ref, source, bill_id, person_id,"
        " bank_name, account_number, payee_account_id, created_at)"
        " VALUES (:id, :session_id, :account_id, :payee, :amount, :memo, :ref, :source, :bill_id, :person_id,"
        " :bank_name, :account_number, :payee_account_id, :created_at)",
        {"bill_id": None, "person_id": None, "bank_name": None, "account_number": None,
         "payee_account_id": None, **values, "created_at": now_ms()},
    )


def get_intent(conn: Connection, account_id: str, payment_id: str) -> Row | None:
    return conn.execute("SELECT * FROM payment_intents WHERE id = ? AND account_id = ?", (payment_id, account_id)).fetchone()


def complete_intent(conn: Connection, payment_id: str, transaction_id: str) -> None:
    conn.execute("UPDATE payment_intents SET transaction_id = ? WHERE id = ?", (transaction_id, payment_id))


def get_transaction(conn: Connection, session_id: str, transaction_id: str) -> Row | None:
    return conn.execute("SELECT * FROM transactions WHERE session_id = ? AND id = ?", (session_id, transaction_id)).fetchone()


def insert_transaction(conn: Connection, **values) -> None:
    conn.execute(
        "INSERT INTO transactions (session_id, id, origin, payer_account_id, payee_account_id, amount, content,"
        " bill_id, person_id, outcome, created_at) VALUES (:session_id, :id, :origin, :payer_account_id,"
        " :payee_account_id, :amount, :content, :bill_id, :person_id, :outcome, :created_at)",
        {**values, "created_at": now_ms()},
    )
