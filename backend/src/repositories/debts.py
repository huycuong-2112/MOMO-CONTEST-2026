from dataclasses import dataclass
from sqlite3 import Connection, Row

_SELECT = """
SELECT debts.saved_at, debts.bill_id, debts.person_id, bills.title, bills.owner,
       shares.amount - shares.paid_amount AS remaining, shares.reminders
FROM debts
JOIN shares USING (session_id, bill_id, person_id)
JOIN bills ON bills.session_id = debts.session_id AND bills.id = debts.bill_id
WHERE debts.account_id = ? AND shares.account_id = debts.account_id AND shares.status IN ('open', 'partial')
"""


@dataclass(frozen=True)
class Debt:
    bill_id: str
    person_id: str
    title: str
    recipient: str
    amount: int
    saved_at: int
    reminders: int

    @property
    def id(self) -> str:
        return f"{self.bill_id}:{self.person_id}"


def _debt(row: Row) -> Debt:
    return Debt(row["bill_id"], row["person_id"], row["title"], row["owner"], row["remaining"], row["saved_at"], row["reminders"])


def open_for(conn: Connection, account_id: str) -> list[Debt]:
    """Các khoản còn phải trả của đúng người có phần trong bill. Khoản đã trả đủ tự biến mất khỏi danh sách của cả hai máy."""
    return [_debt(row) for row in conn.execute(_SELECT, (account_id,))]


def get_open(conn: Connection, account_id: str, bill_id: str, person_id: str) -> Debt | None:
    row = conn.execute(
        f"{_SELECT} AND debts.bill_id = ? AND debts.person_id = ?", (account_id, bill_id, person_id)
    ).fetchone()
    return _debt(row) if row else None


def insert(conn: Connection, account_id: str, session_id: str, bill_id: str, person_id: str, saved_at: int) -> None:
    conn.execute(
        "INSERT INTO debts (account_id, session_id, bill_id, person_id, saved_at) VALUES (?, ?, ?, ?, ?)",
        (account_id, session_id, bill_id, person_id, saved_at),
    )
