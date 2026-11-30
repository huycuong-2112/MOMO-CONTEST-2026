"""Đọc QR chuyển khoản theo chuẩn VietQR (EMVCo, NAPAS). Không gọi mạng và không tra cứu tên chủ tài khoản."""
import re
from dataclasses import dataclass
from decimal import Decimal

from ..textutil import MAX_MONEY, fold, unaccent

NAPAS = "A000000727"
BANKS = {
    "970436": "Vietcombank", "970415": "VietinBank", "970418": "BIDV", "970405": "Agribank", "970422": "MB Bank",
    "970407": "Techcombank", "970416": "ACB", "970432": "VPBank", "970423": "TPBank", "970403": "Sacombank",
    "970437": "HDBank", "970441": "VIB", "970443": "SHB", "970431": "Eximbank", "970426": "MSB", "970448": "OCB",
    "970449": "LPBank", "970440": "SeABank", "970425": "ABBANK", "970428": "Nam A Bank", "970419": "NCB",
    "970412": "PVcomBank", "970409": "Bac A Bank", "970438": "BaoViet Bank", "970433": "VietBank",
    "970427": "VietABank", "970400": "Saigonbank", "970452": "KienlongBank", "970454": "BVBank", "970429": "SCB",
    "970424": "Shinhan Bank", "970457": "Woori Bank", "546034": "CAKE by VPBank", "546035": "Ubank by VPBank",
    "963388": "Timo", "971025": "MoMo",
}


_ALIASES = {"vcb": "970436", "ctg": "970415", "mb": "970422", "mbb": "970422", "tcb": "970407", "vpb": "970432",
            "tpb": "970423", "stb": "970403", "hdb": "970437", "vietcapitalbank": "970454", "momo": "971025"}


def _bank_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", fold(name))


_BINS = {**{_bank_key(name): code for code, name in BANKS.items()}, **_ALIASES}


def find_bin(name: str) -> str | None:
    """Đổi tên ngân hàng người dùng nhập sang mã. Chỉ nhận tên khớp hẳn, không đoán gần đúng."""
    key = _bank_key(name)
    return _BINS.get(key) or _BINS.get(key.removesuffix("bank"))


def canonical_bank(name: str) -> str:
    """"VCB" và "vietcombank" thành "Vietcombank". Ngân hàng không có trong danh sách thì giữ nguyên."""
    code = find_bin(name)
    return BANKS[code] if code else name


@dataclass(frozen=True)
class Transfer:
    bank_bin: str
    account_number: str
    is_card: bool
    amount: int | None
    memo: str | None
    recipient: str | None  # nếu QR có ghi thì vẫn là thông tin chưa xác minh

    @property
    def bank_name(self) -> str:
        return BANKS.get(self.bank_bin, f"Ngân hàng mã {self.bank_bin}")

    @property
    def safe_account(self) -> str:
        """Số dùng để lưu và hiện trên biên lai. Không lưu số thẻ đầy đủ."""
        return "•••• " + self.account_number[-4:] if self.is_card else self.account_number


@dataclass(frozen=True)
class Unsupported:
    label: str
    message: str


def crc16(data: bytes) -> str:
    """CRC-16/CCITT-FALSE, 4 ký tự cuối của QR thanh toán."""
    crc = 0xFFFF
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = (crc << 1) ^ 0x1021 if crc & 0x8000 else crc << 1
            crc &= 0xFFFF
    return f"{crc:04X}"


def _fields(data: bytes | str) -> dict[str, str]:
    """Tách các trường dạng mã (2) + độ dài (2) + nội dung. Dữ liệu thừa, thiếu hoặc trùng mã đều là lỗi."""
    fields: dict[str, str] = {}
    position = 0
    while position < len(data):
        head = data[position:position + 4]
        head = head.decode("ascii") if isinstance(head, bytes) else head
        if not re.fullmatch(r"[0-9]{4}", head):
            raise ValueError("sai cấu trúc")
        end = position + 4 + int(head[2:])
        value = data[position + 4:end]
        if end > len(data) or head[:2] in fields:
            raise ValueError("sai độ dài hoặc trùng trường")
        fields[head[:2]] = value.decode("utf-8") if isinstance(value, bytes) else value
        position = end
    return fields


