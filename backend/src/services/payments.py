import re
from sqlite3 import Connection, Row
from uuid import uuid4

from ..ai.agent import Agent
from ..db import Database
from ..errors import AppError, share_closed
from ..repositories import accounts, bills, payments
from ..repositories.accounts import Account
from ..repositories.bills import Bill
from ..schemas.api import PrepareExternalIn, PrepareIn, PrepareManualIn, PreparedPayment, QrInfo, Receipt, TraceStep
from ..textutil import find_amounts, fold, money, nfc
from . import directory, trace, vietqr
from .bills import is_unlinked_namesake, link_payer, payment_for, require_bill, require_share
from .reconcile import apply_payment

_NEGATION = re.compile(
    r"\b(khong|dung|chua)\s+(?:(?:muon|can|phai|duoc|co|nen|voi|the)\s+)*(?:chuyen|tra|thanh toan|gui|quet)\b"
)


def is_negated(text: str) -> bool:
    """"đừng chuyển" là từ chối, còn "đúng, chuyển" hay "dùng ... chuyển" thì không. fold() giữ nguyên độ dài nên so được với câu gốc."""
    original = nfc(text).lower()
    return any(original[match.start(1):match.end(1)] not in ("đúng", "dùng") for match in _NEGATION.finditer(fold(text)))


def _unknown_recipient(field: str | None = None) -> AppError:
    return AppError(422, "RECIPIENT_NOT_FOUND",
                    "Từ chối chuyển tiền: người nhận chưa được khai báo trong database. Chưa có tiền nào bị trừ.", field)


def read_request(agent: Agent, request: str) -> tuple[set[int], str]:
    """Trả (các số tiền nghe được, provider). Gọi AI nên phải chạy trước khi mở transaction."""
    parsed, provider = agent.parse_payment(request)
    # Code luôn tự kiểm tra câu phủ định và số tiền, AI không bỏ qua được hai bước này.
    if not parsed.wants_transfer or is_negated(request):
        raise AppError(422, "INTENT_UNCLEAR", "Nhập yêu cầu chuyển tiền từ QR để tiếp tục.", "request")
    return {*find_amounts(request), *([parsed.amount] if parsed.amount is not None else [])}, provider


def _understood(heard: set[int], provider: str) -> TraceStep:
    said = " hoặc ".join(map(money, sorted(heard))) if heard else "câu không nêu số tiền"
    return TraceStep(stage="understand", text=f"{trace.provider(provider)} hiểu là lệnh chuyển tiền, số tiền nghe được: {said}.")


_HELD = "Lưu thẻ chờ xác nhận, chưa trừ tiền."


def _check_heard(heard: set[int], amount: int) -> None:
    other = sorted(heard - {amount})
    if other:
        raise AppError(422, "AMOUNT_MISMATCH",
                       f"QR ghi {money(amount)}, nhưng mình hiểu bạn muốn chuyển {' hoặc '.join(map(money, other))}. "
                       "Mình chưa tạo giao dịch nào. Nếu số tiền trên QR đúng, hãy nhắn \"Chuyển tiền theo QR\". "
                       "Nếu không, hãy hỏi lại người gửi mã.", "request")


def _block_own_bill(bill: Bill, account: Account) -> None:
    """Chủ bill là người nhận tiền, nên tự trả sẽ đánh dấu đã thu dù không ai trả."""
    if bill.created_by == account.id:
        raise AppError(409, "SELF_TRANSFER", "Bạn là người nhận tiền của bill này nên không thể tự trả cho mình. "
                       "Chưa có tiền nào được chuyển. Hãy gửi link bill cho người cần trả.")


def prepare(db: Database, agent: Agent, account: Account, body: PrepareIn) -> PreparedPayment:
    qr = body.qr
    heard, provider = read_request(agent, body.request)
    _check_heard(heard, qr.amount)

    payment_id = str(uuid4())
    with db.write() as conn:
        accounts.refresh(conn, account)
        bill_id, _, person_id = qr.ref.partition(":")
        bill = bills.get(conn, account.session_id, bill_id) if person_id else None
        if bill:
            _block_own_bill(bill, account)
            share = require_share(bill, person_id)
            if share.closed:
                raise share_closed()
            expected = payment_for(bill, share)
            for field in ("to", "amount", "memo"):
                if getattr(qr, field) != getattr(expected, field):
                    raise AppError(409, "QR_MISMATCH", "QR không khớp với hóa đơn. Mở lại phần tiền rồi thử lại.", f"qr.{field}")
        elif not payments.is_demo_payee(conn, qr.ref, qr.to, qr.amount, qr.memo):
            raise _unknown_recipient("qr.to")
        payments.insert_intent(
            conn, id=payment_id, session_id=account.session_id, account_id=account.id, payee=qr.to, amount=qr.amount,
            memo=qr.memo, ref=qr.ref, source=body.source,
            bill_id=bill.id if bill else None, person_id=person_id if bill else None,
        )
    mine = bool(bill) and (share.account_id == account.id or is_unlinked_namesake(account, share))
    payee = f"QR khớp phần của {share.name} trong bill, người nhận {qr.to} là chủ bill" if bill else f"người nhận {qr.to} có trong danh sách demo"
    check = TraceStep(stage="check", text=f"Code đối chiếu: QR ghi {money(qr.amount)}, khớp câu nhắn; {payee}. {_HELD}")
    return PreparedPayment(**qr.model_dump(), payment_id=payment_id, provider=provider,
                           share_of=share.name if bill else None, helping=True if bill and not mine else None,
                           trace=[_understood(heard, provider), check])


