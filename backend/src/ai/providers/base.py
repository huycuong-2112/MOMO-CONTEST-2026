"""Giao diện chung của mọi provider AI."""
from pathlib import Path
from typing import Any, Protocol

from ..types import PaymentIntent, Question, SplitPlan

PROMPTS_DIR = Path(__file__).resolve().parent.parent / "prompts"


class AgentProvider(Protocol):
    """Provider chỉ nhận câu của người dùng và trả model trong types.py, hoặc dict có cùng cấu trúc."""

    name: str

    def parse_payment(self, text: str) -> PaymentIntent | dict[str, Any]: ...

    def parse_split(self, text: str) -> SplitPlan | dict[str, Any]: ...

    def parse_question(self, text: str) -> Question | dict[str, Any]: ...


def load_prompt(name: str) -> str:
    return (PROMPTS_DIR / f"{name}.md").read_text(encoding="utf-8")
