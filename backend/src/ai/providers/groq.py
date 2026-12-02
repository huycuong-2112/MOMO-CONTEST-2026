"""Gọi model trên Groq. Các hàm parse_* chỉ gửi prompt, câu của người dùng và các câu trò chuyện trước với Groq.
Riêng chat() gửi thêm kết quả tool, gồm dữ liệu ví của người dùng máy.

Tài liệu: https://console.groq.com/docs/structured-outputs
"""
import json
import re
from collections.abc import Iterable, Sequence
from typing import Any

import httpx

from ...config import Settings
from ..types import ChatTurn, Missing, Order, QuestionKind, Topic
from .base import ProviderError, load_prompt

# Địa chỉ cố định để API key không bị gửi nhầm sang máy chủ khác.
URL = "https://api.groq.com/openai/v1/chat/completions"
AUDIO_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
# Whisper hay tự nghĩ ra câu kết video YouTube khi chỉ có tiếng ồn hoặc im lặng, nhất là bản turbo.
_MADE_UP = re.compile(r"subscribe|đăng\s*ký\s*kênh|ghiền\s*mì\s*gõ|like\s*(?:và|,)\s*share|bỏ\s*lỡ\s*những\s*video", re.IGNORECASE)
AUDIO_MODEL = "whisper-large-v3-turbo"  # nhanh và rẻ hơn large-v3, đổi lại có thể nghe sai tên hoặc số tiền nhiều hơn
AUDIO_TYPES = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/wav": "wav"}
DEFAULT_MODEL = "openai/gpt-oss-120b"  # chế độ strict chỉ có ở GPT-OSS 20B và 120B


def _object(**properties: Any) -> dict[str, Any]:
    """Chế độ strict yêu cầu mọi trường đều bắt buộc và không có trường lạ."""
    return {"type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}


def _array(items: dict[str, Any]) -> dict[str, Any]:
    return {"type": "array", "items": items}


def _choice(values: Iterable[str]) -> dict[str, Any]:
    return {"type": "string", "enum": [str(value) for value in values]}


_TEXT, _INTEGER = {"type": "string"}, {"type": "integer"}
PAYMENT = _object(wants_transfer={"type": "boolean"}, amount={"type": ["integer", "null"]})
SPLIT = _object(
    title=_TEXT, members=_array(_TEXT), without_me={"type": "boolean"},
    items=_array(_object(name=_TEXT, amount=_INTEGER, participants=_array(_object(
        name=_TEXT, weight=_INTEGER, amount={"type": ["integer", "null"]})))),
    clarification=_choice(("none", "total", "payer", "conflict", "unclear")),
)
# Không có trường chữ tự do nào để viết câu trả lời. people và titles chỉ được dùng khi có trong câu người dùng nói.
QUESTION = _object(
    kind=_choice(QuestionKind), topic=_choice(Topic), people=_array(_TEXT), titles=_array(_TEXT), has_period={"type": "boolean"},
    order=_choice(Order), limit={"type": ["integer", "null"]}, missing=_array(_choice(Missing)),
)


class GroqProvider:
    name = "groq"

    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None):
        if not settings.agent_api_key:
            raise ValueError("AGENT_PROVIDER=groq cần API key. Chạy: python -m src.ai.setup_groq")
        self.model = settings.agent_model or DEFAULT_MODEL
        # Mặc định httpx không đi theo chuyển hướng, nên key chỉ được gửi tới đúng địa chỉ trên.
        self._client = httpx.Client(
            headers={"Authorization": f"Bearer {settings.agent_api_key}"},
            timeout=settings.agent_timeout, transport=transport,
        )

    def close(self) -> None:
        self._client.close()

    def _complete(self, prompt: str, schema: dict[str, Any], text: str,
                  history: Sequence[ChatTurn] = ()) -> dict[str, Any]:
        response = self._client.post(URL, json={
            "model": self.model,
            "messages": [
                {"role": "system", "content": load_prompt(prompt)},
                *({"role": turn.role, "content": turn.text} for turn in history),
                {"role": "user", "content": text},
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": prompt.split(".")[0], "strict": True, "schema": schema},
            },
            "reasoning_effort": "low",
            "include_reasoning": False,
            "max_completion_tokens": 2048,
            "temperature": 0,
        })
        if response.status_code != 200:
            # Không dùng nội dung phản hồi, vì có thể chứa câu của người dùng.
            raise ProviderError(f"HTTP {response.status_code}")
        choice = response.json()["choices"][0]
        if choice["finish_reason"] != "stop" or not choice["message"].get("content"):
            raise ProviderError("câu trả lời chưa hoàn chỉnh")
        return json.loads(choice["message"]["content"])

    def chat(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None, tool_choice: str | None) -> dict[str, Any]:
        """Gọi Groq một lần khi dùng tool. `messages` có dữ liệu ví, nên chỉ gọi khi người dùng đã đồng ý gửi dữ liệu."""
        response = self._client.post(URL, json={
            "model": self.model, "messages": messages,
            **({"tools": tools, "tool_choice": tool_choice} if tools else {}),
            "reasoning_effort": "low", "include_reasoning": False, "max_completion_tokens": 1024, "temperature": 0,
        })
        if response.status_code != 200:
            raise ProviderError(f"HTTP {response.status_code}")
        choice = response.json()["choices"][0]
        if choice["finish_reason"] not in ("stop", "tool_calls"):
            raise ProviderError("câu trả lời chưa hoàn chỉnh")
        return choice["message"]

    def transcribe(self, audio: bytes, content_type: str) -> str:
        """Chuyển giọng nói tiếng Việt thành chữ. Trả chuỗi rỗng nếu không có tiếng nói."""
        response = self._client.post(
            AUDIO_URL,
            files={"file": ("voice." + AUDIO_TYPES[content_type], audio, content_type)},
            data={"model": AUDIO_MODEL, "language": "vi", "response_format": "verbose_json", "temperature": "0"},
        )
        if response.status_code != 200:
            raise ProviderError(f"HTTP {response.status_code}")
        result = response.json()
        # Khi im lặng, Whisper có thể tự nghĩ ra câu. Bỏ các đoạn nhiều khả năng không có tiếng nói.
        segments = result.get("segments")
        if segments:
            return " ".join(part["text"].strip() for part in segments
                            if part.get("no_speech_prob", 0) < 0.6 and not _MADE_UP.search(part["text"])).strip()
        return "" if _MADE_UP.search(result["text"]) else result["text"].strip()

    def parse_payment(self, text: str) -> dict[str, Any]:
        return self._complete("payment.v1", PAYMENT, text)

    def parse_split(self, text: str) -> dict[str, Any]:
        return self._complete("split.v5", SPLIT, text)

    def parse_question(self, text: str, history: Sequence[ChatTurn] = ()) -> dict[str, Any]:
        return self._complete("chat.v7", QUESTION, text, history)
