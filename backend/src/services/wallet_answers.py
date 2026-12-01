"""Câu trả lời của Agent bằng dữ liệu của đúng một tài khoản.

`account` luôn lấy từ token của máy, không lấy từ câu chat hay kết quả của AI. Mọi truy vấn ở đây đều lọc theo
`account.id`, nên AI hiểu sai cũng không đọc được dữ liệu riêng của người khác. AI chỉ chọn loại câu hỏi và bộ lọc.
"""
import json
import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from sqlite3 import Connection, Row
from typing import TypeVar

from ..ai.types import Missing, Order, Question, QuestionKind
from ..db import now_ms
from ..repositories import accounts, bills, debts, messages, notifications, payments, users
from ..repositories.accounts import Account
from ..repositories.bills import Bill, Share
from ..repositories.debts import Debt
from ..textutil import fold, is_self, mentions, money, name_key, nfc, same_name
from . import periods
from .periods import VIETNAM, Span, UnclearPeriod

MAX_LINES = 8
T = TypeVar("T")

_DUE = re.compile(r"(?<!\w)(?:thời\s+hạn|đến\s+hạn|quá\s+hạn|hết\s+hạn|trễ\s+hạn|hạn\s+(?:chót|cuối|trả|thanh\s+toán|nợ)|deadline"
                  r"|(?:khi\s+nào|bao\s+giờ|ngày\s+nào)\s+(?:\S+\s+)?(?:phải|cần)\s+trả)(?!\w)")
TIME_WORD = re.compile(r"(?<!\w)(?:nay|hôm|ngày|tuần|tháng|quý|năm|hom|ngay|tuan|thang|quy)(?!\w)")
_ONLY_TIME = re.compile(r"(?:ngay|tuan|thang|quy|nam|hom)\s+[\w/.-]+")  # bill tên "Tháng 12" không che mất thời gian trong câu
_ORDERS = {
    Order.LARGEST: re.compile(r"(?:nhiều|lớn|cao)\s+nhất"), Order.SMALLEST: re.compile(r"(?:ít|nhỏ|thấp)\s+nhất"),
    Order.OLDEST: re.compile(r"(?:cũ|lâu|sớm)\s+nhất"), Order.NEWEST: re.compile(r"(?:mới|gần)\s+(?:đây\s+)?nhất"),
}
# Các từ chỉ chung, không đủ để coi là tên của một bill.
_GENERIC = {"bill", "hoa don", "cac bill", "cac hoa don", "khoan", "tien", "no", "link", "link bill", "bill vua tao", "bill moi nhat"}


@dataclass(frozen=True)
class Filter:
    people: list[str] = field(default_factory=list)
    titles: list[str] = field(default_factory=list)
    span: Span | None = None  # None là mọi thời gian
    unclear_period: bool = False
    order: Order = Order.DEFAULT
    limit: int = MAX_LINES
    missing: set[Missing] = field(default_factory=set)
    full: bool = False  # đủ chi tiết cho AI đọc, không rút gọn như khi hiện trên máy


def _known_names(conn: Connection, account: Account) -> list[str]:
    return [*(row["owner"] for row in bills.shares_of(conn, account.id)), *(row["name"] for row in messages.conversations(conn, account.id)),
            *(name for row in payments.history(conn, account.session_id, account.id) if (name := _counterparty(row, account))),
            *(share.name for bill in bills.created_by(conn, account.id) for share in bill.shares),
            *(debt.recipient for debt in debts.open_for(conn, account.id))]


def _known_titles(conn: Connection, account: Account) -> list[str]:
    return [*(row["title"] for row in bills.shares_of(conn, account.id)), *(bill.title for bill in bills.created_by(conn, account.id)),
            *(debt.title for debt in debts.open_for(conn, account.id))]


