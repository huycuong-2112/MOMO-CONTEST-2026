from ..db import Database, now_ms
from ..errors import AppError, share_closed
from ..repositories import accounts, debts
from ..repositories.accounts import Account
from ..repositories.debts import Debt
from ..schemas.api import DebtOut
from .bills import claim_share, require_bill, require_share

# Bằng nhau thì khoản lưu mới hơn đứng trước, sau đó xếp theo mã khoản để thứ tự luôn ổn định.
SORTS = {
    "recent": lambda debt: (-debt.saved_at, debt.id),
    "oldest": lambda debt: (debt.saved_at, debt.id),
    "amount": lambda debt: (-debt.amount, -debt.saved_at, debt.id),
    "reminders": lambda debt: (-debt.reminders, -debt.saved_at, debt.id),
}


def debt_out(debt: Debt) -> DebtOut:
    return DebtOut(id=debt.id, bill_id=debt.bill_id, person_id=debt.person_id, title=debt.title,
                   recipient=debt.recipient, amount=debt.amount, saved_at=debt.saved_at, reminders=debt.reminders)


def list_open(db: Database, account: Account, sort: str) -> list[DebtOut]:
    if sort not in SORTS:
        raise AppError(400, "INVALID_SORT", "Cách sắp xếp này không hợp lệ.", "sort")
    with db.read() as conn:
        return [debt_out(debt) for debt in sorted(debts.open_for(conn, account.id), key=SORTS[sort])]


def save(db: Database, account: Account, bill_id: str, person_id: str) -> tuple[DebtOut, bool]:
    """Trả (thẻ nợ, có lưu mới hay không)."""
    with db.write() as conn:
        current = accounts.refresh(conn, account)  # dùng tên mới nhất để ghi vào bill
        bill = require_bill(conn, account, bill_id)
        share = require_share(bill, person_id)
        if bill.created_by == account.id and not share.closed:
            raise AppError(403, "SHARE_NOT_ALLOWED", "Bạn là người nhận tiền của bill này nên không thể ghi nợ cho mình.")
        if share.closed and not share.account_id:
            raise share_closed()  # đã có người trả giúp
        share = claim_share(conn, current, bill, share)
        existing = debts.get_open(conn, account.id, bill_id, person_id)
        if existing:
            return debt_out(existing), False
        if share.account_id != account.id:
            raise AppError(403, "SHARE_NOT_ALLOWED", f"Phần này đã thuộc về {share.name}.")
        if share.closed:
            raise share_closed()
        debts.insert(conn, account.id, account.session_id, bill_id, person_id, now_ms())
        accounts.audit(conn, account, "debt_saved", bill_id=bill_id, person_id=person_id)
        return debt_out(debts.get_open(conn, account.id, bill_id, person_id)), True
