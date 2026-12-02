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


def is_demo_payee(conn: Connection, ref: str, name: str, amount: int, memo: str) -> bool:
    """QR mẫu phải khớp cả mã, tên, số tiền và nội dung."""
    return conn.execute(
        "SELECT 1 FROM demo_payees WHERE ref = ? AND name = ? AND amount = ? AND memo = ?", (ref, name, amount, memo)
    ).fetchone() is not None


def get_transaction(conn: Connection, session_id: str, transaction_id: str) -> Row | None:
    return conn.execute("SELECT * FROM transactions WHERE session_id = ? AND id = ?", (session_id, transaction_id)).fetchone()


def insert_transaction(conn: Connection, **values) -> None:
    conn.execute(
        "INSERT INTO transactions (session_id, id, origin, payer_account_id, payee_account_id, amount, content,"
        " bill_id, person_id, outcome, created_at) VALUES (:session_id, :id, :origin, :payer_account_id,"
        " :payee_account_id, :amount, :content, :bill_id, :person_id, :outcome, :created_at)",
        {**values, "created_at": now_ms()},
    )


def history(conn: Connection, session_id: str, account_id: str, limit: int = 100) -> list[Row]:
    """Kèm nội dung và người nhận từ yêu cầu chuyển, cùng tên người chuyển."""
    return conn.execute(
        """
        SELECT transactions.*, payment_intents.memo, payment_intents.payee, payment_intents.bank_name,
          payment_intents.account_number, payer.name AS payer_name
        FROM transactions
        LEFT JOIN payment_intents ON payment_intents.session_id = transactions.session_id
          AND payment_intents.transaction_id = transactions.id
        LEFT JOIN accounts AS payer ON payer.id = transactions.payer_account_id
        WHERE transactions.session_id = ? AND (transactions.payer_account_id = ? OR transactions.payee_account_id = ?)
        ORDER BY transactions.rowid DESC LIMIT ?
        """, (session_id, account_id, account_id, limit),
    ).fetchall()
