"""Bộ luật mặc định, chuyển từ frontend cũ. Cũng là phương án dự phòng khi API AI lỗi."""
import re

from ...textutil import find_amounts, fold, nfc, to_vnd
from ..types import PaymentIntent, Question, QuestionKind, SplitItem, SplitParticipant, SplitPlan

_TRANSFER = re.compile(r"\b(?:chuyen|tra|thanh toan|gui|quet)\b")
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
        if "link" in original:
            kind = QuestionKind.BILL_LINK
        elif "qr" in original:
            kind = QuestionKind.READ_QR
        elif re.search(r"ai.+nợ tôi", original):
            kind = QuestionKind.RECEIVABLES
        elif re.search(r"tôi.+nợ ai", original) or "tôi nợ ai" in original:
            kind = QuestionKind.DEBTS
        elif "thống kê" in original:
            kind = QuestionKind.STATS
        else:
            kind = QuestionKind.OTHER
        return Question(kind=kind)