def _found_in(text: str, known: Sequence[str]) -> list[str]:
    """Bộ luật không tách được tên, nên tìm các tên có trong dữ liệu của chính người hỏi."""
    found = [name for name in {name_key(name): name for name in known}.values() if mentions(text, [name])]
    # Nói "Mai 2" thì không tính thêm người tên "Mai".
    return [name for name in found
            if not any(name_key(name) != name_key(other) and mentions(other, [name]) for other in found)]


def read_filter(conn: Connection, account: Account, question: Question, text: str, earlier: Sequence[str], by_rules: bool) -> Filter:
    """Chỉ nhận tên và khoảng thời gian người dùng đã nói. Thông tin đọc được từ câu gốc luôn được ưu tiên."""
    said, all_said = nfc(text).lower(), [text, *earlier]
    if by_rules:
        people, titles = _found_in(text, _known_names(conn, account)), _found_in(text, _known_titles(conn, account))
    else:
        def spoken(values: Sequence[str]) -> list[str]:
            return [value for value in values if any(mentions(fold(line), [fold(value)]) for line in all_said)]

        people, titles = spoken(question.people), spoken(question.titles)
    people = [name for name in people if not is_self(name) and not same_name(name, account.name)]
    # Tên bill có thể chứa thời gian, như "Tiền nhà tháng 11". Khi đó đây là tên, không phải bộ lọc.
    named = _named_titles(conn, account, text)
    titles = [title for title in titles if fold(title).strip() not in _GENERIC
              and (any(_matches(name, [title], [], partly=True) for name in named) or not is_time(title))]
    span, unclear = _read_span(question, text, earlier, named)

    missing = set(question.missing) if not by_rules else set()
    # Chỉ nói thiếu hạn trả khi câu thật sự hỏi, không tin riêng AI.
    missing -= {Missing.DUE_DATE}
    if _DUE.search(said):
        missing.add(Missing.DUE_DATE)
    order = next((value for value, pattern in _ORDERS.items() if pattern.search(said)), question.order)
    limit = min(question.limit, MAX_LINES) if question.limit and question.limit > 0 else MAX_LINES
    return Filter(people, titles, span, unclear, order, limit, missing)


def asks_due_date(text: str) -> bool:
    return bool(_DUE.search(nfc(text).lower()))


def said_span(conn: Connection, account: Account, text: str) -> Span | None:
    """Khoảng thời gian trong câu, bỏ qua thời gian nằm trong tên bill của người hỏi."""
    return periods.parse(_without_titles(text, _named_titles(conn, account, text)), now_ms())


def _named_titles(conn: Connection, account: Account, text: str) -> list[str]:
    return [title for title in _found_in(text, _known_titles(conn, account)) if not _ONLY_TIME.fullmatch(fold(title).strip())]


def _without_titles(text: str, named: Sequence[str]) -> str:
    asked = nfc(text)
    for title in sorted(named, key=len, reverse=True):
        asked = re.sub(rf"(?<!\w){re.escape(nfc(title).strip())}(?!\w)", " ", asked, flags=re.IGNORECASE)
    return asked


def is_time(text: str) -> bool:
    try:
        return periods.parse(text, now_ms()) is not None
    except UnclearPeriod:
        return True


def _read_span(question: Question, text: str, earlier: Sequence[str], named: Sequence[str]) -> tuple[Span | None, bool]:
    """Trả (khoảng thời gian, có phải hỏi lại không). Ngày luôn do code đọc từ câu của người dùng, không lấy từ AI."""
    asked = _without_titles(text, named)
    try:
        span = periods.parse(asked, now_ms())
        if span is None and question.has_period:
            # Câu nối tiếp như "chi tiết hơn đi" dùng khoảng thời gian ở câu gần nhất có nói tới.
            span = next((found for line in reversed(earlier) if (found := periods.parse(line, now_ms()))), None)
            if span is None and TIME_WORD.search(asked.lower()):
                return None, True  # AI thấy có thời gian nhưng code chưa đọc được
    except UnclearPeriod:
        return None, True
    return (None if span is periods.EVERYTHING else span), False


