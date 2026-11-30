"""SLOT GẮN API AI CỦA NHÓM.

Cách gắn:
1. Trong backend/.env, đặt AGENT_PROVIDER=external và điền AGENT_API_URL, AGENT_API_KEY, AGENT_MODEL.
2. Viết `_complete()` để gọi API và trả về JSON của mô hình (dạng dict).
3. Chạy `python -m pytest`, khởi động lại server rồi xem GET /api/v1/health.
   Trường `provider` trong phản hồi của Agent cho biết câu đó do "external" hay "rules" xử lý.

Những điều cần biết:
- Cấu trúc JSON nằm trong ai/types.py và ai/prompts/. Trả sai cấu trúc thì Agent tự dùng bộ luật.
- Báo lỗi bằng exception. Agent sẽ bắt lỗi, ghi log và dùng bộ luật.
- Đặt timeout của request bằng self.settings.agent_timeout để luồng không bị treo.
- Hàm có thể được gọi từ nhiều luồng cùng lúc.
- Không ghi log API key hoặc câu của người dùng.
- API AI chỉ nhận câu của người dùng và các câu trò chuyện trước với chính provider này. Số tiền, quyền và trạng thái giao dịch do backend quyết định.
"""
from collections.abc import Sequence
from typing import Any

from ...config import Settings
from ..types import ChatTurn
from .base import load_prompt


class ExternalProvider:
    name = "external"

    def __init__(self, settings: Settings):
        self.settings = settings

    def _complete(self, system_prompt: str, text: str, history: Sequence[ChatTurn] = ()) -> dict[str, Any]:
        """Gửi system_prompt, các câu trước (history) và text tới API, rồi trả JSON mà mô hình sinh ra."""
        raise NotImplementedError("Chưa gắn API AI. Xem hướng dẫn ở đầu file external.py.")

    def parse_payment(self, text: str) -> dict[str, Any]:
        return self._complete(load_prompt("payment.v1"), text)

    def parse_split(self, text: str) -> dict[str, Any]:
        return self._complete(load_prompt("split.v3"), text)

    def parse_question(self, text: str, history: Sequence[ChatTurn] = ()) -> dict[str, Any]:
        return self._complete(load_prompt("chat.v3"), text, history)
