"""Tin nhắn giữa các người dùng trong cùng phiên. Nội dung không gửi cho AI và không ghi vào nhật ký."""
import json
from sqlite3 import Connection, Row

from pydantic import ValidationError

from ..db import Database
from ..errors import AppError, user_not_found
from ..repositories import accounts, messages
from ..repositories.accounts import Account
from ..schemas.api import ContactOut, ConversationOut, MessageIn, MessageOut, QrIn
from ..textutil import money
from . import vietqr

LIMIT = 200


def _require_other(conn: Connection, account: Account, other_id: str) -> None:
    if not accounts.get(conn, account.session_id, other_id):
        raise user_not_found()
    if other_id == account.id:
        raise AppError(422, "SELF_MESSAGE", "Hãy chọn một người khác để nhắn tin.")


def _bill_qr(payload: str) -> QrIn | None:
    """QR do app tạo, ví dụ phần tiền trong bill."""
    try:
        return QrIn.model_validate(json.loads(payload))
    except (ValueError, ValidationError, RecursionError):
        return None


def _clean_qr(payload: str) -> str:
    """Chỉ lưu QR chuyển tiền. QR khác có thể chứa mật khẩu Wi-Fi hoặc liên kết, QR thẻ chứa đủ số thẻ."""
    bill = _bill_qr(payload)
    if bill:
        return bill.model_dump_json()
    result = vietqr.read(payload)
    if isinstance(result, vietqr.Unsupported):
        raise AppError(422, "QR_UNSUPPORTED", f"Không gửi được {result.label}. Chỉ gửi được QR chuyển tiền.", "qr")
    if result.is_card:
        raise AppError(422, "QR_UNSUPPORTED", "Không gửi QR số thẻ qua tin nhắn. Hãy dùng QR số tài khoản.", "qr")
    return payload.strip()


def _qr_label(payload: str | None) -> str | None:
    if not payload:
        return None
    bill = _bill_qr(payload)
    if bill:
        return f"{bill.to} · {money(bill.amount)}"
    result = vietqr.read(payload)
    if isinstance(result, vietqr.Unsupported):
        return None
    return f"{result.bank_name} · {result.safe_account}" + (f" · {money(result.amount)}" if result.amount else "")


def _message(row: Row, account: Account) -> MessageOut:
    return MessageOut(qr=row["qr"], qr_label=_qr_label(row["qr"]),
                      id=row["id"], mine=row["sender_id"] == account.id, text=row["text"],
                      read=row["read_at"] is not None, created_at=row["created_at"])


def contacts(db: Database, account: Account) -> list[ContactOut]:
    """Những người khác trong phiên. Chỉ trả tên, không trả hồ sơ hay số dư."""
    with db.read() as conn:
        return [ContactOut(id=row["id"], name=row["name"])
                for row in accounts.list_all(conn, account.session_id) if row["id"] != account.id]


def conversations(db: Database, account: Account) -> list[ConversationOut]:
    with db.read() as conn:
        return [
            ConversationOut(id=row["other_id"], name=row["name"], text=row["text"] or "Đã gửi mã QR", mine=row["sender_id"] == account.id,
                            unread=row["unread"], created_at=row["created_at"])
            for row in messages.conversations(conn, account.id)
        ]


def list_between(db: Database, account: Account, other_id: str) -> list[MessageOut]:
    with db.read() as conn:
        _require_other(conn, account, other_id)
        return [_message(row, account) for row in messages.between(conn, account.id, other_id, LIMIT)]


def send(db: Database, account: Account, other_id: str, body: MessageIn, key: str) -> tuple[MessageOut, bool]:
    """Trả (tin nhắn, có tạo mới hay không)."""
    text, qr = body.text, _clean_qr(body.qr) if body.qr else None
    if not text and not qr:
        raise AppError(422, "VALIDATION_ERROR", "Nhập tin nhắn hoặc thêm mã QR.", "text")
    with db.write() as conn:
        accounts.refresh(conn, account)
        _require_other(conn, account, other_id)
        saved = messages.by_key(conn, account.id, key)
        if saved and (saved["recipient_id"], saved["text"], saved["qr"]) != (other_id, text, qr):
            raise AppError(409, "IDEMPOTENCY_CONFLICT", "Mã gửi này đã dùng cho tin nhắn khác. Thử gửi lại.")
        return _message(saved or messages.add(conn, account.id, other_id, text, qr, key), account), not saved


def mark_read(db: Database, account: Account, other_id: str, last_id: int) -> None:
    with db.write() as conn:
        accounts.refresh(conn, account)
        _require_other(conn, account, other_id)
        messages.mark_read(conn, account.id, other_id, last_id)
