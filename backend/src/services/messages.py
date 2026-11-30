"""Tin nhắn giữa các người dùng trong cùng phiên. Nội dung không gửi cho AI và không ghi vào nhật ký."""
from sqlite3 import Connection, Row

from ..db import Database
from ..errors import AppError, user_not_found
from ..repositories import accounts, messages
from ..repositories.accounts import Account
from ..schemas.api import ContactOut, ConversationOut, MessageOut

LIMIT = 200


def _require_other(conn: Connection, account: Account, other_id: str) -> None:
    if not accounts.get(conn, account.session_id, other_id):
        raise user_not_found()
    if other_id == account.id:
        raise AppError(422, "SELF_MESSAGE", "Hãy chọn một người khác để nhắn tin.")


def _message(row: Row, account: Account) -> MessageOut:
    return MessageOut(id=row["id"], mine=row["sender_id"] == account.id, text=row["text"],
                      read=row["read_at"] is not None, created_at=row["created_at"])


def contacts(db: Database, account: Account) -> list[ContactOut]:
    """Những người khác trong phiên. Chỉ trả tên, không trả hồ sơ hay số dư."""
    with db.read() as conn:
        return [ContactOut(id=row["id"], name=row["name"])
                for row in accounts.list_all(conn, account.session_id) if row["id"] != account.id]


def conversations(db: Database, account: Account) -> list[ConversationOut]:
    with db.read() as conn:
        return [
            ConversationOut(id=row["other_id"], name=row["name"], text=row["text"], mine=row["sender_id"] == account.id,
                            unread=row["unread"], created_at=row["created_at"])
            for row in messages.conversations(conn, account.id)
        ]


def list_between(db: Database, account: Account, other_id: str) -> list[MessageOut]:
    with db.read() as conn:
        _require_other(conn, account, other_id)
        return [_message(row, account) for row in messages.between(conn, account.id, other_id, LIMIT)]


def send(db: Database, account: Account, other_id: str, text: str, key: str) -> tuple[MessageOut, bool]:
    """Trả (tin nhắn, có tạo mới hay không)."""
    with db.write() as conn:
        accounts.refresh(conn, account)
        _require_other(conn, account, other_id)
        saved = messages.by_key(conn, account.id, key)
        if saved and (saved["recipient_id"], saved["text"]) != (other_id, text):
            raise AppError(409, "IDEMPOTENCY_CONFLICT", "Mã gửi này đã dùng cho tin nhắn khác. Thử gửi lại.")
        return _message(saved or messages.add(conn, account.id, other_id, text, key), account), not saved


def mark_read(db: Database, account: Account, other_id: str, last_id: int) -> None:
    with db.write() as conn:
        accounts.refresh(conn, account)
        _require_other(conn, account, other_id)
        messages.mark_read(conn, account.id, other_id, last_id)
