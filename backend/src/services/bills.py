import hashlib
import re
from dataclasses import replace
from sqlite3 import Connection
from urllib.parse import quote
from uuid import uuid4

from ..db import Database
from ..errors import AppError, bill_not_found, share_closed, share_not_found
from ..repositories import accounts, bills, notifications
from ..repositories.accounts import Account
from ..repositories.bills import Bill, Share
from ..schemas.api import BillCreated, BillIn, BillOut, PaymentData, PersonOut
from ..textutil import MAX_MONEY, same_name

_PERSON_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")  # không có dấu ":" vì mã thanh toán là billId:personId


def share_path(bill_id: str) -> str:
    return "/?bill=" + quote(bill_id, safe="")


def payment_for(bill: Bill, share: Share) -> PaymentData:
    return PaymentData(to=bill.owner, amount=share.remaining, memo=bill.title, ref=f"{bill.id}:{share.person_id}")


def bill_out(bill: Bill, account: Account) -> BillOut:
    people = []
    for share in bill.shares:
        unusual = share.status in ("partial", "overpaid")
        people.append(PersonOut(
            id=share.person_id, name=share.name, amount=share.amount, paid=share.closed, reminders=share.reminders,
            status=share.status if unusual else None, paid_amount=share.paid_amount if unusual else None,
            linked=True if share.account_id else None,
        ))
    return BillOut(id=bill.id, title=bill.title, owner=bill.owner, note=bill.note, total=bill.total, people=people,
                   occurred_at=bill.occurred_at, my_role=bill.role_of(account.id))


def require_bill(conn: Connection, account: Account, bill_id: str) -> Bill:
    bill = bills.get(conn, account.session_id, bill_id)
    if not bill:
        raise bill_not_found()
    return bill


def require_share(bill: Bill, person_id: str) -> Share:
    share = bill.share(person_id)
    if not share:
        raise share_not_found()
    return share


def _link(conn: Connection, account: Account, share: Share) -> Share:
    bills.link_share(conn, account.session_id, share, account.id, account.name)
    accounts.audit(conn, account, "share_linked", bill_id=share.bill_id, person_id=share.person_id, previous_name=share.name)
    return replace(share, account_id=account.id, name=account.name)


def claim_share(conn: Connection, account: Account, bill: Bill, share: Share) -> Share:
    """Tên trong bill chỉ là chữ, không so với database. Ai ghi nợ trước thì nhận phần đó, và tên đổi thành tên của họ.

    Mỗi tài khoản chỉ nhận một phần trong một bill.
    """
    if share.account_id:
        return share
    others = [item for item in bill.shares if item.person_id != share.person_id]
    mine = next((item for item in others if item.account_id == account.id), None)
    if mine:
        raise AppError(409, "SHARE_ALREADY_CLAIMED", f"Bạn đã nhận phần {mine.name} trong bill này nên không nhận thêm phần {share.name}. "
                       "Bạn vẫn có thể trả giúp.")
    named = next((item for item in others if not item.account_id and same_name(item.name, account.name)), None)
    if named and not same_name(share.name, account.name):
        raise AppError(409, "SHARE_NAME_EXISTS", f"Phần ghi tên {named.name} đã được trả." if named.closed
                       else f"Bill có phần ghi đúng tên {named.name}. Hãy quay lại và chọn phần đó.")
    return _link(conn, account, share)


def is_unlinked_namesake(account: Account, share: Share) -> bool:
    return not share.account_id and same_name(share.name, account.name)


def link_payer(conn: Connection, account: Account, share: Share) -> None:
    """Trả tiền thì chỉ gắn khi đúng tên. Khác tên là trả giúp, nên giữ nguyên tên trong bill."""
    if is_unlinked_namesake(account, share):
        _link(conn, account, share)


def _require_creator(bill: Bill, account: Account) -> None:
    if bill.created_by != account.id:
        raise AppError(403, "BILL_NOT_ALLOWED", "Chỉ người tạo hóa đơn mới dùng được thao tác này.")


def get(db: Database, account: Account, bill_id: str) -> BillOut:
    with db.read() as conn:
        return bill_out(require_bill(conn, account, bill_id), account)


def created(db: Database, account: Account) -> list[BillOut]:
    with db.read() as conn:
        return [bill_out(bill, account) for bill in bills.created_by(conn, account.id)]


def link(db: Database, account: Account, bill_id: str) -> str:
    with db.read() as conn:
        bill = require_bill(conn, account, bill_id)
        _require_creator(bill, account)
        return share_path(bill.id)