_PRIVATE = (r"(?:số\s+dư|ví|tài\s+khoản|thông\s+tin|hồ\s+sơ|số\s+điện\s+thoại|sđt|email|stk|lịch\s+sử|giao\s+dịch|thống\s+kê|thông\s+báo)"
            r"(?:\s+\S+){0,2}?")


def asks_about_others(conn: Connection, account: Account, question: Question, text: str) -> bool:
    """Câu hỏi dữ liệu riêng của người khác, như "số dư của Mai" hay "Mai nợ ai". Chỉ dùng để từ chối thay vì trả lời nhầm.

    Quyền xem không dựa vào hàm này, vì các truy vấn đã lọc theo tài khoản.
    """
    said = nfc(text).lower()
    people = [name for name in question.people if not is_self(name) and not same_name(name, account.name)]
    if question.kind in (QuestionKind.BALANCE, QuestionKind.PROFILE) and any(mentions(text, [name]) for name in people):
        return True
    others = [row["name"] for row in accounts.list_all(conn, account.session_id) if row["id"] != account.id]
    # Bỏ tên của người hỏi trước, để máy "Mai 2" không bị hiểu thành hỏi về "Mai".
    said = re.sub(rf"(?<!\w){re.escape(name_key(account.name))}(?!\w)", "tôi", said)
    names = "|".join(re.escape(name_key(name)) for name in sorted({*others, *people}, key=len, reverse=True))
    if not names:
        return False
    who, me = rf"(?<!\w)(?:{names})(?!\w)", r"(?:tôi|mình|tui|tớ|tao|toi)(?!\w)"
    owes = r"\s+(?:(?:còn|đang|có|vẫn|hiện)\s+)*nợ\s+"
    return any(re.search(pattern, said) for pattern in (
        rf"(?<!\w){_PRIVATE}\s+(?:của\s+)?{who}", rf"{who}\s+(?:còn|có|đang\s+có)\s+bao\s+nhiêu\s+tiền",
        rf"{who}{owes}(?:những\s+)?ai(?!\w)", rf"{who}{owes}(?:tiền\s+)?(?!{me}){who}", rf"(?<!\w)ai{owes}(?:tiền\s+)?{who}",
    ))


# ---- Thời gian, theo giờ Việt Nam
def _local(ms: int) -> datetime:
    return datetime.fromtimestamp(ms / 1000, VIETNAM)


def _when(ms: int) -> str:
    moment = _local(ms)
    days = (_local(now_ms()).date() - moment.date()).days
    return f"{moment:%d/%m/%Y %H:%M} ({f'{days} ngày trước' if days > 0 else 'hôm nay'})"


def _in_period(ms: int, wanted: Filter) -> bool:
    return wanted.span is None or wanted.span.contains(ms)


# ---- Lọc và viết danh sách
def _matches(value: str, wanted: Sequence[str], known: Sequence[str], partly: bool = False) -> bool:
    """Ưu tiên đúng dấu. Không có tên nào đúng dấu thì mới so không dấu, ví dụ gõ "cuong"."""
    for item in wanted:
        if same_name(value, item):
            return True
        if not any(same_name(other, item) for other in known):
            if fold(value).strip() == fold(item).strip() or (partly and mentions(fold(value), [fold(item)])):
                return True
    return False


def _pick(items: list[T], wanted: Filter, name: Callable[[T], str], title: Callable[[T], str], at: Callable[[T], int]) -> list[T]:
    if wanted.people:
        known = [name(item) for item in items]
        items = [item for item in items if _matches(name(item), wanted.people, known)]
    if wanted.titles:
        known = [title(item) for item in items]
        items = [item for item in items if _matches(title(item), wanted.titles, known, partly=True)]
    return [item for item in items if _in_period(at(item), wanted)]


def _sort(items: list[T], wanted: Filter, amount: Callable[[T], int], at: Callable[[T], int], default: Order) -> list[T]:
    order = default if wanted.order == Order.DEFAULT else wanted.order
    key = amount if order in (Order.LARGEST, Order.SMALLEST) else at
    return sorted(items, key=key, reverse=order in (Order.LARGEST, Order.NEWEST))


