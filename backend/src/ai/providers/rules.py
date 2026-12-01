"""Bộ luật mặc định, chuyển từ frontend cũ. Cũng là phương án dự phòng khi API AI lỗi."""
import re

from ...textutil import SELF_WORDS, find_amounts, fold, is_self, leaves_out, nfc, strip_leaves_out, to_vnd
from ..types import PaymentIntent, Question, QuestionKind, SplitItem, SplitParticipant, SplitPlan, Topic

_TRANSFER = re.compile(r"\b(?:chuyen|tra|thanh toan|gui|quet)\b")
_NOT_SCAN = re.compile(r"\b(?:đừng|không|chưa|thôi)\s+(?:\S+\s+){0,2}(?:quét|đọc|tìm|scan|check)")
_PAY = re.compile(r"\b(?:chuyen|thanh toan|bank|gui tien|tra(?! (?:loi|cuu)))\b")
_CREATE = re.compile(r"\b(?:tao|lap)\s+(?:\w+\s+){0,3}?(?:bill|hoa don)\b|\bchia\s+(?:deu|bill|tien|hoa don)\b")
_NOT_CREATE = re.compile(r"\b(?:đừng|không|chưa|thôi)\s+(?:\S+\s+){0,2}(?:tạo|lập|chia)")
_HOW = re.compile(r"\b(?:cach|lam sao|the nao)\b")
_SCAN = re.compile(
    r"^(?=.*\bqr\b).*\b(?:quet|scan|doc|tim|check|nhan dien|thu)\b"
    r"|^(?=.*\b(?:ma|man hinh)\b).*\b(?:quet|scan)\b"
    r"|^(?:quet|scan)(?:\s+(?:di|nhe|giup minh))?[.!]?$"
)


def _asks_to_scan(text: str) -> bool:
    """Dự phòng khi không dùng được AI. Không nhận câu từ chối hoặc câu hỏi cách dùng."""
    plain = fold(text).strip().replace("kiem tra", "check")
    return not _NOT_SCAN.search(nfc(text).lower()) and not _HOW.search(plain) and bool(_SCAN.search(plain))


def _asks_to_create_bill(text: str) -> bool:
    text = strip_leaves_out(text)  # "không chia cho tôi" không phải là từ chối tạo bill
    plain = fold(text)
    return not _NOT_CREATE.search(nfc(text).lower()) and not _HOW.search(plain) and bool(_CREATE.search(plain))


# Giữ dấu để "mình" khác tên "Minh".
_ME = r"(?:tôi|mình|tui|tớ|tao|toi)"
_OWES_ME = re.compile(rf"(?<!\w)(?:nợ|thiếu)\s+(?:tiền\s+)?{_ME}(?!\w)|(?<!\w)(?:chưa|còn)\s+(?:phải\s+)?trả\s+(?:tiền\s+)?(?:cho\s+)?{_ME}(?!\w)"
                      r"|(?:cần|phải)\s+thu(?!\w)")
_I_OWE = re.compile(rf"(?<!\w){_ME}\s+(?:(?:còn|đang|có|vẫn|hiện)\s+)*(?:nợ|thiếu)(?!\w)|(?<!\w)nợ\s+(?:những\s+)?(?:ai|gì)(?!\w)"
                    r"|(?:khoản|hóa\s+đơn)\s+(?:đang\s+)?nợ(?!\w)|(?:cần|phải)\s+trả\s+(?:cho\s+)?(?:những\s+)?(?:ai|bao\s+nhiêu|gì|khoản\s+nào)(?!\w)")
_ASKING = re.compile(r"(?<!\w)(?:ai|bao\s+nhiêu|gì|nào|mấy|chi\s+tiết|danh\s+sách|liệt\s+kê)(?!\w)")


_NEED_TO_PAY = re.compile(r"(?<!\w)cần\s+trả(?!\w)")
_CASHFLOW = re.compile(r"tiền\s+(?:vào|ra)(?!\w)|thu\s+chi|(?:thống\s+kê|tổng)\s+(?:\S+\s+){0,3}?(?:chuyển\s+(?:tiền|khoản)|giao\s+dịch)"
                       r"|(?:tiêu|chi|chuyển|nhận)\s+(?:\S+\s+){0,2}?bao\s+nhiêu\s+(?:tiền\s+)?(?:hôm|tuần|tháng)")
