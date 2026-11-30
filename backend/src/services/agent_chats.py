"""Giữ đoạn chat với Pay Agent để tải lại trang không bị mất. Nội dung không ghi vào nhật ký và không tự gửi cho AI."""
import json

from ..db import Database, now_ms
from ..errors import AppError
from ..repositories import accounts
from ..repositories.accounts import Account
from ..schemas.api import AgentChat

MAX_SIZE = 300_000


def load(db: Database, account: Account) -> AgentChat:
    with db.read() as conn:
        row = conn.execute("SELECT turns FROM agent_chats WHERE account_id = ?", (account.id,)).fetchone()
    return AgentChat(turns=json.loads(row["turns"]) if row else [])


def save(db: Database, account: Account, chat: AgentChat) -> None:
    turns = json.dumps(chat.turns, ensure_ascii=False)
    if len(turns) > MAX_SIZE:
        raise AppError(413, "CHAT_TOO_LARGE", "Đoạn chat quá dài để lưu. Hãy xóa đoạn chat rồi tiếp tục.", "turns")
    with db.write() as conn:
        accounts.refresh(conn, account)
        conn.execute(
            "INSERT INTO agent_chats (account_id, turns, updated_at) VALUES (?, ?, ?)"
            " ON CONFLICT (account_id) DO UPDATE SET turns = excluded.turns, updated_at = excluded.updated_at",
            (account.id, turns, now_ms()),
        )