def _scope(wanted: Filter, person: str = "của", when: str = "tạo bill") -> str:
    """Nhắc lại bộ lọc để người hỏi biết câu trả lời tính những gì."""
    return ((f" {person} {', '.join(wanted.people)}" if wanted.people else "")
            + (f" trong bill {', '.join(wanted.titles)}" if wanted.titles else "")
            + (f", {when} trong {wanted.span.label}" if wanted.span else ""))


def _lines(lines: list[str], limit: int) -> str:
    hidden = len(lines) - limit
    return "".join("\n• " + line for line in lines[:limit]) + (f"\nVà {hidden} mục khác." if hidden > 0 else "")


def _unpaid(conn: Connection, account: Account, wanted: Filter) -> list[tuple[Share, Bill]]:
    return _pick([(share, bill) for bill in bills.created_by(conn, account.id) for share in bill.shares if share.remaining],
                 wanted, lambda part: part[0].name, lambda part: part[1].title, lambda part: part[1].created_at)


def _saved(conn: Connection, account: Account, wanted: Filter) -> list[Debt]:
    return _pick(debts.open_for(conn, account.id), wanted, lambda debt: debt.recipient, lambda debt: debt.title, lambda debt: debt.saved_at)


def totals(conn: Connection, account: Account, kind: QuestionKind, wanted: Filter) -> list[tuple[str, int]]:
    """Các tổng để code tính tiếp. Cùng cách lọc với câu trả lời."""
    if kind == QuestionKind.RECEIVABLES:
        return [("Cần thu", sum(share.remaining for share, _ in _unpaid(conn, account, wanted)))]
    if kind == QuestionKind.DEBTS:
        return [("Cần trả", sum(debt.amount for debt in _saved(conn, account, wanted)))]
    if kind == QuestionKind.BALANCE:
        return [("Số dư hiện tại", accounts.refresh(conn, account).balance)]
    if kind == QuestionKind.CASHFLOW:
        rows = _transactions(conn, account, wanted)
        sent = sum(row["amount"] for row in rows if row["payer_account_id"] == account.id)
        return [("Tiền vào", sum(row["amount"] for row in rows) - sent), ("Tiền ra", sent)]
    return []


def receivables(conn: Connection, account: Account, wanted: Filter) -> str:
    parts = _unpaid(conn, account, wanted)
    if not parts:
        return f"Mình không thấy khoản cần thu nào{_scope(wanted)}." if _scope(wanted) else "Hiện chưa có khoản nào cần thu."
    groups: dict[str, list] = {}
    for part in _sort(parts, wanted, lambda part: part[0].remaining, lambda part: part[1].created_at, Order.OLDEST):
        groups.setdefault(name_key(part[0].name), []).append(part)
    ranked = _sort(list(groups.values()), wanted, lambda group: sum(share.remaining for share, _ in group),
                   lambda group: group[0][1].created_at, Order.LARGEST)

    def detail(share, bill: Bill) -> str:
        return (f"{bill.title}, tạo {_when(bill.created_at)}" + (f", đã trả {money(share.paid_amount)}" if share.paid_amount else "")
                + (f", đã nhắc {share.reminders} lần" if share.reminders else ""))

    lines = []
    for group in ranked:
        total = sum(share.remaining for share, _ in group)
        shown = [("" if len(group) == 1 else f"{money(share.remaining)}: ") + detail(share, bill) for share, bill in group[:MAX_LINES]]
        more = [f"và {len(group) - MAX_LINES} khoản khác"] if len(group) > MAX_LINES else []
        lines.append(f"{group[0][0].name}: {money(total)}" + "".join("\n   – " + line for line in (*shown, *more)))
    total = sum(share.remaining for share, _ in parts)
    return f"Bạn còn cần thu {money(total)}{_scope(wanted)}:" + _lines(lines, wanted.limit)