def inspect_qr(db: Database, session_id: str, payload: str, account_id: str = "") -> QrInfo:
    result = vietqr.read(payload)
    if isinstance(result, vietqr.Unsupported):
        return QrInfo(kind="unsupported", label=result.label, message=result.message)
    with db.read() as conn:
        match = directory.find_recipient(conn, session_id, result)
    differs = bool(match and result.recipient and fold(result.recipient).split() != fold(match["name"]).split())
    return QrInfo(
        matched_name=match["name"] if match else None, is_self=True if match and match["id"] == account_id else None,
        name_differs=differs or None,
        kind="transfer", label=f"{result.bank_name} · {result.safe_account}", bank_name=result.bank_name,
        account_number=result.account_number, account_type="card" if result.is_card else "account",
        amount=result.amount, memo=result.memo, recipient=result.recipient,
    )


def prepare_external(db: Database, agent: Agent, account: Account, body: PrepareExternalIn) -> PreparedPayment:
    """Đọc lại QR gốc, không dùng ngân hàng hay số tài khoản do trình duyệt gửi lên."""
    qr = vietqr.read(body.payload)
    if isinstance(qr, vietqr.Unsupported):
        raise AppError(422, "QR_UNSUPPORTED", qr.message, "payload")
    # Số tiền và nội dung có sẵn trong QR thì không được sửa.
    if qr.amount and body.amount not in (None, qr.amount):
        raise AppError(409, "QR_MISMATCH", f"QR ghi {money(qr.amount)}, không thể đổi số tiền.", "amount")
    if qr.memo and body.memo not in ("", qr.memo):
        raise AppError(409, "QR_MISMATCH", "QR đã có nội dung chuyển khoản, không thể đổi.", "memo")
    amount, provider, source, steps = qr.amount or body.amount, "code", "upload", []
    if body.request:
        heard, provider = read_request(agent, body.request)
        source, steps = "messages", [_understood(heard, provider)]
        if qr.amount:
            _check_heard(heard, qr.amount)
        elif len(heard) > 1:
            raise AppError(422, "AMOUNT_MISMATCH", "Câu có nhiều số tiền khác nhau. Nhập lại một số tiền cần chuyển.", "request")
        else:
            amount = next(iter(heard), None)
    if not amount:
        # Kiểm tra người nhận trước, để không hỏi số tiền cho một tài khoản sẽ bị từ chối.
        with db.read() as conn:
            _require_recipient(conn, account, qr, "payload")
        raise AppError(422, "AMOUNT_REQUIRED", "QR không có số tiền. Nhập số tiền cần chuyển.", "amount")
    prepared = _prepare_bank(db, account, qr, amount, qr.memo or body.memo, source, "payload", provider)
    prepared.trace = [*steps, TraceStep(stage="check", text=(
        f"Code đọc lại QR gốc: {prepared.bank_name} · {prepared.account_number}, {money(amount)}; "
        f"người nhận {prepared.to} có trong database (lấy tên từ database, không theo QR). {_HELD}"))]
    return prepared


def prepare_manual(db: Database, account: Account, body: PrepareManualIn) -> PreparedPayment:
    """Chuyển tới ngân hàng và số tài khoản người dùng tự nhập."""
    bank_bin = vietqr.find_bin(body.bank_name)
    if not bank_bin:
        raise AppError(422, "BANK_UNSUPPORTED", "Chọn một ngân hàng trong danh sách.", "bankName")
    number = re.sub(r"\s", "", body.account_number)
    if not re.fullmatch(r"[A-Za-z0-9]{4,32}", number):
        raise AppError(422, "VALIDATION_ERROR", "Số tài khoản gồm 4 đến 32 chữ cái không dấu hoặc chữ số.", "accountNumber")
    target = vietqr.Transfer(bank_bin, number, False, None, None, None)
    return _prepare_bank(db, account, target, body.amount, body.memo, "manual", "accountNumber")