_BILLS = re.compile(r"(?:bill|hóa\s+đơn)\s+(?:nào\s+)?(?:(?:tôi|mình|tui)\s+)?(?:đã|vừa)\s+tạo|(?:liệt\s+kê|danh\s+sách|xem|các)\s+(?:các\s+)?(?:bill|hóa\s+đơn)(?!\s+nợ)"
                    r"|(?:bill|hóa\s+đơn)(?!\w).*(?:ai\s+(?:đã|chưa)?\s*trả|gồm\s+(?:những\s+)?ai)")


def one_side(text: str) -> QuestionKind | None:
    """Câu chỉ hỏi khoản cần thu hoặc chỉ hỏi khoản cần trả. Hỏi cả hai, hoặc không rõ thì không có kết quả."""
    said = nfc(text).lower()
    incoming, outgoing = bool(_OWES_ME.search(said)), bool(_I_OWE.search(said) or _NEED_TO_PAY.search(said))
    if incoming == outgoing:
        return None
    return QuestionKind.RECEIVABLES if incoming else QuestionKind.DEBTS


def _wallet_question(text: str) -> QuestionKind | None:
    said = nfc(text).lower()
    if _CASHFLOW.search(said) and not _HOW.search(fold(text)):
        return QuestionKind.CASHFLOW
    if "thống kê" in said or "tổng quan" in said:
        return one_side(text) or QuestionKind.STATS
    if _BILLS.search(said) and not _HOW.search(fold(text)):
        return QuestionKind.BILLS
    if re.search(r"số\s+dư|ví\s+(?:\S+\s+)?còn\s+(?:bao\s+nhiêu|mấy)", said):
        return QuestionKind.BALANCE
    if re.search(r"tin\s+nhắn|nhắn\s+(?:cho\s+)?(?:tôi|mình|tui)\s+(?:gì|những\s+gì)", said) and not _HOW.search(fold(text)):
        return QuestionKind.MESSAGES
    if "thông báo" in said or re.search(r"ai\s+(?:đã\s+|vừa\s+)?nhắc\s+(?:tôi|mình|tui)", said):
        return QuestionKind.NOTICES
    if re.search(r"(?:thông\s+tin|hồ\s+sơ|số\s+tài\s+khoản|stk|số\s+điện\s+thoại|sđt|email)\s+(?:của\s+)?(?:tôi|mình|tui)(?!\w)", said):
        return QuestionKind.PROFILE
    if re.search(r"(?:bill|hóa\s+đơn)\s+(?:\S+\s+){0,2}?tham\s+gia|tham\s+gia\s+(?:\S+\s+){0,2}?(?:bill|hóa\s+đơn)|phần\s+của\s+(?:tôi|mình|tui)(?!\w)", said):
        return QuestionKind.JOINED
    if re.search(r"lịch\s+sử|giao\s+dịch\s+(?:gần|mới|vừa)", said):
        return QuestionKind.HISTORY
    # "Trả khoản tôi nợ Linh" là yêu cầu trả tiền, không phải câu hỏi.
    if _asks_to_pay(text) and not _ASKING.search(said):
        return None
    if _OWES_ME.search(said):
        return QuestionKind.RECEIVABLES
    return QuestionKind.DEBTS if _I_OWE.search(said) else None


def _asks_to_pay(text: str) -> bool:
    plain = fold(text).replace("kiem tra", "check")
    sends_amount = re.search(r"\bgui\b", plain) and find_amounts(text)  # "gửi Linh 85k"
    return not _HOW.search(plain) and bool(_PAY.search(plain) or sends_amount)


