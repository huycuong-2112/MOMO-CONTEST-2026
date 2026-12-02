"""Viết các bước Agent đã chạy cho bảng "Tiến trình kỹ thuật". Chỉ dùng tên người dùng, nguồn dữ liệu và tổng tiền."""
from sqlite3 import Connection

from ..ai.types import QuestionKind
from ..repositories.accounts import Account
from ..schemas.api import TraceStep
from ..textutil import money
from . import wallet_answers
from .wallet_answers import Filter

PROVIDERS = {"groq": "Groq", "rules": "Bộ luật", "external": "API AI của nhóm"}
SOURCES = {
    "receivables": "khoản cần thu", "debts": "khoản cần trả", "stats": "khoản cần thu và cần trả", "balance": "số dư",
    "history": "giao dịch", "cashflow": "tiền vào, tiền ra", "bills": "bill bạn tạo", "joined": "phần của bạn trong bill khác",
    "messages": "tin nhắn", "notices": "thông báo", "profile": "hồ sơ", "create_bill": "yêu cầu tạo bill",
    "bill_link": "yêu cầu lấy link bill", "read_qr": "yêu cầu đọc QR", "transfer": "yêu cầu chuyển tiền", "other": "câu hỏi khác",
}


def provider(name: str) -> str:
    return PROVIDERS.get(name, name)


def auth(account: Account) -> TraceStep:
    return TraceStep(stage="auth", text=f"Tài khoản {account.name}, lấy từ token của máy này. Tool không có tham số để chọn tài khoản khác.")


def refused() -> TraceStep:
    return TraceStep(stage="auth", text="Từ chối: câu hỏi về dữ liệu riêng của người khác. Không đọc dữ liệu nào.", ok=False)


def totals(conn: Connection, account: Account, kind: QuestionKind, wanted: Filter) -> list[tuple[str, int]]:
    kinds = [QuestionKind.RECEIVABLES, QuestionKind.DEBTS] if kind == QuestionKind.STATS else [kind]
    return [item for each in kinds for item in wallet_answers.totals(conn, account, each, wanted)]


def data(found: list[tuple[str, int]], count: int) -> TraceStep:
    shown = "; ".join(f"{name} = {money(value)}" for name, value in dict(found).items())
    return TraceStep(stage="data", text=f"Nhận {count} kết quả. Code tính: {shown}" if shown else f"Nhận {count} kết quả, không có tổng tiền cần tính.")
