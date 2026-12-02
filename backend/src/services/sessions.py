import secrets
from uuid import uuid4

from ..db import Database, now_ms
from ..repositories import accounts, bills, debts, users
from ..repositories.accounts import Account
from ..repositories.bills import Bill, Share
from ..schemas.api import SessionOut
from ..textutil import name_key
from . import users as users_service
from .phones import START_BALANCE

DAY = 86_400_000
SESSION_LIFETIME = 7 * DAY
DEFAULT_NAMES = ("Mai", users_service.SAMPLE_NAME)


def _seed(conn, session_id: str, lan: str) -> None:
    """Một bill mẫu. Lan là người trả và đã ghi nợ, nên khoản cần trả mẫu chỉ nằm trên máy Lan."""
    bills.insert(conn, session_id, Bill("taxi", "Taxi", "Minh", "Tiền xe về nhà", 60_000, None, None, [
        Share("taxi", "lan", "Lan", 60_000, 0, "open", 0, lan)]))
    debts.insert(conn, lan, session_id, "taxi", "lan", now_ms() - 11 * DAY)


def create(db: Database, previous_token: str = "") -> SessionOut:
    """Tạo phiên mới. Có token của phiên cũ thì chép người dùng đã nhập sang, không chép bill hay giao dịch.

    Phiên cũ chưa bị xóa ở đây: nếu trình duyệt không nhận được phản hồi thì vẫn thử lại được.
    """
    session_id, token = str(uuid4()), secrets.token_urlsafe(32)
    with db.write() as conn:
        previous = accounts.session_by_token(conn, previous_token) if previous_token else None
        accounts.create_session(conn, session_id)
        accounts.add_session_token(conn, session_id, token)
        if previous:
            # Giữ đúng thứ tự cũ. Người mặc định đã bị xóa hoặc đổi tên thì không tạo lại.
            defaults = {name_key(name) for name in DEFAULT_NAMES}
            saved = [(row["name"], row) for row in users.list_all(conn, previous)
                     if row["managed"] or row["name_key"] in defaults]
        else:
            saved = [(name, None) for name in DEFAULT_NAMES]
        members = {}
        for name, row in saved:
            account = Account(str(uuid4()), session_id, name, row["initial_balance"] if row else START_BALANCE)
            accounts.create_account(conn, account)
            if row and row["managed"]:
                users.update(conn, account.id, name, {column: row[column] for column in users.PROFILE})
            members[name_key(name)] = account
        _seed(conn, session_id, members[name_key(users_service.SAMPLE_NAME)].id)
    return SessionOut(token=token)


def delete(db: Database, session_id: str) -> None:
    with db.write() as conn:
        accounts.delete_session(conn, session_id)


def delete_expired(db: Database) -> int:
    with db.write() as conn:
        return accounts.delete_sessions_before(conn, now_ms() - SESSION_LIFETIME)