_SPLIT = re.compile(
    r"^(.*?)\s+(\d+(?:[., ]\d{3})*(?:[.,]\d{1,2})?)\s*(đồng|₫|vnd|nghìn|ngàn|triệu|tr|k)?\s*[,;.\s]*"
    r"chia\s+(?:đều\s+)?(?:cho\s+)?(.+?)[.!?]*$",
    re.IGNORECASE,
)
# Bill thu tiền một người: "Tiền taxi 80k, An trả", "Tiền taxi 80k cho An".
_ONE_PAYER = re.compile(
    r"^(.*?)\s*(?<!\w)(\d+(?:[., ]\d{3})*(?:[.,]\d{1,2})?)\s*(đồng|₫|vnd|nghìn|ngàn|triệu|tr|k)?(?!\w)[,;.\s]*"
    r"(?:cho\s+(?P<for>[^\d,;.]+?(?:\s+\d{1,2})?)(?:\s+(?:phải\s+)?trả)?|(?:chỉ\s+)?(?P<by>[^\d,;.]+?(?:\s+\d{1,2})?)\s+(?:là\s+người\s+)?(?:phải\s+|cần\s+)?trả)"
    r"(?:\s+(?:hết|toàn\s+bộ))?[.,!?\s]*$",
    re.IGNORECASE,
)
_CREATE_PREFIX = re.compile(
    r"^(?:(?:tạo|lập)\s+(?:(?:giúp|cho)\s+(?:tôi|mình|tớ)\s+)?(?:(?:1|một)\s+)?(?:cái\s+)?(?:bill|hóa đơn)(?!\w)\s*"
    r"(?:(?:giúp|cho)\s+(?:tôi|mình|tớ)(?!\w)\s*)?(?:(?:chuyển|thu)\s+(?=tiền))?)",
    re.IGNORECASE,
)
# "Không, chuyển 50k đi" có dấu phẩy nên không phải là từ chối.
_REFUSES = re.compile(r"^(?:thôi[,\s]+)?(?:đừng|không|khỏi|chưa)\s+(?:(?:cần|muốn|phải)\s+)?(?:chuyển|trả|thanh\s+toán|gửi|quét)(?!\w|\s+lời)")
_TOPICS = (
    (Topic.SOURCE, r"(?:lấy|có)\s+(?:\S+\s+)?(?:từ|ở)\s+đâu|nguồn\s+(?:dữ\s+liệu|thông\s+tin|nào)"),
    (Topic.SAFETY, r"lừa\s+đảo|bị\s+lừa|(?<!\w)otp(?!\w)|mật\s+khẩu"),
    (Topic.FEATURES, r"(?:giúp|làm)\s+(?:được\s+)?(?:gì|những\s+gì)"),
    (Topic.THANKS, r"cảm\s+ơn|(?:^|\s)thanks?(?:\s|$)"),
    (Topic.CANCELLED, r"^(?:thôi|đừng|hủy|không\s+(?:cần|chuyển|trả|quét|tạo)(?!\w))"),
    (Topic.GREETING, r"^(?:xin\s+)?chào(?!\w)|^(?:hi|hello|alo)(?!\w)"),
)


def _topic(said: str) -> Topic:
    return next((topic for topic, pattern in _TOPICS if re.search(pattern, said.strip())), Topic.UNCLEAR)


class RulesProvider:
    name = "rules"

    def parse_payment(self, text: str) -> PaymentIntent:
        amounts = find_amounts(text)
        return PaymentIntent(wants_transfer=bool(_TRANSFER.search(fold(text))), amount=amounts[0] if amounts else None)

    def parse_split(self, text: str) -> SplitPlan:
        unclear = SplitPlan(clarification="unclear")
        without_me = leaves_out(text, SELF_WORDS)
        said = strip_leaves_out(text).strip()
        match = _SPLIT.match(said)
        one = None if match else _ONE_PAYER.match(said)
        if not match and not one:
            return unclear
        found = match or one
        title = re.sub(r"[,;]\s*$", "", _CREATE_PREFIX.sub("", found[1])).strip()
        total = to_vnd(found[2], fold(found[3] or ""))
        if one:
            names, title = [(one["for"] or one["by"]).strip()], title or "Thu tiền"
        else:
            names = [name.strip() for name in re.split(r",\s*|\s+và\s+", match[4], flags=re.IGNORECASE) if name.strip()]
        # Có "chia" mà chỉ một tên thì chưa rõ người nói có chia không. Cụm như "không có An" hay "Lan và An" không phải tên.
        if len(names) == 1 and (not one and not without_me or is_self(names[0]) or re.search(r"\s+và\s+", names[0])):
            return unclear
        if any(re.match(r"(?:không|ko|khong|trừ|chỉ)(?!\w)", name, re.IGNORECASE) for name in names):
            return unclear
        if not title or total is None or total < len(names):
            return unclear
        try:
            return SplitPlan(title=title, members=names, without_me=without_me, items=[
                SplitItem(name=title, amount=total, participants=[SplitParticipant(name=name) for name in names]),
            ])
        except ValueError:  # tên bị trùng
            return unclear

    def parse_question(self, text: str, history=()) -> Question:
        original = nfc(text).lower()
        if _asks_to_create_bill(text):
            kind = QuestionKind.CREATE_BILL
        elif "link" in original:
            kind = QuestionKind.BILL_LINK
        elif asked := _wallet_question(text):
            kind = asked
        elif _REFUSES.search(original.strip()):
            return Question(kind=QuestionKind.OTHER, topic=Topic.CANCELLED)
        elif _asks_to_pay(text):
            kind = QuestionKind.TRANSFER
        elif _asks_to_scan(text):
            kind = QuestionKind.READ_QR
        else:
            return Question(kind=QuestionKind.OTHER, topic=_topic(original))
        return Question(kind=kind)
