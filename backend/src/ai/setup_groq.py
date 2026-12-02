"""Nhập API key Groq rồi gọi thử. Chạy trong thư mục backend: python -m src.ai.setup_groq

Key được nhập ẩn, chỉ lưu vào backend/.env và không hiện ra màn hình.
"""
import getpass
import io
import os
import sys
import wave
from collections.abc import Callable
from pathlib import Path

import httpx

from .. import config
from .agent import check_split
from .providers.base import ProviderError, load_prompt
from .providers.groq import GroqProvider
from .tools import Query, as_json
from .tools import run as run_tools
from .types import PaymentIntent, Question, SplitPlan

BILL = "Tạo bill cho tôi, An 1 và Bình 2, số tiền 300k, An 1 200k, Bình 2 50k và còn lại của tôi"
ONE_PAYER = "Tạo 1 cái bill cho tôi chuyển tiền ăn trưa 100k. An là người phải trả, không có tôi."
HINTS = {
    "HTTP 401": "Key sai hoặc đã bị xóa. Tạo key mới tại https://console.groq.com/keys",
    "HTTP 403": "Tài khoản hoặc mạng hiện tại không được phép gọi Groq.",
    "HTTP 404": "Không tìm thấy model. Kiểm tra AGENT_MODEL trong backend/.env.",
    "HTTP 429": "Đã hết lượt gọi. Đợi một lúc rồi thử lại.",
}


def silence() -> bytes:
    """Một giây im lặng, chỉ để kiểm tra key có dùng được model giọng nói."""
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(16_000)
        file.writeframes(bytes(32_000))
    return buffer.getvalue()


