"""Đối soát tiền về với phần phải trả. Luôn chạy trong transaction của giao dịch."""
import re
from sqlite3 import Connection

from ..db import Database
from ..errors import AppError
from ..repositories import accounts, bills, payments
from ..repositories.accounts import Account
from ..repositories.bills import Share
from ..schemas.api import IncomingIn, IncomingOut

_REF = re.compile(r"([A-Za-z0-9_-]+):([A-Za-z0-9_-]+)")


def apply_payment(conn: Connection, session_id: str, share: Share, amount: int, source: str) -> str:
    if share.closed:
        return "surplus"  # đã trả đủ từ trước: giữ nguyên, chờ người tạo bill quyết định hoàn tiền
    paid = share.paid_amount + amount
    status = "paid" if paid == share.amount else "overpaid" if paid > share.amount else "partial"
    bills.update_payment(conn, session_id, share, paid, status, source)
    return "matched" if status == "paid" else status


def _find_share(conn: Connection, account: Account, content: str) -> Share | None:
    """Chỉ nhận mã thuộc bill do chính tài khoản này tạo. Có nhiều mã khác nhau thì để đối soát tay."""
    found = {}
    for bill_id, person_id in _REF.findall(content):
        bill = bills.get(conn, account.session_id, bill_id)
        share = bill.share(person_id) if bill and bill.created_by == account.id else None
        if share:
            found[(bill_id, person_id)] = share
    return next(iter(found.values())) if len(found) == 1 else None


def receive(db: Database, account: Account, incoming: IncomingIn) -> IncomingOut:
    """Giả lập ngân hàng báo tiền về tài khoản hiện tại."""
    with db.write() as conn:
        accounts.refresh(conn, account)
        saved = payments.get_transaction(conn, account.session_id, incoming.txn_id)
        if saved:
            same = (saved["origin"], saved["payee_account_id"], saved["amount"], saved["content"]) == (
                "simulator", account.id, incoming.amount, incoming.content)
            if not same:
                raise AppError(409, "IDEMPOTENCY_CONFLICT", "Mã giao dịch này đã dùng cho nội dung khác.", "txnId")
            return IncomingOut(transaction_id=incoming.txn_id, outcome=saved["outcome"], duplicate=True)
        share = _find_share(conn, account, incoming.content)
        outcome = apply_payment(conn, account.session_id, share, incoming.amount, "simulator") if share else "unmatched"
        accounts.add_balance(conn, account.id, incoming.amount)
        payments.insert_transaction(
            conn, session_id=account.session_id, id=incoming.txn_id, origin="simulator", payer_account_id=None,
            payee_account_id=account.id, amount=incoming.amount, content=incoming.content,
            bill_id=share.bill_id if share else None, person_id=share.person_id if share else None, outcome=outcome,
        )
        accounts.audit(conn, account, "incoming_reconciled", transaction_id=incoming.txn_id, outcome=outcome)
        return IncomingOut(transaction_id=incoming.txn_id, outcome=outcome, duplicate=False)