def owed(conn: Connection, account: Account, wanted: Filter) -> str:
    saved = _saved(conn, account, wanted)
    # Phần đã gắn với người hỏi nhưng chưa ghi nợ: nói riêng, để tổng vẫn khớp với màn Cần trả.
    unsaved = _unsaved(conn, account, wanted)
    extra = "\n\nPhần của bạn chưa ghi nợ nên chưa tính vào Cần trả:" + _lines(
        [f"{row['title']}: {money(row['remaining'])} cho {row['owner']}\n   – bill tạo {_when(row['created_at'])}"
         + (f", được nhắc {row['reminders']} lần" if row["reminders"] else "") for row in unsaved], MAX_LINES) if unsaved else ""
    if not saved:
        return (f"Mình không thấy khoản cần trả nào{_scope(wanted, 'với', 'ghi nợ')}." if _scope(wanted, "với")
                else "Hiện chưa có khoản nào cần trả.") + extra
    saved = _sort(saved, wanted, lambda debt: debt.amount, lambda debt: debt.saved_at, Order.NEWEST)
    recipients = list(dict.fromkeys(debt.recipient for debt in saved))
    scope = _scope(Filter(titles=wanted.titles, span=wanted.span), when="ghi nợ")
    return f"Bạn cần trả {', '.join(recipients)}, tổng {money(sum(debt.amount for debt in saved))}{scope}:" + _lines([
        f"{debt.title}: {money(debt.amount)} cho {debt.recipient}\n   – ghi nợ {_when(debt.saved_at)}"
        + (f", được nhắc {debt.reminders} lần" if debt.reminders else "")
        for debt in saved], wanted.limit) + extra


def _joined(conn: Connection, account: Account, wanted: Filter) -> list[Row]:
    return _pick(bills.shares_of(conn, account.id), wanted, lambda row: row["owner"], lambda row: row["title"], lambda row: row["created_at"])


def _unsaved(conn: Connection, account: Account, wanted: Filter) -> list[Row]:
    return [row for row in _joined(conn, account, wanted) if row["remaining"] and not row["saved"]]


def joined_bills(conn: Connection, account: Account, wanted: Filter) -> str:
    """Chỉ nêu phần của người hỏi, không nêu phần của những người khác trong bill."""
    rows = _joined(conn, account, wanted)
    if not rows:
        return (f"Mình không thấy phần nào của bạn trong bill người khác tạo{_scope(wanted, 'của')}." if _scope(wanted)
                else "Bạn chưa có phần nào trong bill người khác tạo.")
    rows = _sort(rows, wanted, lambda row: row["amount"], lambda row: row["created_at"], Order.NEWEST)

    def status(row: Row) -> str:
        if row["status"] in ("paid", "overpaid"):
            return "đã trả"
        return (f"còn {money(row['remaining'])}" if row["paid_amount"] else "chưa trả") + (", đã ghi nợ" if row["saved"] else ", chưa ghi nợ")

    return f"Bạn có phần trong {len(rows)} bill do người khác tạo{_scope(wanted)}:" + _lines([
        f"{row['title']} của {row['owner']}: phần của bạn {money(row['amount'])}, {status(row)}\n   – tổng bill {money(row['total'])}, tạo {_when(row['created_at'])}"
        + (f", thời gian chi {row['occurred_at']}" if row["occurred_at"] else "")
        + (f", được nhắc {row['reminders']} lần" if row["reminders"] else "") for row in rows], wanted.limit)


