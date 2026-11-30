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
    """Ba bill mẫu. Lan có phần trong cả ba, nên các khoản cần trả mẫu chỉ nằm trên máy Lan."""

    def share(bill_id: str, person_id: str, name: str, amount: int, paid=False, reminders=0) -> Share:
        return Share(bill_id, person_id, name, amount, amount if paid else 0, "paid" if paid else "open",
                     reminders, lan if person_id == "lan" else None)

    samples = [
        Bill("ca-phe", "Cà phê", "Linh", "Chia đều cho ba người", 255_000, None, None, [
            share("ca-phe", "lan", "Lan", 85_000, reminders=3),
            share("ca-phe", "linh", "Linh", 85_000, paid=True),
            share("ca-phe", "minh", "Minh", 85_000)]),
        Bill("phim", "Vé xem phim", "Linh", "Vé xem phim cuối tuần", 120_000, None, None, [
            share("phim", "lan", "Lan", 120_000, reminders=1)]),
        Bill("taxi", "Taxi", "Minh", "Tiền xe về nhà", 60_000, None, None, [
            share("taxi", "lan", "Lan", 60_000)]),
    ]
    for bill in samples:
        bills.insert(conn, session_id, bill)
    now = now_ms()
    debts.insert(conn, lan, session_id, "phim", "lan", now - 5 * DAY)
    debts.insert(conn, lan, session_id, "taxi", "lan", now - 11 * DAY)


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
        for account in members.values():
            bills.claim_shares(conn, session_id, account.id, account.name)
    return SessionOut(token=token)


def delete(db: Database, session_id: str) -> None:
    with db.write() as conn:
        accounts.delete_session(conn, session_id)


def delete_expired(db: Database) -> int:
    with db.write() as conn:
        return accounts.delete_sessions_before(conn, now_ms() - SESSION_LIFETIME)
