import hashlib
import json
from dataclasses import dataclass
from sqlite3 import Connection, Row

from ..db import now_ms
from ..errors import session_required
from ..textutil import name_key


@dataclass(frozen=True)
class Account:
    id: str
    session_id: str
    role: str
    name: str
    balance: int


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _account(row: Row) -> Account:
    return Account(row["id"], row["session_id"], row["role"], row["name"], row["balance"])


def create_session(conn: Connection, session_id: str) -> None:
    conn.execute("INSERT INTO sessions (id, created_at) VALUES (?, ?)", (session_id, now_ms()))


def delete_session(conn: Connection, session_id: str) -> None:
    conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))


def delete_sessions_before(conn: Connection, created_at: int) -> int:
    """Giữ lại phiên có người dùng được nhập hoặc sửa tay."""
    return conn.execute(
        "DELETE FROM sessions WHERE created_at < ?"
        " AND NOT EXISTS (SELECT 1 FROM accounts WHERE accounts.session_id = sessions.id AND accounts.managed = 1)",
        (created_at,),
    ).rowcount


def create_account(conn: Connection, account: Account) -> None:
    conn.execute(
        "INSERT INTO accounts (id, session_id, role, name, name_key, balance, initial_balance)"
        " VALUES (?, ?, ?, ?, ?, ?, ?)",
        (account.id, account.session_id, account.role, account.name, name_key(account.name), account.balance, account.balance),
    )


def add_token(conn: Connection, account_id: str, token: str) -> None:
    conn.execute(
        "INSERT INTO account_tokens (token_hash, account_id, created_at) VALUES (?, ?, ?)",
        (hash_token(token), account_id, now_ms()),
    )


def by_token(conn: Connection, token: str) -> Account | None:
    row = conn.execute(
        "SELECT accounts.* FROM account_tokens JOIN accounts ON accounts.id = account_tokens.account_id"
        " WHERE account_tokens.token_hash = ?", (hash_token(token),)
    ).fetchone()
    return _account(row) if row else None


def by_name(conn: Connection, session_id: str, name: str) -> Account | None:
    row = conn.execute(
        "SELECT * FROM accounts WHERE session_id = ? AND name_key = ?", (session_id, name_key(name))
    ).fetchone()
    return _account(row) if row else None


def get_payer(conn: Connection, session_id: str, account_id: str) -> Account | None:
    row = conn.execute(
        "SELECT * FROM accounts WHERE session_id = ? AND id = ? AND role = 'payer'", (session_id, account_id)
    ).fetchone()
    return _account(row) if row else None


def list_all(conn: Connection, session_id: str) -> list[Row]:
    """in_bills: có phần trong bill do một máy demo tạo. unread: thông báo chưa đọc của các phần còn phải trả."""
    return conn.execute(
        """
        SELECT accounts.id, accounts.name, accounts.role,
          EXISTS (
            SELECT 1 FROM shares JOIN bills ON bills.session_id = shares.session_id AND bills.id = shares.bill_id
            WHERE shares.account_id = accounts.id AND bills.created_by IS NOT NULL
          ) AS in_bills,
          (
            SELECT COUNT(*) FROM notifications JOIN shares USING (session_id, bill_id, person_id)
            WHERE notifications.account_id = accounts.id AND notifications.read_at IS NULL
              AND shares.status IN ('open', 'partial')
          ) AS unread
        FROM accounts WHERE accounts.session_id = ? ORDER BY accounts.role, accounts.rowid
        """, (session_id,)
    ).fetchall()


def refresh(conn: Connection, account: Account) -> Account:
    """Đọc lại tài khoản trong transaction: phiên có thể vừa bị xóa, số dư có thể vừa đổi."""
    row = conn.execute("SELECT * FROM accounts WHERE id = ?", (account.id,)).fetchone()
    if not row:
        raise session_required()
    return _account(row)


def add_balance(conn: Connection, account_id: str, amount: int) -> None:
    conn.execute("UPDATE accounts SET balance = balance + ? WHERE id = ?", (amount, account_id))


def audit(conn: Connection, account: Account, action: str, **detail) -> None:
    conn.execute(
        "INSERT INTO audit_log (session_id, account_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?)",
        (account.session_id, account.id, action, json.dumps(detail, ensure_ascii=False), now_ms()),
    )