def _parse(payload: str, as_bytes: bool) -> Transfer | Unsupported:
    def split(text: str) -> dict[str, str]:
        return _fields(text.encode() if as_bytes else text)

    root = split(payload)
    if root.get("00") != "01":
        raise ValueError("sai phiên bản")
    merchant = split(root["38"]) if "38" in root else {}
    if merchant.get("00") != NAPAS:
        return Unsupported("QR cửa hàng", "Đây là QR thanh toán không có số tài khoản theo chuẩn VietQR nên app chưa hỗ trợ.")
    service = merchant.get("02", "QRIBFTTA")
    if service not in ("QRIBFTTA", "QRIBFTTC"):
        return Unsupported("QR cửa hàng", "App mới hỗ trợ VietQR chuyển tới tài khoản hoặc thẻ, chưa hỗ trợ QR cửa hàng.")
    if root.get("53") != "704" or root.get("58", "VN") != "VN":
        return Unsupported("QR ngoại tệ", "App chỉ hỗ trợ QR chuyển khoản bằng tiền Việt Nam.")
    target = split(merchant.get("01", ""))
    bank_bin, number = target.get("00", ""), target.get("01", "")
    is_card = service == "QRIBFTTC"
    if not re.fullmatch(r"[0-9]{6}", bank_bin) or not re.fullmatch(r"[0-9]{12,19}" if is_card else r"[A-Za-z0-9]{1,32}", number):
        raise ValueError("sai ngân hàng hoặc số tài khoản")
    amount = None
    if "54" in root:
        if not re.fullmatch(r"[0-9]{1,13}(?:\.[0-9]{0,2})?", root["54"]):
            raise ValueError("sai số tiền")
        value = Decimal(root["54"])
        if value != value.to_integral_value() or value > MAX_MONEY:
            raise ValueError("số tiền lẻ hoặc quá lớn")
        amount = int(value) or None  # 0 nghĩa là người chuyển tự nhập
    extra = split(root["62"]) if "62" in root else {}

    def clean(text: str | None) -> str | None:
        return " ".join("".join(char if char.isprintable() else " " for char in text or "").split()) or None

    return Transfer(bank_bin, number, is_card, amount, clean(extra.get("08")), clean(root.get("59")))


def read(payload: str) -> Transfer | Unsupported:
    text = payload.strip()
    lowered = text.lower()
    if lowered.startswith("wifi:"):
        return Unsupported("QR Wi-Fi", "Đây là QR kết nối Wi-Fi, không phải QR chuyển khoản.")
    if re.match(r"[a-z][a-z0-9+.-]*://", lowered) or lowered.startswith(("www.", "mailto:", "tel:")):
        return Unsupported("Liên kết", "QR này chứa liên kết, không có thông tin chuyển khoản. App không tự mở liên kết.")
    if re.match(r"2\|99\|", text):
        return Unsupported("QR MoMo riêng", "App chưa đọc được định dạng QR riêng của MoMo. Hãy thử QR nhận tiền theo chuẩn VietQR.")
    if not text.startswith("000201"):
        return Unsupported("Nội dung khác", "QR này không phải QR chuyển khoản theo chuẩn VietQR.")
    broken = Unsupported("QR bị lỗi", "Nội dung QR bị lỗi hoặc đã bị thay đổi. Hãy dùng ảnh gốc hoặc xin lại mã.")
    if not re.search(r"6304[0-9A-Fa-f]{4}$", text) or crc16(text[:-4].encode("utf-8", "replace")) != text[-4:].upper():
        return broken
    for as_bytes in (False, True):  # có nơi tính độ dài tiếng Việt theo ký tự, có nơi tính theo byte
        try:
            return _parse(text, as_bytes)
        except (ValueError, UnicodeError):
            continue
    return broken


def clean_memo(text: str) -> str:
    """Nội dung trong QR không dấu, chỉ gồm chữ, số, khoảng trắng và dấu . - để app ngân hàng dễ đọc."""
    return " ".join(re.sub(r"[^A-Za-z0-9 .-]", " ", unaccent(text)).split())


def build(bank_bin: str, number: str, amount: int | None = None, memo: str = "") -> str:
    """Tạo VietQR chuyển tới tài khoản. QR không chứa tên chủ tài khoản."""
    def field(tag: str, value: str) -> str:
        if len(value) > 99:
            raise ValueError("nội dung quá dài")
        return f"{tag}{len(value):02d}{value}"

    target = field("00", bank_bin) + field("01", number)
    merchant = field("00", NAPAS) + field("01", target) + field("02", "QRIBFTTA")
    body = field("00", "01") + field("01", "12" if amount else "11") + field("38", merchant) + field("53", "704")
    body += (field("54", str(amount)) if amount else "") + field("58", "VN")
    body += (field("62", field("08", memo)) if memo else "") + "6304"
    return body + crc16(body.encode())
