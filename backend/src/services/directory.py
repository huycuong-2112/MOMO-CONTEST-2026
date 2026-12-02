"""Tìm người nhận trong database demo của phiên. Đây không phải tra cứu chủ tài khoản ở ngân hàng."""
from sqlite3 import Connection, Row

from ..repositories import users
from .vietqr import Transfer, find_bin


def find(conn: Connection, session_id: str, bank_bin: str, number: str) -> Row | None:
    """Phải khớp cả ngân hàng lẫn số tài khoản. Nhiều người cùng khớp thì không chọn ai."""
    found = [row for row in users.with_bank_account(conn, session_id, number) if find_bin(row["bank_name"]) == bank_bin]
    return found[0] if len(found) == 1 else None


def find_recipient(conn: Connection, session_id: str, qr: Transfer) -> Row | None:
    return None if qr.is_card else find(conn, session_id, qr.bank_bin, qr.account_number)
