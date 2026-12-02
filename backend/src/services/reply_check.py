"""So câu Groq viết với dữ liệu app vừa lấy. Không đạt thì app dùng câu do code viết.

Đây là kiểm tra theo số, ngày, tên và mẫu câu. Nó không hiểu hết ý nghĩa, ví dụ khi hai con số có thật bị gán nhầm cho nhau.
"""
import re
from collections.abc import Sequence

from ..textutil import find_amounts, fold, nfc

MAX_REPLY = 1500
_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
_DATE = re.compile(r"(?<![\d/.-])(\d{1,4})\s?[/-]\s?(\d{1,4})(?:\s?[/-]\s?(\d{4}))?(?![\d/])")
_ISO_DATE = re.compile(r"(?<!\d)\d{4}-\d{1,2}-\d{1,2}(?!\d)")
_WORD_MONEY = re.compile(r"\b(?:mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi|vai|may|nua)\s+(?:(?:mot|hai|ba|bon|tu|nam|lam|sau|bay|tam|chin|muoi)\s+)*"
                         r"(?:tram|nghin|ngan|trieu|ty|ti)\b")
# Groq chỉ đọc dữ liệu trong luồng này, nên không nhận câu nói rằng đã làm thay.
_CLAIM = re.compile(
    r"(?:^|[.!?\n]\s*|\b(?:minh|toi|pay agent|he thong|app)\s+)(?:da|vua)\s+(?:\w+\s+){0,2}?"
    r"(?:chuyen|tra|thanh toan|nap|tao|nhac|xoa|huy|xac nhan|sua|gui)\b"
    r"|\b(?:chuyen|tra|thanh toan|nap|tao|xoa|huy)(?:\s+\w+){0,2}\s+thanh cong\b")
# Groq không biết giao diện thật. Phần hướng dẫn đã có câu viết sẵn.
# Danh từ phân biệt hoa thường, để "Tiền vào từ Trang" (tên người) không bị coi là chỉ chỗ bấm.
_NAVIGATE = re.compile(r"(?<!\w)(?i:mở|bấm|nhấn|vào|chọn|xem|truy cập)\s+(?:\w+\s+){0,2}?(?:mục|tab|nút|màn hình|menu|trang|ứng dụng|app)(?!\w)")
_LINK = re.compile(r"https?://|www\.|\[[^\]]*\]\(|\b[\w-]+\.(?:com|vn|net|org|io)\b", re.IGNORECASE)


def clean(reply: str) -> str:
    """Bỏ dấu Markdown đơn giản, giữ nguyên chữ."""
    lines = [re.sub(r"^\s*[-*]\s+", "• ", re.sub(r"^\s*#+\s*", "", line)).rstrip() for line in nfc(reply).replace("**", "").replace("`", "").splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).replace(" ", " ").replace(" ", " ").strip()


def _numbers(text: str) -> set[str]:
    found = set()
    for match in _NUMBER.finditer(text):
        number = match[0]
        if re.fullmatch(r"\d{1,3}(?:[.,]\d{3})+", number):
            number = re.sub(r"[.,]", "", number)
        found.add(number.lstrip("0") or "0")
    return found


def _dates(text: str) -> set[tuple[int, ...]]:
    """Ngày 20/11/2026 cũng cho phép viết gọn là 20/11 hoặc 11/2026."""
    found = set()
    for match in _DATE.finditer(text):
        parts = tuple(int(part) for part in match.groups() if part)
        found.add(parts)
        if len(parts) == 3:
            found.update({parts[:2], parts[1:]})
    return found


def problem(reply: str, evidence: str, asked: str, other_names: Sequence[str]) -> str | None:
    """Trả lý do không dùng được câu trả lời, hoặc None. Lý do không chứa dữ liệu, nên ghi log được.

    `evidence` là kết quả tool của đúng lượt này. `asked` là các câu của người dùng, chỉ dùng để cho phép nhắc lại
    ngày, số đếm và tên, không dùng để chứng minh số tiền.
    """
    plain = fold(reply)
    if not reply or len(reply) > MAX_REPLY:
        return "trống hoặc quá dài"
    if _LINK.search(reply):
        return "có liên kết"
    if _CLAIM.search(plain):
        return "nhận là đã làm thay"
    if _NAVIGATE.search(nfc(reply)):
        return "tự chỉ chỗ bấm"
    if _WORD_MONEY.search(plain):
        return "viết số tiền bằng chữ"
    if not set(find_amounts(reply)) <= set(find_amounts(evidence)):
        return "có số tiền không nằm trong dữ liệu"
    if _ISO_DATE.search(reply) or not _dates(reply) <= _dates(evidence) | _dates(asked):
        return "có ngày không nằm trong dữ liệu"
    if not _numbers(reply) <= _numbers(evidence) | _numbers(_without_money(asked)):
        return "có số không nằm trong dữ liệu"
    for name in other_names:
        pattern = rf"(?<!\w){re.escape(nfc(name))}(?!\w)"
        if re.search(pattern, reply) and not re.search(pattern, evidence, re.IGNORECASE) and not re.search(pattern, asked, re.IGNORECASE):
            return "có tên người không nằm trong dữ liệu"
    return None


def _without_money(text: str) -> str:
    """Bỏ các cụm số tiền trong câu hỏi, để câu "tôi nợ 5 triệu à?" không chứng minh được số 5 triệu."""
    return re.sub(r"\d+(?:[.,]\d+)*\s*(?:k|nghìn|ngàn|triệu|tr|tỷ|tỉ|đồng|đ|vnd|₫)(?!\w)|\d{1,3}(?:[.,]\d{3})+", " ", nfc(text), flags=re.IGNORECASE)