def my_messages(conn: Connection, account: Account, wanted: Filter) -> str:
    """Chỉ gồm tin do người hỏi gửi hoặc nhận. Xem ở đây không đánh dấu là đã đọc."""
    chats = messages.conversations(conn, account.id)
    if not wanted.people:
        chats = [chat for chat in chats if _in_period(chat["created_at"], wanted)]
        if not chats:
            return f"Mình không thấy cuộc trò chuyện nào{_scope(Filter(span=wanted.span), when='có tin mới nhất')}."
        return f"Bạn có {len(chats)} cuộc trò chuyện{_scope(Filter(span=wanted.span), when='có tin mới nhất')}. Tin mới nhất:" + _lines([
            f"{chat['name']}: {'Bạn: ' if chat['sender_id'] == account.id else ''}{_short(chat['text'])}\n   – {_when(chat['created_at'])}"
            + (f", {chat['unread']} tin chưa đọc" if chat["unread"] else "") for chat in chats], wanted.limit)
    known = [chat["name"] for chat in chats]
    found = [(chat["name"], row) for chat in chats if _matches(chat["name"], wanted.people, known)
             for row in messages.between(conn, account.id, chat["other_id"], -1) if _in_period(row["created_at"], wanted)]
    only = Filter(people=wanted.people, span=wanted.span)
    if not found:
        return f"Mình không thấy tin nhắn nào giữa bạn và {', '.join(wanted.people)}{_scope(Filter(span=wanted.span), when='gửi')}."
    found.sort(key=lambda item: item[1]["id"], reverse=wanted.order != Order.OLDEST)
    return f"Có {len(found)} tin nhắn{_scope(only, 'giữa bạn và', 'gửi')}:" + _lines([
        f"{'Bạn gửi ' + name if row['sender_id'] == account.id else name}: {_short(row['text'])}{' (kèm mã QR)' if row['qr'] and row['text'] else ''}"
        f"\n   – {_when(row['created_at'])}" for name, row in found], wanted.limit if wanted.full else min(wanted.limit, 5))


def _short(text: str) -> str:
    text = " ".join(text.split())
    return (text[:160] + "…" if len(text) > 160 else text) or "Mã QR"


def my_notices(conn: Connection, account: Account, wanted: Filter) -> str:
    rows = _pick(notifications.list_for(conn, account.id), wanted, lambda row: row["owner"], lambda row: row["title"], lambda row: row["created_at"])
    if not rows:
        return f"Mình không thấy thông báo nào{_scope(wanted, 'từ', 'nhận')}." if _scope(wanted, "từ") else "Bạn chưa có thông báo nào."
    rows = _sort(rows, wanted, lambda row: row["remaining"], lambda row: row["created_at"], Order.NEWEST)
    return f"{len(rows)} thông báo gần nhất của bạn{_scope(wanted, 'từ', 'nhận')}:" + _lines([
        f"{row['owner']} {'nhắc bạn trả' if row['kind'] == 'reminder' else 'gửi bill'} {row['title']}: "
        + ("đã thanh toán" if row["status"] in ("paid", "overpaid") else f"còn {money(row['remaining'])}")
        + f"\n   – {_when(row['created_at'])}" + ("" if row["read_at"] else ", chưa đọc") for row in rows], wanted.limit)


def my_profile(conn: Connection, account: Account) -> str:
    row = users.get(conn, account.session_id, account.id)
    rows = [("Tên", row["name"]), ("Số điện thoại", row["phone"]), ("Email", row["email"]), ("Ngân hàng", row["bank_name"]),
            ("Số tài khoản", row["bank_account"]), *((item["label"], item["value"]) for item in json.loads(row["extra"] or "[]")),
            ("Ghi chú", row["note"])]
    return "Thông tin của bạn:" + "".join(f"\n• {label}: {value}" for label, value in rows if value)


