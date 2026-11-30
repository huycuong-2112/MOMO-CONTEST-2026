"""Gọi model trên Groq. Chỉ gửi prompt, câu của người dùng và các câu trò chuyện trước với Groq.

Tài liệu: https://console.groq.com/docs/structured-outputs
"""
import json
from collections.abc import Sequence
from typing import Any

import httpx

from ...config import Settings
from ..types import ChatTurn, QuestionKind
from .base import ProviderError, load_prompt

# Địa chỉ cố định để API key không bị gửi nhầm sang máy chủ khác.
URL = "https://api.groq.com/openai/v1/chat/completions"
DEFAULT_MODEL = "openai/gpt-oss-120b"  # chế độ strict chỉ có ở GPT-OSS 20B và 120B


def _object(**properties: Any) -> dict[str, Any]:
    """Chế độ strict yêu cầu mọi trường đều bắt buộc và không có trường lạ."""
    return {"type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}


def _array(items: dict[str, Any]) -> dict[str, Any]:
    return {"type": "array", "items": items}


_TEXT, _INTEGER = {"type": "string"}, {"type": "integer"}
PAYMENT = _object(wants_transfer={"type": "boolean"}, amount={"type": ["integer", "null"]})
SPLIT = _object(
    title=_TEXT, members=_array(_TEXT),
    items=_array(_object(name=_TEXT, amount=_INTEGER, participants=_array(_object(name=_TEXT, weight=_INTEGER)))),
    clarification={"type": ["string", "null"]},
)
QUESTION = _object(kind={"type": "string", "enum": [kind.value for kind in QuestionKind]}, reply={"type": ["string", "null"]})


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

    def parse_payment(self, text: str) -> dict[str, Any]:
        return self._complete("payment.v1", PAYMENT, text)

    def parse_split(self, text: str) -> dict[str, Any]:
        return self._complete("split.v2", SPLIT, text)

    def parse_question(self, text: str, history: Sequence[ChatTurn] = ()) -> dict[str, Any]:
        return self._complete("chat.v2", QUESTION, text, history)
