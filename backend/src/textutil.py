"""Tiện ích tiếng Việt và đọc số tiền. fold() lấy từ dự án momo (backend/app/textutil.py)."""
import re
import unicodedata
from decimal import Decimal

MAX_MONEY = 1_000_000_000_000  # 1.000 tỷ, vẫn là số nguyên an toàn trong JavaScript


def nfc(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def _fold_char(char: str) -> str:
    if char in "đĐ":
        return "d"
    return unicodedata.normalize("NFD", char)[0]


def fold(text: str) -> str:
    """Bỏ dấu, viết thường và giữ nguyên độ dài so với nfc(text)."""
    return "".join(_fold_char(char) for char in nfc(text)).lower()


def unaccent(text: str) -> str:
    """Bỏ dấu nhưng giữ chữ hoa: "Tiền Ăn" thành "Tien An"."""
    return "".join(("D" if char == "Đ" else _fold_char(char)) for char in nfc(text))


def name_key(name: str) -> str:
    """Dạng dùng để so tên: "cường" và "Cường" là một, nhưng "Lan" và "Lân" là hai người."""
    return nfc(name).strip().casefold()


def same_name(left: str, right: str) -> bool:
    return name_key(left) == name_key(right)


SELF_WORDS = {"tôi", "mình", "tớ"}


def is_self(name: str) -> bool:
    """Người dùng máy tự gọi mình, ví dụ "tôi"."""
    return name_key(name) in SELF_WORDS


def money(amount: int) -> str:
    return f"{amount:,}".replace(",", ".") + " ₫"


# Chỉ dùng một kiểu dấu trong một số. Dấu cách không đi với đơn vị hay dấu chấm, để "Cường 1 200k" và
# "Cường 1 200.000" là 200.000 của người tên "Cường 1", không phải 1.200.000.
_NUMBER = (
    r"\d{1,3}(?:\.\d{3})+(?!\d)|\d{1,3}(?:,\d{3})+(?!\d)"
    r"|\d{1,3}(?: \d{3})+(?!\d| \d{3}|[.,]\d|\s*(?:k|nghin|ngan|trieu|tr)(?!\w))"
    r"|\d+(?:[.,]\d{1,2})?(?!\d)"
)
_GROUPED = re.compile(r"\d{1,3}(?:[., ]\d{3})+")
_UNITS = {"trieu": 1_000_000, "tr": 1_000_000, "nghin": 1_000, "ngan": 1_000, "k": 1_000}
_AMOUNT = re.compile(
    rf"(?<![\w.,])(?P<number>{_NUMBER})\s*"
    r"(?:"
    r"(?P<million>trieu|tr)(?:"
    r"\s*(?P<thousands>\d{1,3})\s*(?:nghin|ngan|k)(?!\w)"   # 1 triệu 200 nghìn
    r"|\s*(?P<half_million>ruoi)(?!\w)"                      # 1 triệu rưỡi
    r"|(?P<attached>\d{3}|\d)(?!\w)"                         # 2tr5, 2tr500
    r"|\s+(?P<spaced>\d)(?=\s*(?:$|[.,;!?]|(?:cho|theo|dong|vnd)(?!\w)))"  # 2 triệu 5 cho Lan
    r"|(?!\w))"
    r"|(?P<thousand>nghin|ngan|k)(?!\w)(?:\s*(?P<half_thousand>ruoi)(?!\w))?"
    r"|(?P<dong>dong(?!\w)|vnd(?!\w)|₫|d(?!\w))"
    r")?"
)


def to_vnd(number: str, unit: str = "") -> int | None:
    """Đổi số và đơn vị (đã fold) sang VND. "1.250" là một nghìn hai trăm năm mươi, "1,5" là số thập phân."""
    if _GROUPED.fullmatch(number):
        value = Decimal(re.sub(r"[., ]", "", number))
    elif re.fullmatch(r"\d+(?:[.,]\d{1,2})?", number):
        value = Decimal(number.replace(",", "."))
    else:
        return None
    value *= _UNITS.get(unit, 1)
    return int(value) if value == value.to_integral_value() and value <= MAX_MONEY else None


def find_amounts(text: str) -> list[int]:
    """Các số tiền viết bằng chữ số, có đơn vị hoặc dấu phân cách hàng nghìn."""
    amounts = []
    for match in _AMOUNT.finditer(fold(text)):
        number, unit = match["number"], match["million"] or match["thousand"] or ""
        if not unit and not match["dong"] and not _GROUPED.fullmatch(number):
            continue  # ví dụ "3 người" hay "tháng 11"
        amount = to_vnd(number, unit)
        if amount is None:
            continue
        if match["thousands"]:
            amount += int(match["thousands"]) * 1_000
        elif match["half_million"]:
            amount += 500_000
        elif match["half_thousand"]:
            amount += 500
        elif tail := match["attached"] or match["spaced"]:
            amount += int(tail) * (1_000 if len(tail) == 3 else 100_000)
        amounts.append(amount)
    return amounts