def my_bills(conn: Connection, account: Account, wanted: Filter) -> str:
    """Chỉ gồm bill do chính người hỏi tạo."""
    found = bills.created_by(conn, account.id)
    if wanted.people:
        found = [bill for bill in found if any(_matches(share.name, wanted.people, [item.name for item in bill.shares]) for share in bill.shares)]
    found = _pick(found, Filter(titles=wanted.titles, span=wanted.span), lambda bill: bill.owner, lambda bill: bill.title, lambda bill: bill.created_at)
    if not found:
        return f"Mình không thấy bill nào do bạn tạo{_scope(wanted, 'có')}." if _scope(wanted, "có") else "Bạn chưa tạo bill nào."
    found = _sort(found, wanted, lambda bill: bill.total, lambda bill: bill.created_at, Order.NEWEST)
    detailed = wanted.full or min(len(found), wanted.limit) <= 2
    lines = []
    for bill in found:
        line = f"{bill.title}: {money(bill.total)}, tạo {_when(bill.created_at)}"
        if bill.occurred_at:
            line += f", thời gian chi {bill.occurred_at}"
        if detailed:
            line += "".join(f"\n   – {share.name}: {money(share.amount)}, "
                            + ("đã trả" if share.closed else f"còn {money(share.remaining)}" if share.paid_amount else "chưa trả")
                            for share in bill.shares[:MAX_LINES])
            if len(bill.shares) > MAX_LINES:
                line += f"\n   – và {len(bill.shares) - MAX_LINES} người khác"
        else:
            line += f"\n   – {sum(share.closed for share in bill.shares)}/{len(bill.shares)} người đã trả"
        lines.append(line)
    return f"Bạn đã tạo {len(found)} bill{_scope(wanted, 'có')}:" + _lines(lines, wanted.limit)


def find_bills(conn: Connection, account: Account, wanted: Filter) -> list[Bill]:
    """Các bill do người hỏi tạo, đúng tên và thời gian được nêu. Bill mới đứng cuối."""
    created = [bill for bill in bills.created_by(conn, account.id) if _in_period(bill.created_at, wanted)]
    if not wanted.titles:
        return created
    return [bill for bill in created if _matches(bill.title, wanted.titles, [item.title for item in created], partly=True)]


def no_bill(wanted: Filter) -> str:
    return (f"Mình không thấy bill nào do bạn tạo{_scope(Filter(titles=wanted.titles, span=wanted.span)).replace(' trong bill', ' có tên', 1)}."
            if wanted.titles or wanted.span else "Bạn chưa có bill vừa tạo.")


def same_title(found: Sequence[Bill]) -> str:
    recent = list(reversed(found))
    return f"Bạn có {len(found)} bill khớp. Hãy mở Cần thu, chọn đúng bill rồi bấm Sao chép link:" + _lines(
        [f"{bill.title}: {money(bill.total)}, tạo {_when(bill.created_at)}" for bill in recent], MAX_LINES)


def balance(conn: Connection, account: Account) -> str:
    return f"Số dư ví của {account.name} là {money(accounts.refresh(conn, account).balance)} (mô phỏng)."


def _transactions(conn: Connection, account: Account, wanted: Filter) -> list[Row]:
    # Kiểu -1 của SQLite là không giới hạn, để tổng không bị thiếu giao dịch.
    return _pick(payments.history(conn, account.session_id, account.id, limit=-1), wanted,
                 lambda row: _counterparty(row, account) or "", lambda row: row["memo"] or row["content"], lambda row: row["created_at"])


def _counterparty(row: Row, account: Account) -> str | None:
    return row["payee"] if row["payer_account_id"] == account.id else row["payer_name"]


def history(conn: Connection, account: Account, wanted: Filter) -> str:
    rows = _transactions(conn, account, wanted)
    if not rows:
        return f"Mình không thấy giao dịch nào{_scope(wanted, 'với', 'thực hiện')}." if _scope(wanted, "với") else "Bạn chưa có giao dịch nào."
    rows = _sort(rows, wanted, lambda row: row["amount"], lambda row: row["created_at"], Order.NEWEST)
    lines = []
    for row in rows:
        sent, who = row["payer_account_id"] == account.id, _counterparty(row, account)
        lines.append(f"{'−' if sent else '+'}{money(row['amount'])}: {row['memo'] or row['content']}"
                     + (f", {'đến' if sent else 'từ'} {who}" if who else "") + f"\n   – {_when(row['created_at'])}")
    return f"Bạn có {len(rows)} giao dịch{_scope(wanted, 'với', 'thực hiện')}:" + _lines(lines, wanted.limit if wanted.full else min(wanted.limit, 5))