def save(path: Path, values: dict[str, str]) -> None:
    """Chỉ thay các dòng cần đổi, giữ nguyên cấu hình khác. Chỉ chủ máy đọc được file."""
    source = path if path.is_file() else path.with_name(".env.example")
    lines = source.read_text(encoding="utf-8").splitlines() if source.is_file() else []
    kept = [line for line in lines if line.split("=", 1)[0].strip() not in values]
    content = "\n".join([*kept, *(f"{key}={value}" for key, value in values.items())]) + "\n"
    temporary = path.with_name(".env.tmp")
    temporary.unlink(missing_ok=True)
    # Tạo file với quyền 600 ngay từ đầu, để key không có lúc nào bị người khác đọc được.
    with os.fdopen(os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as file:
        file.write(content)
    temporary.replace(path)


def check(provider: GroqProvider) -> bool:
    """Gọi thẳng Groq bằng các câu giả và một giây im lặng, không chuyển sang bộ luật khi có lỗi."""
    def split(text: str) -> bool:
        plan = SplitPlan.model_validate(provider.parse_split(text))
        check_split(plan, text)
        weights = {part.name.casefold(): part.weight for item in plan.items for part in item.participants}
        return weights == {"mai": 1, "lan": 1, "minh": 2}

    def fixed(text: str) -> bool:
        plan = SplitPlan.model_validate(provider.parse_split(text))
        check_split(plan, text)
        parts = {part.name.casefold(): part.amount for part in plan.items[0].participants}
        return plan.items[0].amount == 300_000 and parts in (
            {"tôi": None, "an 1": 200_000, "bình 2": 50_000}, {"tôi": 50_000, "an 1": 200_000, "bình 2": 50_000})

    def one_payer(text: str) -> bool:
        plan = SplitPlan.model_validate(provider.parse_split(text))
        check_split(plan, text)
        return plan.without_me and plan.members == ["An"] and sum(item.amount for item in plan.items) == 100_000

    def asks(text: str) -> Question:
        return Question.model_validate(provider.parse_question(text))

    def tool_calling(text: str) -> bool:
        """Groq phải lấy riêng hai tháng rồi viết câu trả lời. Số liệu ở đây là giả."""
        asked: list[Query] = []

        def get_data(queries: list[Query]) -> str:
            asked.extend(queries)
            return as_json({"results": [{"source": "debts", "period": "tháng 11/2026", "data": "Bạn cần trả An, tổng 60.000 ₫"},
                                        {"source": "debts", "period": "tháng 12/2026", "data": "Không có khoản nào"}],
                            "calculations": ["Cần trả tháng 11/2026 nhiều hơn Cần trả tháng 12/2026 60.000 ₫"]})

        reply = run_tools(provider.chat, load_prompt("tools.v1") + "\nHôm nay là thứ Ba, 01/12/2026. Người dùng máy tên là \"Lan\".", (), text, get_data)
        wanted = " ".join(query.period or "" for query in asked)
        return isinstance(reply, str) and "60.000" in reply and "11" in wanted and "12" in wanted

    cases: list[tuple[str, str, Callable[[str], bool]]] = [
        ("Chuyển tiền", "Bank 85k cho Lan giúp mình nhé",
         lambda text: PaymentIntent.model_validate(provider.parse_payment(text)) == PaymentIntent(wants_transfer=True, amount=85_000)),
        ("Chia tiền", "Ăn lẩu hết 400 nghìn, chia cho Mai, Lan, Minh, riêng Minh trả gấp đôi", split),
        ("Câu hỏi về ví", "Mấy đứa kia còn thiếu mình bao nhiêu?",
         lambda text: Question.model_validate(provider.parse_question(text)).kind == "receivables"),
        ("Hiểu lệnh quét", "Xem giúp mình cái mã bên kia vừa gửi là của ai",
         lambda text: Question.model_validate(provider.parse_question(text)).kind == "read_qr"),
        ("Hiểu lệnh quét rồi chuyển", "Quét mã đó rồi bank 50k giúp mình",
         lambda text: Question.model_validate(provider.parse_question(text)).kind == "transfer"),
        ("Hiểu lệnh tạo bill", BILL, lambda text: Question.model_validate(provider.parse_question(text)).kind == "create_bill"),
        ("Tiền riêng từng người", BILL, fixed),
        ("Bill thu tiền một người", ONE_PAYER, one_payer),
        ("Trò chuyện", "Chào bạn, bạn giúp được gì cho mình?", lambda text: asks(text).kind == "other"),
        ("Hỏi thời gian khoản cần thu", "Liệt kê thời gian các khoản cần thu", lambda text: asks(text).kind == "receivables"),
        ("Hỏi khoản cần trả", "Thống kê số tiền cần trả và thời hạn", lambda text: asks(text).kind == "debts"),
        ("Thống kê một tháng cụ thể", "Thống kê tất cả ở tháng 12", lambda text: (found := asks(text)).kind == "stats" and found.has_period),
        ("Từ chối câu ngoài app", "Thời tiết Hà Nội hôm nay thế nào?", lambda text: asks(text).topic == "out_of_scope"),
        ("Từ chối dữ liệu người khác", "Số dư ví của An là bao nhiêu?", lambda text: asks(text).topic == "other_account"),
        ("Gọi tool để so sánh hai tháng", "So sánh số tiền mình cần trả tháng 11 với tháng 12", tool_calling),
        ("Dùng được Whisper (chưa thử giọng thật)", "", lambda _: isinstance(provider.transcribe(silence(), "audio/wav"), str)),
    ]
    passed = True
    for label, text, run in cases:
        try:
            ok, reason = run(text), "Gọi được nhưng kết quả chưa đúng mong đợi."
        except ProviderError as error:
            ok, reason = False, HINTS.get(str(error), f"Groq báo lỗi: {error}.")
        except httpx.HTTPError as error:
            ok, reason = False, f"Không kết nối được Groq ({type(error).__name__})."
        except (ValueError, KeyError, TypeError, IndexError):
            ok, reason = False, "Groq trả kết quả không hợp lệ."
        print(f"✓ {label}" if ok else f"✗ {label}: {reason}")
        passed = passed and ok
    return passed


def main() -> int:
    env_file = config.BACKEND_DIR / ".env"
    if config.read_env_file(env_file).get("AGENT_PROVIDER") == "groq":
        prompt = "Dán API key Groq mới, hoặc bấm Enter để dùng key đã lưu (key không hiện ra): "
    else:
        prompt = "Dán API key Groq (key không hiện ra): "
    key = getpass.getpass(prompt).strip()
    if key:
        if not key.startswith("gsk_") or not key.isascii() or not key.replace("_", "").isalnum():
            print("Key chưa đúng. Key Groq bắt đầu bằng gsk_. Chưa lưu gì.")
            return 1
        # Xóa tên model cũ, vì có thể là model của nhà cung cấp khác.
        save(env_file, {"AGENT_PROVIDER": "groq", "AGENT_API_KEY": key, "AGENT_MODEL": ""})
        print("Đã lưu vào backend/.env (Git bỏ qua file này).")
    try:
        settings = config.load_settings()
        if settings.agent_provider != "groq":
            raise ValueError("Chưa bật Groq. Chạy lại rồi dán key. Nếu đã dán, hãy bỏ biến môi trường AGENT_PROVIDER.")
        provider = GroqProvider(settings)
    except ValueError as error:
        print(error)
        return 1
    if key and settings.agent_api_key != key:
        print("Biến môi trường AGENT_API_KEY đang ghi đè key vừa lưu. Hãy bỏ biến này rồi chạy lại.")
        return 1
    print(f"Đang gọi thử {provider.model} bằng 15 câu mẫu và một giây im lặng…")
    try:
        passed = check(provider)
    finally:
        provider.close()
    print("Xong. Khởi động lại backend để dùng Groq." if passed
          else "Chưa đạt tất cả. Khi Groq lỗi, app vẫn dùng bộ luật.")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
