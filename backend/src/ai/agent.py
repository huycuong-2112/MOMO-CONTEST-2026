"""Điều phối AI: gọi provider, kiểm tra kết quả và dùng bộ luật khi provider gặp lỗi."""
import logging
import re
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import TypeVar

from ..config import Settings
from ..textutil import find_amounts, fold
from .providers.base import AgentProvider
from .providers.external import ExternalProvider
from .providers.rules import RulesProvider
from .types import AgentResult, PaymentIntent, Question, SplitPlan

log = logging.getLogger("pay_agent")
Result = TypeVar("Result", bound=AgentResult)


def _check_split(plan: SplitPlan, text: str) -> None:
    """Không nhận tên hoặc số tiền mà người dùng không nói."""
    if plan.clarification:
        return
    folded = fold(text)
    for name in plan.members:
        if not re.search(rf"(?<!\w){re.escape(fold(name))}(?!\w)", folded):
            raise ValueError("có thành viên không xuất hiện trong câu")
    heard = find_amounts(text)
    amounts = [item.amount for item in plan.items]
    if heard and sum(amounts) not in heard and not all(amount in heard for amount in amounts):
        raise ValueError("số tiền không khớp với câu")


class Agent:
    def __init__(self, provider: AgentProvider, timeout: float):
        self.provider = provider
        self.timeout = timeout
        self.rules = RulesProvider()
        self._pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="agent")

    def close(self) -> None:
        self._pool.shutdown(wait=False, cancel_futures=True)

    def _run(self, method: str, text: str, result_type: type[Result],
             check: Callable[[Result, str], None] | None = None) -> tuple[Result, str]:
        """Trả (kết quả, tên provider đã xử lý)."""
        if not isinstance(self.provider, RulesProvider):
            future = None
            try:
                future = self._pool.submit(getattr(self.provider, method), text)
                result = result_type.model_validate(future.result(timeout=self.timeout))
                if check:
                    check(result, text)
                return result, self.provider.name
            except Exception as error:  # noqa: BLE001 - provider lỗi kiểu gì cũng không được làm hỏng luồng chính
                if future:
                    future.cancel()
                # Chỉ ghi loại lỗi, vì nội dung lỗi có thể chứa câu của người dùng hoặc API key.
                log.warning("Provider %s lỗi ở %s (%s), chuyển sang bộ luật", self.provider.name, method, type(error).__name__)
        return getattr(self.rules, method)(text), self.rules.name

    def parse_payment(self, text: str) -> tuple[PaymentIntent, str]:
        return self._run("parse_payment", text, PaymentIntent)

    def parse_split(self, text: str) -> tuple[SplitPlan, str]:
        return self._run("parse_split", text, SplitPlan, _check_split)

    def parse_question(self, text: str) -> tuple[Question, str]:
        return self._run("parse_question", text, Question)


def build_agent(settings: Settings) -> Agent:
    provider = ExternalProvider(settings) if settings.agent_provider == "external" else RulesProvider()
    return Agent(provider, settings.agent_timeout)
