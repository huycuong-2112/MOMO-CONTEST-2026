import secrets
from uuid import uuid4

from ..db import Database, now_ms
from ..repositories import accounts, bills, debts
from ..repositories.accounts import Account
from ..repositories.bills import Bill, Share
from ..schemas.api import SessionAccount, SessionOut
from .payers import START_BALANCE

DAY = 86_400_000
SESSION_LIFETIME = 7 * DAY
NAMES = {"owner": "Mai", "payer": "Lan"}


def _seed(conn, session_id: str, members: dict[str, Account]) -> None:
    """Dữ liệu mẫu, giữ đúng như bản frontend cũ lưu trong trình duyệt."""
    lan = members["payer"].id

    def share(bill_id: str, person_id: str, name: str, amount: int, paid=False, reminders=0) -> Share:
        return Share(bill_id, person_id, name, amount, amount if paid else 0, "paid" if paid else "open",
                     reminders, lan if person_id == "lan" else None)

    samples = [
        Bill("ca-phe", "Cà phê", "Linh", "Chia đều cho ba người", 255_000, None, None, None, [
            share("ca-phe", "lan", "Lan", 85_000, reminders=3),
            share("ca-phe", "linh", "Linh", 85_000, paid=True),
            share("ca-phe", "minh", "Minh", 85_000)]),
        Bill("phim", "Vé xem phim", "Linh", "Vé xem phim cuối tuần", 120_000, None, None, None, [
            share("phim", "lan", "Lan", 120_000, reminders=1)]),
        Bill("taxi", "Taxi", "Minh", "Tiền xe về nhà", 60_000, None, None, None, [
            share("taxi", "lan", "Lan", 60_000)]),
    ]
    for bill in samples:
        bills.insert(conn, session_id, bill)
    now = now_ms()
    for account in members.values():
        debts.insert(conn, account.id, session_id, "phim", "lan", now - 5 * DAY)
        debts.insert(conn, account.id, session_id, "taxi", "lan", now - 11 * DAY)


def create(db: Database) -> SessionOut:
    session_id = str(uuid4())
    tokens = {role: secrets.token_urlsafe(32) for role in NAMES}
    members = {role: Account(str(uuid4()), session_id, role, name, START_BALANCE) for role, name in NAMES.items()}
    with db.write() as conn:
        accounts.create_session(conn, session_id)
        for role, account in members.items():
            accounts.create_account(conn, account)
            accounts.add_token(conn, account.id, tokens[role])
        _seed(conn, session_id, members)
    return SessionOut(**{role: SessionAccount(token=tokens[role], name=name) for role, name in NAMES.items()})


def delete(db: Database, account: Account) -> None:
    with db.write() as conn:
        accounts.delete_session(conn, account.session_id)


def delete_expired(db: Database) -> int:
    with db.write() as conn:
        return accounts.delete_sessions_before(conn, now_ms() - SESSION_LIFETIME)
