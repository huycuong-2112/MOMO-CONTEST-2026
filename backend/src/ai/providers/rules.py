"""Bộ luật mặc định, chuyển từ frontend cũ. Cũng là phương án dự phòng khi API AI lỗi."""
import re

from ...textutil import find_amounts, fold, nfc, to_vnd
from ..types import PaymentIntent, Question, QuestionKind, SplitItem, SplitParticipant, SplitPlan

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
    plain = fold(text)
    return not _NOT_CREATE.search(nfc(text).lower()) and not _HOW.search(plain) and bool(_CREATE.search(plain))


def _asks_to_pay(text: str) -> bool:
    plain = fold(text).replace("kiem tra", "check")
    sends_amount = re.search(r"\bgui\b", plain) and find_amounts(text)  # "gửi Linh 85k"
    return not _HOW.search(plain) and bool(_PAY.search(plain) or sends_amount)


_SPLIT = re.compile(
    r"^(.*?)\s+(\d+(?:[., ]\d{3})*(?:[.,]\d{1,2})?)\s*(đồng|₫|vnd|nghìn|ngàn|triệu|tr|k)?\s*[,;.\s]*"
    r"chia\s+(?:đều\s+)?(?:cho\s+)?(.+?)[.!?]*$",
    re.IGNORECASE,
)
UNCLEAR_SPLIT = "Nhập tên bill, tổng tiền và ít nhất hai tên. Bạn có thể dùng câu mẫu bên dưới."


class RulesProvider:
    name = "rules"

    def parse_payment(self, text: str) -> PaymentIntent:
        amounts = find_amounts(text)
        return PaymentIntent(wants_transfer=bool(_TRANSFER.search(fold(text))), amount=amounts[0] if amounts else None)

    def parse_split(self, text: str) -> SplitPlan:
        unclear = SplitPlan(clarification=UNCLEAR_SPLIT)
        match = _SPLIT.match(nfc(text).strip())
        if not match:
            return unclear
        title = re.sub(r"^(?:tạo bill|tạo hóa đơn)\s*", "", match[1], flags=re.IGNORECASE)
        title = re.sub(r"[,;]\s*$", "", title).strip()
        total = to_vnd(match[2], fold(match[3] or ""))
        names = [name.strip() for name in re.split(r",\s*|\s+và\s+", match[4], flags=re.IGNORECASE) if name.strip()]
        if not title or total is None or total < len(names):
            return unclear
        try:
            return SplitPlan(title=title, members=names, items=[
                SplitItem(name=title, amount=total, participants=[SplitParticipant(name=name) for name in names]),
            ])
        except ValueError:  # dưới hai tên, hoặc tên bị trùng
            return unclear

    def parse_question(self, text: str, history=()) -> Question:
        original = nfc(text).lower()
        if _asks_to_create_bill(text):
            kind = QuestionKind.CREATE_BILL
        elif "link" in original:
            kind = QuestionKind.BILL_LINK
        elif re.search(r"ai.+nợ tôi", original):
            kind = QuestionKind.RECEIVABLES
        elif re.search(r"tôi.+nợ ai", original) or "tôi nợ ai" in original:
            kind = QuestionKind.DEBTS
        elif "thống kê" in original:
            kind = QuestionKind.STATS
        elif _asks_to_pay(text):
            kind = QuestionKind.TRANSFER
        elif _asks_to_scan(text):
            kind = QuestionKind.READ_QR
        else:
            kind = QuestionKind.OTHER
        return Question(kind=kind)