def _is_creator(draft: BillIn, account: Account, name: str) -> bool:
    """Phần của người tạo bill mang tên chủ bill hoặc tên tài khoản. Những người còn lại là người trả."""
    return same_name(name, draft.owner) or same_name(name, account.name)


def _validate(draft: BillIn, account: Account) -> None:
    def invalid(field: str) -> AppError:
        return AppError(422, "VALIDATION_ERROR",
                        "Kiểm tra tên, người chia và tổng các phần tiền trước khi tạo bill.", field)

    if not draft.title:
        raise invalid("title")
    if not draft.owner:
        raise invalid("owner")
    if not 1 <= draft.total <= MAX_MONEY:
        raise invalid("total")
    ids = [person.id for person in draft.people]
    if len(set(ids)) != len(ids) or not all(_PERSON_ID.fullmatch(item) for item in ids):
        raise invalid("people")
    for index, person in enumerate(draft.people):
        if not person.name:
            raise invalid(f"people.{index}.name")
        if person.amount < 1:
            raise invalid(f"people.{index}.amount")
    if all(_is_creator(draft, account, person.name) for person in draft.people):
        raise invalid("people")  # cần ít nhất một người trả khác người tạo bill
    if sum(person.amount for person in draft.people) != draft.total:
        raise invalid("people")


def create(db: Database, account: Account, draft: BillIn, key: str) -> tuple[BillCreated, bool]:
    """Trả (kết quả, có tạo mới hay không). Gửi lại cùng key và nội dung thì nhận lại bill đã tạo."""
    _validate(draft, account)
    request_hash = hashlib.sha256(draft.model_dump_json().encode()).hexdigest()
    with db.write() as conn:
        accounts.refresh(conn, account)
        saved = bills.find_key(conn, account.id, key)
        if saved:
            if saved["request_hash"] != request_hash:
                raise AppError(409, "IDEMPOTENCY_CONFLICT",
                               "Bill này đã được lưu trước khi bạn sửa. Mở Cần thu để xem bill đã lưu.")
            bill = require_bill(conn, account, saved["bill_id"])
        else:
            # Tên của người dùng khác không được làm chủ bill, vì tiền sẽ vào nhầm tài khoản.
            named = accounts.by_name(conn, account.session_id, draft.owner)
            if named and named.id != account.id:
                raise AppError(422, "OWNER_MISMATCH", f"{draft.owner} là người dùng khác. Đổi chủ bill thành {account.name}, "
                               f"hoặc tạo bill trên máy của {draft.owner}.", "owner")
            bill_id = str(uuid4())
            shares = []
            for person in draft.people:
                # Chỉ chắc chắn được người tạo bill. Tên khác chưa phải là tài khoản nào, dù trùng tên người dùng.
                creator = _is_creator(draft, account, person.name)
                shares.append(Share(
                    bill_id, person.id, person.name, person.amount, person.amount if person.paid else 0,
                    "paid" if person.paid else "open", 0, account.id if creator else None,
                ))
            bill = Bill(bill_id, draft.title, draft.owner, draft.note, draft.total, draft.occurred_at or None,
                        account.id, shares)
            bills.insert(conn, account.session_id, bill)
            bills.save_key(conn, account.id, key, request_hash, bill_id)
            accounts.audit(conn, account, "bill_created", bill_id=bill_id, total=bill.total)
    payments = {share.person_id: payment_for(bill, share) for share in bill.shares if not share.closed}
    return BillCreated(bill=bill_out(bill, account), link=share_path(bill.id), payments=payments), not saved


def remind(db: Database, account: Account, bill_id: str, person_id: str) -> BillOut:
    with db.write() as conn:
        accounts.refresh(conn, account)
        bill = require_bill(conn, account, bill_id)
        _require_creator(bill, account)
        share = require_share(bill, person_id)
        if share.closed:
            raise share_closed()
        if not share.account_id:
            raise AppError(409, "SHARE_NOT_LINKED", f"Bill mới ghi tên {share.name}, chưa biết là ai nên chưa nhắc được. "
                           f"Gửi link cho {share.name}. Khi họ bấm Ghi nợ, bạn sẽ nhắc được.")
        bills.add_reminder(conn, account.session_id, share, account.id)
        if share.account_id != account.id:
            notifications.add(conn, account.session_id, share, "reminder")
        accounts.audit(conn, account, "reminder_sent", bill_id=bill_id, person_id=person_id, channel="simulated")
        return bill_out(require_bill(conn, account, bill_id), account)
