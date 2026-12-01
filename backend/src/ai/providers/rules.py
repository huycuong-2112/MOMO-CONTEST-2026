"""Bộ luật mặc định, chuyển từ frontend cũ. Cũng là phương án dự phòng khi API AI lỗi."""
import re

from ...textutil import SELF_WORDS, find_amounts, fold, is_self, leaves_out, nfc, strip_leaves_out, to_vnd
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
    text = strip_leaves_out(text)  # "không chia cho tôi" không phải là từ chối tạo bill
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
UNCLEAR_SPLIT = "Nhập tên bill, tổng tiền và ít nhất một người trả. Bạn có thể dùng câu mẫu bên dưới."


class RulesProvider:
    name = "rules"

    def parse_payment(self, text: str) -> PaymentIntent:
        amounts = find_amounts(text)
        return PaymentIntent(wants_transfer=bool(_TRANSFER.search(fold(text))), amount=amounts[0] if amounts else None)

    def parse_split(self, text: str) -> SplitPlan:
        unclear = SplitPlan(clarification=UNCLEAR_SPLIT)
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