def _require_recipient(conn: Connection, account: Account, target: vietqr.Transfer, field: str) -> Row:
    """Người nhận phải có trong database của phiên và không phải chính người chuyển."""
    match = directory.find_recipient(conn, account.session_id, target)
    if not match:
        raise _unknown_recipient(field)
    if match["id"] == account.id:
        raise AppError(409, "SELF_TRANSFER", "Đây là tài khoản của bạn. Hãy chọn tài khoản của người khác.", field)
    return match


def _prepare_bank(db: Database, account: Account, target: vietqr.Transfer, amount: int, memo: str | None,
                  source: str, field: str, provider: str = "code") -> PreparedPayment:
    payment_id = str(uuid4())
    details = {
        "memo": memo or "Chuyển tiền", "ref": "vietqr:" + target.bank_bin,
        "bank_name": target.bank_name, "account_number": target.safe_account,
    }
    with db.write() as conn:
        accounts.refresh(conn, account)
        # Luôn dùng tên trong database, không dùng tên ghi trong QR hay do trình duyệt gửi lên.
        match = _require_recipient(conn, account, target, field)
        payments.insert_intent(conn, id=payment_id, session_id=account.session_id, account_id=account.id,
                               payee=match["name"], amount=amount, source=source,
                               payee_account_id=match["id"], **details)
    return PreparedPayment(to=match["name"], amount=amount, payment_id=payment_id, provider=provider,
                           recipient_verified=False, recipient_matched=True, **details)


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
            share = receiver = None
            if intent["bill_id"]:
                bill = require_bill(conn, account, intent["bill_id"])
                _block_own_bill(bill, account)  # ví dụ thẻ được tạo trước khi có quy tắc này
                share, receiver = require_share(bill, intent["person_id"]), bill.created_by
                if share.closed:
                    raise share_closed()
                if share.remaining != intent["amount"]:
                    raise AppError(409, "AMOUNT_MISMATCH", "Số tiền còn phải trả đã thay đổi. Đọc lại QR rồi thử lại.")
            elif intent["payee_account_id"]:
                # Thông tin người nhận có thể đã bị sửa hoặc xóa sau khi thẻ xác nhận được tạo.
                bank_bin = intent["ref"].removeprefix("vietqr:")
                match = directory.find(conn, account.session_id, bank_bin, intent["account_number"])
                if not match or (match["id"], match["name"]) != (intent["payee_account_id"], intent["payee"]):
                    raise AppError(409, "RECIPIENT_CHANGED", "Thông tin người nhận đã thay đổi. Tạo lại giao dịch rồi thử lại.")
                receiver = match["id"]
            elif not payments.is_demo_payee(conn, intent["ref"], intent["payee"], intent["amount"], intent["memo"]):
                raise _unknown_recipient()  # ví dụ thẻ được tạo trước khi có quy tắc này
            if current.balance < intent["amount"]:
                raise AppError(409, "INSUFFICIENT_BALANCE", f"Số dư không đủ. Ví còn {money(current.balance)}.")
            if share:
                link_payer(conn, current, share)
            accounts.add_balance(conn, account.id, -intent["amount"])
            if receiver:
                accounts.add_balance(conn, receiver, intent["amount"])
            outcome = apply_payment(conn, account.session_id, share, intent["amount"], "wallet") if share else "receipt"
            target = f' · {intent["bank_name"]} {intent["account_number"]}' if intent["bank_name"] else ""
            payments.insert_transaction(
                conn, session_id=account.session_id, id=transaction_id, origin="wallet", payer_account_id=account.id,
                payee_account_id=receiver, amount=intent["amount"], content=f'{intent["memo"]} {intent["ref"]}{target}',
                bill_id=intent["bill_id"], person_id=intent["person_id"], outcome=outcome,
            )
            payments.complete_intent(conn, payment_id, transaction_id)
            accounts.audit(conn, account, "payment_confirmed", payment_id=payment_id,
                           transaction_id=transaction_id, amount=intent["amount"], outcome=outcome)
        return Receipt(to=intent["payee"], amount=intent["amount"], memo=intent["memo"], ref=intent["ref"],
                       payment_id=payment_id, transaction_id=transaction_id,
                       bank_name=intent["bank_name"], account_number=intent["account_number"],
                       recipient_verified=False if intent["bank_name"] else None,
                       recipient_matched=True if intent["payee_account_id"] else None,
                       trace=[TraceStep(stage="pay", text=(
                           f'Code trừ {money(intent["amount"])} khỏi ví {account.name}, cộng cho {intent["payee"]}, '
                           f'mã giao dịch {transaction_id}.' + (" Bill cập nhật phần đã trả." if intent["bill_id"] else "")
                           + " Gửi lại cũng chỉ nhận biên lai này, không trừ hai lần."))])