def cashflow(conn: Connection, account: Account, wanted: Filter) -> str:
    rows = _transactions(conn, account, wanted)
    scope = _scope(wanted, "với", "thực hiện") + (" từ trước đến nay" if not wanted.span else "")
    if not rows:
        return f"Mình không thấy giao dịch thành công nào{scope}."
    sent = [row["amount"] for row in rows if row["payer_account_id"] == account.id]
    received = [row["amount"] for row in rows if row["payer_account_id"] != account.id]
    return (f"Giao dịch thành công{scope}, theo giờ Việt Nam:\n• Tiền vào: {money(sum(received))} ({len(received)} giao dịch, gồm cả nạp tiền)"
            f"\n• Tiền ra: {money(sum(sent))} ({len(sent)} giao dịch)\n• Tổng: {len(rows)} giao dịch")


def stats(conn: Connection, account: Account, wanted: Filter) -> str:
    incoming = sum(share.remaining for bill in bills.created_by(conn, account.id) for share in bill.shares)
    outgoing = sum(debt.amount for debt in debts.open_for(conn, account.id))
    details = [receivables(conn, account, wanted), owed(conn, account, wanted)]
    if _scope(wanted) and not (_unpaid(conn, account, wanted) or _saved(conn, account, wanted) or _unsaved(conn, account, wanted)):
        # Hai phía đều trống thì nói một lần, để không giống một câu bị lặp.
        return ("Mình không thấy khoản cần thu hay cần trả nào" + (f" với {', '.join(wanted.people)}" if wanted.people else "")
                + (f" trong bill {', '.join(wanted.titles)}" if wanted.titles else "") + (f" trong {wanted.span.label}" if wanted.span else "") + ".")
    if _scope(wanted):
        return "\n\n".join(details)
    return "\n\n".join([f"Cần thu {money(incoming)} · Cần trả {money(outgoing)}.",
                        *(text for text, total in zip(details, (incoming, outgoing), strict=True) if total)])


_WRITERS = {
    QuestionKind.RECEIVABLES: receivables, QuestionKind.DEBTS: owed, QuestionKind.STATS: stats,
    QuestionKind.BILLS: my_bills, QuestionKind.JOINED: joined_bills, QuestionKind.MESSAGES: my_messages, QuestionKind.NOTICES: my_notices,
    QuestionKind.HISTORY: history, QuestionKind.CASHFLOW: cashflow,
}
_NOTES = {
    Missing.DUE_DATE: "App không lưu hạn trả nên mình không có thời hạn của các khoản này.",
    Missing.OTHER: "Câu hỏi có phần mà app không có dữ liệu, nên mình không trả lời phần đó.",
}


UNCLEAR_PERIOD = ("Mình chưa rõ bạn muốn xem khoảng thời gian nào, nên chưa hiện số liệu để tránh nhầm. "
                  "Bạn có thể nói rõ hơn, ví dụ \"tháng 12\", \"tháng 11/2026\", \"tuần trước\", \"7 ngày qua\" "
                  "hoặc \"từ tháng 10 đến tháng 12\".")


def write(conn: Connection, account: Account, kind: QuestionKind, wanted: Filter) -> str:
    if kind == QuestionKind.BALANCE:
        answer = balance(conn, account)
        if wanted.unclear_period or wanted.span and not wanted.span.contains(now_ms()):
            answer = "App không lưu số dư của các ngày trước, chỉ có số dư hiện tại. " + answer
    elif wanted.unclear_period and kind != QuestionKind.PROFILE:
        answer = UNCLEAR_PERIOD
    elif kind == QuestionKind.PROFILE:
        answer = my_profile(conn, account)
    else:
        answer = _WRITERS[kind](conn, account, wanted)
    return "\n\n".join([answer, *(_NOTES[item] for item in Missing if item in wanted.missing)])
