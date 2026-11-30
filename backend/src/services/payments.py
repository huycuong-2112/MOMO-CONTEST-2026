import re
from uuid import uuid4

from ..ai.agent import Agent
from ..db import Database
from ..errors import AppError, share_closed
from ..repositories import accounts, bills, payments
from ..repositories.accounts import Account
from ..schemas.api import PrepareIn, PreparedPayment, Receipt
from ..textutil import find_amounts, fold, money, nfc
from .bills import payment_for, require_bill, require_share
from .reconcile import apply_payment

_NEGATION = re.compile(
    r"\b(khong|dung|chua)\s+(?:(?:muon|can|phai|duoc|co|nen|voi|the)\s+)*(?:chuyen|tra|thanh toan|gui|quet)\b"
)


def is_negated(text: str) -> bool:
    """"đừng chuyển" là từ chối, còn "đúng, chuyển" hay "dùng ... chuyển" thì không. fold() giữ nguyên độ dài nên so được với câu gốc."""
    original = nfc(text).lower()
    return any(original[match.start(1):match.end(1)] not in ("đúng", "dùng") for match in _NEGATION.finditer(fold(text)))


def prepare(db: Database, agent: Agent, account: Account, body: PrepareIn) -> PreparedPayment:
    qr = body.qr
    parsed, provider = agent.parse_payment(body.request)  # gọi AI trước khi mở transaction
    # Code luôn tự kiểm tra câu phủ định và số tiền, AI không bỏ qua được hai bước này.
    if not parsed.wants_transfer or is_negated(body.request):
        raise AppError(422, "INTENT_UNCLEAR", "Nhập yêu cầu chuyển tiền từ QR để tiếp tục.", "request")
    heard = find_amounts(body.request) + ([parsed.amount] if parsed.amount is not None else [])
    if any(amount != qr.amount for amount in heard):
        raise AppError(422, "AMOUNT_MISMATCH", f"QR ghi {money(qr.amount)}. Kiểm tra số tiền rồi gửi lại.", "request")

    payment_id = str(uuid4())
    with db.write() as conn:
        accounts.refresh(conn, account)
        bill_id, _, person_id = qr.ref.partition(":")
        bill = bills.get(conn, account.session_id, bill_id) if person_id else None
        if bill:
            share = require_share(bill, person_id)
            if share.closed:
                raise share_closed()
            expected = payment_for(bill, share)
            for field in ("to", "amount", "memo"):
                if getattr(qr, field) != getattr(expected, field):
                    raise AppError(409, "QR_MISMATCH", "QR không khớp với hóa đơn. Mở lại phần tiền rồi thử lại.", f"qr.{field}")
        payments.insert_intent(
            conn, id=payment_id, session_id=account.session_id, account_id=account.id, payee=qr.to, amount=qr.amount,
            memo=qr.memo, ref=qr.ref, source=body.source,
            bill_id=bill.id if bill else None, person_id=person_id if bill else None,
        )
    return PreparedPayment(**qr.model_dump(), payment_id=payment_id, provider=provider)


def confirm(db: Database, account: Account, payment_id: str) -> Receipt:
    """Chuyển tiền mô phỏng theo thông tin đã lưu. Gửi lại thì nhận lại biên lai cũ."""
    with db.write() as conn:
        current = accounts.refresh(conn, account)
        intent = payments.get_intent(conn, account.id, payment_id)
        if not intent:
            raise AppError(404, "PAYMENT_NOT_FOUND", "Không tìm thấy yêu cầu chuyển tiền này. Đọc lại QR rồi thử lại.")
        transaction_id = intent["transaction_id"]
        if not transaction_id:
            transaction_id = "txn-" + str(uuid4())
            share = creator = None
            if intent["bill_id"]:
                bill = require_bill(conn, account, intent["bill_id"])
                share, creator = require_share(bill, intent["person_id"]), bill.created_by
                if share.closed:
                    raise share_closed()
                if share.remaining != intent["amount"]:
                    raise AppError(409, "AMOUNT_MISMATCH", "Số tiền còn phải trả đã thay đổi. Đọc lại QR rồi thử lại.")
            if current.balance < intent["amount"]:
                raise AppError(409, "INSUFFICIENT_BALANCE", f"Số dư không đủ. Ví còn {money(current.balance)}.")
            accounts.add_balance(conn, account.id, -intent["amount"])
            if creator:
                accounts.add_balance(conn, creator, intent["amount"])
            outcome = apply_payment(conn, account.session_id, share, intent["amount"], "wallet") if share else "receipt"
            payments.insert_transaction(
                conn, session_id=account.session_id, id=transaction_id, origin="wallet", payer_account_id=account.id,
                payee_account_id=creator, amount=intent["amount"], content=f'{intent["memo"]} {intent["ref"]}',
                bill_id=intent["bill_id"], person_id=intent["person_id"], outcome=outcome,
            )
            payments.complete_intent(conn, payment_id, transaction_id)
            accounts.audit(conn, account, "payment_confirmed", payment_id=payment_id,
                           transaction_id=transaction_id, amount=intent["amount"], outcome=outcome)
        return Receipt(to=intent["payee"], amount=intent["amount"], memo=intent["memo"], ref=intent["ref"],
                       payment_id=payment_id, transaction_id=transaction_id)
