"""Máy của từng người dùng. Ai cũng có máy như nhau, vai Owner hay Payer chỉ tính theo từng bill."""
import secrets
from sqlite3 import Connection
from uuid import uuid4

from ..db import Database
from ..errors import user_not_found
from ..repositories import accounts, bills
from ..repositories.accounts import Account
from ..schemas.api import AccountOut, AccountToken

START_BALANCE = 1_250_000


def ensure_account(conn: Connection, session_id: str, name: str) -> Account:
    """Tìm tài khoản theo tên, chưa có thì tạo mới. Cùng một tên luôn dùng chung một tài khoản."""
    account = accounts.by_name(conn, session_id, name)
    if not account:
        account = Account(str(uuid4()), session_id, name, START_BALANCE)
        accounts.create_account(conn, account)
        bills.claim_shares(conn, session_id, account.id, name)
    return account


def list_accounts(db: Database, session_id: str) -> list[AccountOut]:
    with db.read() as conn:
        return [AccountOut(id=row["id"], name=row["name"], in_bills=bool(row["in_bills"]), unread=row["unread"])
                for row in accounts.list_all(conn, session_id)]


def open_phone(db: Database, session_id: str, account_id: str) -> AccountToken:
    """Cấp thêm token cho máy của một người trong phiên. Token đã cấp trước đó vẫn dùng được."""
    token = secrets.token_urlsafe(32)
    with db.write() as conn:
        accounts.check_session(conn, session_id)
        account = accounts.get(conn, session_id, account_id)
        if not account:
            raise user_not_found()
        accounts.add_token(conn, account.id, token)
        accounts.audit_session(conn, session_id, "phone_opened", opened_account_id=account.id)
    return AccountToken(id=account.id, name=account.name, token=token)
