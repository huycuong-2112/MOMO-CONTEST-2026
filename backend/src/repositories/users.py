from sqlite3 import Connection, Row

from ..textutil import name_key

PROFILE = ("phone", "email", "bank_name", "bank_account", "note", "extra")

_SELECT = """
SELECT accounts.*,
  (SELECT COUNT(*) FROM bills WHERE bills.session_id = accounts.session_id AND bills.created_by IS NOT NULL
     AND (bills.created_by = accounts.id OR EXISTS (
       SELECT 1 FROM shares WHERE shares.session_id = bills.session_id AND shares.bill_id = bills.id
         AND shares.account_id = accounts.id))) AS bill_count,
  (SELECT COUNT(*) FROM transactions WHERE transactions.session_id = accounts.session_id
     AND (payer_account_id = accounts.id OR payee_account_id = accounts.id)) AS transaction_count,
  (SELECT COALESCE(SUM(MAX(0, shares.amount - shares.paid_amount)), 0) FROM shares
     JOIN bills ON bills.session_id = shares.session_id AND bills.id = shares.bill_id
     WHERE bills.created_by = accounts.id) AS receivable,
  (SELECT COALESCE(SUM(MAX(0, shares.amount - shares.paid_amount)), 0) FROM shares
     JOIN bills ON bills.session_id = shares.session_id AND bills.id = shares.bill_id
     WHERE shares.account_id = accounts.id AND bills.created_by IS NOT accounts.id) AS payable
FROM accounts WHERE accounts.session_id = ?
"""


def list_all(conn: Connection, session_id: str) -> list[Row]:
    return conn.execute(_SELECT + " ORDER BY accounts.rowid", (session_id,)).fetchall()


def get(conn: Connection, session_id: str, user_id: str) -> Row | None:
    return conn.execute(_SELECT + " AND accounts.id = ?", (session_id, user_id)).fetchone()


def taken(conn: Connection, session_id: str, column_sql: str, values: tuple, except_id: str = "") -> bool:
    """column_sql luôn là hằng số trong code, không lấy từ dữ liệu người dùng."""
    return conn.execute(
        f"SELECT 1 FROM accounts WHERE session_id = ? AND id <> ? AND {column_sql}", (session_id, except_id, *values)
    ).fetchone() is not None


def update(conn: Connection, user_id: str, name: str, profile: dict[str, str]) -> None:
    conn.execute(
        "UPDATE accounts SET name = ?, name_key = ?, phone = ?, email = ?, bank_name = ?, bank_account = ?,"
        " note = ?, extra = ?, managed = 1 WHERE id = ?",
        (name, name_key(name), *(profile[column] for column in PROFILE), user_id),
    )


def set_balance(conn: Connection, user_id: str, balance: int) -> None:
    """Số dư mới cũng là số dư khi Bắt đầu lại."""
    conn.execute("UPDATE accounts SET balance = ?, initial_balance = ? WHERE id = ?", (balance, balance, user_id))


def top_up(conn: Connection, user_id: str, amount: int, limit: int) -> bool:
    """Cộng cả số dư khi Bắt đầu lại và đánh dấu đã sửa, giống sửa số dư trong bảng Database người dùng."""
    return conn.execute(
        "UPDATE accounts SET balance = balance + ?, initial_balance = initial_balance + ?, managed = 1"
        " WHERE id = ? AND balance + ? <= ? AND initial_balance + ? <= ?",
        (amount, amount, user_id, amount, limit, amount, limit),
    ).rowcount == 1


def with_bank_account(conn: Connection, session_id: str, number: str) -> list[Row]:
    return conn.execute(
        "SELECT * FROM accounts WHERE session_id = ? AND bank_account <> '' AND name_key(bank_account) = name_key(?)",
        (session_id, number),
    ).fetchall()


def release_shares(conn: Connection, user_id: str) -> None:
    conn.execute("UPDATE shares SET account_id = NULL WHERE account_id = ?", (user_id,))


def delete(conn: Connection, user_id: str) -> None:
    conn.execute("DELETE FROM accounts WHERE id = ?", (user_id,))


def recent_transactions(conn: Connection, session_id: str, user_id: str) -> list[Row]:
    return conn.execute(
        "SELECT * FROM transactions WHERE session_id = ? AND (payer_account_id = ? OR payee_account_id = ?)"
        " ORDER BY rowid DESC LIMIT 10", (session_id, user_id, user_id)
    ).fetchall()
