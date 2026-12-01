from dataclasses import dataclass
from sqlite3 import Connection, Row

from ..db import now_ms


@dataclass(frozen=True)
class Share:
    bill_id: str
    person_id: str
    name: str
    amount: int
    paid_amount: int
    status: str
    reminders: int
    account_id: str | None

    @property
    def closed(self) -> bool:
        return self.status in ("paid", "overpaid")

    @property
    def remaining(self) -> int:
        return max(0, self.amount - self.paid_amount)


@dataclass(frozen=True)
class Bill:
    id: str
    title: str
    owner: str
    note: str
    total: int
    occurred_at: str | None
    created_by: str | None
    shares: list[Share]
    created_at: int = 0  # đọc từ database, khi tạo bill mới thì insert() tự điền

    def role_of(self, account_id: str) -> str | None:
        """Vai chỉ có nghĩa trong một bill: người tạo là Owner, người có phần là Payer."""
        if self.created_by == account_id:
            return "owner"
        return "payer" if any(share.account_id == account_id for share in self.shares) else None

    def share(self, person_id: str) -> Share | None:
        return next((share for share in self.shares if share.person_id == person_id), None)



def _bill(conn: Connection, row: Row) -> Bill:
    shares = conn.execute(
        "SELECT * FROM shares WHERE session_id = ? AND bill_id = ? ORDER BY position", (row["session_id"], row["id"])
    )
    return Bill(
        row["id"], row["title"], row["owner"], row["note"], row["total"], row["occurred_at"],
        row["created_by"],
        [Share(s["bill_id"], s["person_id"], s["name"], s["amount"], s["paid_amount"], s["status"],
               s["reminders"], s["account_id"]) for s in shares],
        row["created_at"],
    )


def get(conn: Connection, session_id: str, bill_id: str) -> Bill | None:
    row = conn.execute("SELECT * FROM bills WHERE session_id = ? AND id = ?", (session_id, bill_id)).fetchone()
    return _bill(conn, row) if row else None


def created_by(conn: Connection, account_id: str) -> list[Bill]:
    rows = conn.execute("SELECT * FROM bills WHERE created_by = ? ORDER BY seq", (account_id,)).fetchall()
    return [_bill(conn, row) for row in rows]


def shares_of(conn: Connection, account_id: str) -> list[Row]:
    """Các phần đã gắn với tài khoản trong bill của người khác. Không kèm phần của những người còn lại."""
    return conn.execute(
        """
        SELECT bills.title, bills.owner, bills.total, bills.created_at, bills.occurred_at, shares.amount, shares.paid_amount,
          shares.status, shares.reminders, MAX(0, shares.amount - shares.paid_amount) AS remaining,
          EXISTS (
            SELECT 1 FROM debts WHERE debts.account_id = shares.account_id AND debts.session_id = shares.session_id
              AND debts.bill_id = shares.bill_id AND debts.person_id = shares.person_id
          ) AS saved
        FROM shares JOIN bills ON bills.session_id = shares.session_id AND bills.id = shares.bill_id
        WHERE shares.account_id = ? AND bills.created_by IS NOT shares.account_id ORDER BY bills.seq
        """, (account_id,)
    ).fetchall()


def insert(conn: Connection, session_id: str, bill: Bill) -> None:
    conn.execute(
        "INSERT INTO bills (session_id, id, title, owner, note, total, occurred_at, created_by, created_at)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (session_id, bill.id, bill.title, bill.owner, bill.note, bill.total, bill.occurred_at, bill.created_by, now_ms()),
    )
    conn.executemany(
        "INSERT INTO shares (session_id, bill_id, person_id, position, name, amount, paid_amount, status,"
        " paid_source, reminders, account_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [(session_id, bill.id, s.person_id, position, s.name, s.amount, s.paid_amount, s.status,
          "owner_declared" if s.closed else None, s.reminders, s.account_id)
         for position, s in enumerate(bill.shares)],
    )


def link_share(conn: Connection, session_id: str, share: Share, account_id: str, name: str) -> None:
    """Gắn phần chưa ai nhận với tài khoản, và đổi tên trong bill thành tên tài khoản."""
    conn.execute(
        "UPDATE shares SET account_id = ?, name = ? WHERE session_id = ? AND bill_id = ? AND person_id = ? AND account_id IS NULL",
        (account_id, name, session_id, share.bill_id, share.person_id),
    )


def update_payment(conn: Connection, session_id: str, share: Share, paid_amount: int, status: str, source: str) -> None:
    conn.execute(
        "UPDATE shares SET paid_amount = ?, status = ?, paid_source = ?"
        " WHERE session_id = ? AND bill_id = ? AND person_id = ?",
        (paid_amount, status, source, session_id, share.bill_id, share.person_id),
    )


def add_reminder(conn: Connection, session_id: str, share: Share, account_id: str) -> None:
    conn.execute(
        "UPDATE shares SET reminders = reminders + 1 WHERE session_id = ? AND bill_id = ? AND person_id = ?",
        (session_id, share.bill_id, share.person_id),
    )
    conn.execute(
        "INSERT INTO reminders (session_id, bill_id, person_id, account_id, created_at) VALUES (?, ?, ?, ?, ?)",
        (session_id, share.bill_id, share.person_id, account_id, now_ms()),
    )


def find_key(conn: Connection, account_id: str, key: str) -> Row | None:
    return conn.execute("SELECT * FROM idempotency_keys WHERE account_id = ? AND key = ?", (account_id, key)).fetchone()


def save_key(conn: Connection, account_id: str, key: str, request_hash: str, bill_id: str) -> None:
    conn.execute(
        "INSERT INTO idempotency_keys (account_id, key, request_hash, bill_id, created_at) VALUES (?, ?, ?, ?, ?)",
        (account_id, key, request_hash, bill_id, now_ms()),
    )
