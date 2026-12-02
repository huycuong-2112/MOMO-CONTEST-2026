from sqlite3 import Connection, Row

from ..db import now_ms


def add(conn: Connection, sender_id: str, recipient_id: str, text: str, qr: str | None, key: str) -> Row:
    cursor = conn.execute(
        "INSERT INTO messages (sender_id, recipient_id, text, qr, key, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (sender_id, recipient_id, text, qr, key, now_ms()),
    )
    return conn.execute("SELECT * FROM messages WHERE id = ?", (cursor.lastrowid,)).fetchone()


def by_key(conn: Connection, sender_id: str, key: str) -> Row | None:
    return conn.execute("SELECT * FROM messages WHERE sender_id = ? AND key = ?", (sender_id, key)).fetchone()


def between(conn: Connection, account_id: str, other_id: str, limit: int) -> list[Row]:
    """Các tin mới nhất giữa hai người, xếp từ cũ đến mới."""
    rows = conn.execute(
        "SELECT * FROM messages WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)"
        " ORDER BY id DESC LIMIT ?", (account_id, other_id, other_id, account_id, limit),
    ).fetchall()
    return rows[::-1]


def conversations(conn: Connection, account_id: str) -> list[Row]:
    """Mỗi người một dòng gồm tin cuối và số tin chưa đọc. Cuộc trò chuyện mới nhất đứng trước."""
    return conn.execute(
        """
        WITH mine AS (
          SELECT recipient_id AS other_id, id, 0 AS unread FROM messages WHERE sender_id = :me
          UNION ALL
          SELECT sender_id, id, read_at IS NULL FROM messages WHERE recipient_id = :me
        ), latest AS (
          SELECT other_id, MAX(id) AS last_id, SUM(unread) AS unread FROM mine GROUP BY other_id
        )
        SELECT accounts.id AS other_id, accounts.name, latest.unread, messages.text, messages.sender_id, messages.created_at
        FROM latest JOIN messages ON messages.id = latest.last_id JOIN accounts ON accounts.id = latest.other_id
        ORDER BY latest.last_id DESC
        """, {"me": account_id},
    ).fetchall()


def mark_read(conn: Connection, account_id: str, other_id: str, last_id: int) -> None:
    conn.execute(
        "UPDATE messages SET read_at = ? WHERE recipient_id = ? AND sender_id = ? AND id <= ? AND read_at IS NULL",
        (now_ms(), account_id, other_id, last_id),
    )
