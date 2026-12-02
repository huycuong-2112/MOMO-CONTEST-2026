from sqlite3 import Connection, Row

from ..db import now_ms
from .bills import Share


def add(conn: Connection, session_id: str, share: Share, kind: str) -> None:
    conn.execute(
        "INSERT INTO notifications (session_id, account_id, bill_id, person_id, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (session_id, share.account_id, share.bill_id, share.person_id, kind, now_ms()),
    )


def list_for(conn: Connection, account_id: str) -> list[Row]:
    return conn.execute(
        """
        SELECT notifications.*, bills.title, bills.owner, shares.status,
               MAX(0, shares.amount - shares.paid_amount) AS remaining
        FROM notifications
        JOIN shares USING (session_id, bill_id, person_id)
        JOIN bills ON bills.session_id = notifications.session_id AND bills.id = notifications.bill_id
        WHERE notifications.account_id = ? ORDER BY notifications.id DESC LIMIT 50
        """, (account_id,)
    ).fetchall()


def mark_read(conn: Connection, account_id: str, notification_id: int) -> bool:
    """Đánh dấu đã đọc thông báo này và các thông báo cũ hơn của cùng phần tiền."""
    row = conn.execute(
        "SELECT * FROM notifications WHERE id = ? AND account_id = ?", (notification_id, account_id)
    ).fetchone()
    if not row:
        return False
    conn.execute(
        "UPDATE notifications SET read_at = ? WHERE account_id = ? AND bill_id = ? AND person_id = ?"
        " AND id <= ? AND read_at IS NULL",
        (now_ms(), account_id, row["bill_id"], row["person_id"], notification_id),
    )
    return True
