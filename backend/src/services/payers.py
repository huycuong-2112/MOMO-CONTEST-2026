"""Tài khoản demo của từng người trả. Tên xuất hiện trong bill thì người đó có một máy riêng."""
import secrets
from sqlite3 import Connection
from uuid import uuid4

from ..db import Database
from ..errors import AppError
from ..repositories import accounts, bills
from ..repositories.accounts import Account
from ..schemas.api import AccountOut, PayerOut, PayerToken

START_BALANCE = 1_250_000


def ensure_payer(conn: Connection, session_id: str, name: str) -> Account:
    """Tìm tài khoản theo tên, chưa có thì tạo mới. Cùng một tên luôn dùng chung một tài khoản."""
    account = accounts.by_name(conn, session_id, name)
    if not account:
        account = Account(str(uuid4()), session_id, "payer", name, START_BALANCE)
        accounts.create_account(conn, account)
        bills.claim_shares(conn, session_id, account.id, name)
    return account


def require_owner(account: Account) -> None:
    if account.role != "owner":
        raise AppError(403, "OWNER_REQUIRED", "Chỉ máy Owner mới dùng được chức năng này.")


def list_payers(db: Database, account: Account) -> list[PayerOut]:
    require_owner(account)
    with db.read() as conn:
        return [PayerOut(id=row["id"], name=row["name"], in_bills=bool(row["in_bills"]), unread=row["unread"])
                for row in accounts.list_all(conn, account.session_id) if row["role"] == "payer"]


def list_accounts(db: Database, account: Account) -> list[AccountOut]:
    """Mọi người dùng có thể bật máy, gồm cả Owner."""
    require_owner(account)
    with db.read() as conn:
        return [AccountOut(id=row["id"], name=row["name"], role=row["role"], in_bills=bool(row["in_bills"]), unread=row["unread"])
                for row in accounts.list_all(conn, account.session_id)]


def open_payer(db: Database, account: Account, payer_id: str) -> PayerToken:
    """Cấp thêm token cho máy của một người trả trong cùng phiên. Token đã cấp trước đó vẫn dùng được."""
    require_owner(account)
    token = secrets.token_urlsafe(32)
    with db.write() as conn:
        accounts.refresh(conn, account)
        payer = accounts.get_payer(conn, account.session_id, payer_id)
        if not payer:
            raise AppError(404, "PAYER_NOT_FOUND", "Không tìm thấy người trả này trong phiên demo.")
        accounts.add_token(conn, payer.id, token)
        accounts.audit(conn, account, "payer_opened", payer_id=payer.id)
    return PayerToken(id=payer.id, name=payer.name, token=token)
