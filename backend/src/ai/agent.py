"""Điều phối AI: gọi provider, kiểm tra kết quả và dùng bộ luật khi provider gặp lỗi."""
import logging
import re
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import TypeVar

from ..config import Settings
from ..textutil import SELF_WORDS, find_amounts, fold, is_self, nfc
from .providers.base import AgentProvider, ProviderError
from .providers.external import ExternalProvider
from .providers.groq import GroqProvider
from .providers.rules import RulesProvider
from .types import AgentResult, ChatTurn, PaymentIntent, Question, QuestionKind, SplitPlan

log = logging.getLogger("pay_agent")
Result = TypeVar("Result", bound=AgentResult)


def check_split(plan: SplitPlan, text: str) -> None:
    """Không nhận tên hoặc số tiền mà người dùng không nói."""
    if plan.clarification:
        return
    folded = fold(text)
    # "chia với Lan" nghĩa là có cả người nói, nên AI được thêm "tôi".
    mentions_self = re.search(rf"(?<!\w)(?:{'|'.join(SELF_WORDS)}|với)(?!\w)", nfc(text).lower())
    for name in plan.members:
        if is_self(name) and mentions_self:
            continue
        if not re.search(rf"(?<!\w){re.escape(fold(name))}(?!\w)", folded):
            raise ValueError("có thành viên không xuất hiện trong câu")
    heard = find_amounts(text)
    amounts = [item.amount for item in plan.items]
    if heard and sum(amounts) not in heard and not all(amount in heard for amount in amounts):
        raise ValueError("số tiền không khớp với câu")


# AI không thực hiện được thao tác nào trong ví, nên không nhận câu nói rằng mình đã làm.
_CLAIM = re.compile(
    r"(?:^|[.!?\n]\s*|\b(?:minh|toi|pay agent|he thong|app)\s+)(?:da|vua)\s+(?:\w+\s+){0,2}?"
    r"(?:chuyen|tra|thanh toan|nap|tao|nhac|xoa|huy|xac nhan)\b"
    r"|\b(?:chuyen|tra|thanh toan|nap|tao|xoa|huy)(?:\s+\w+){0,2}\s+thanh cong\b"
)


def check_reply(question: Question, text: str, history: Sequence[ChatTurn]) -> None:
    """Chặn câu trả lời tự nêu số tiền, nói đã làm thay hoặc chứa liên kết."""
    if question.kind != QuestionKind.OTHER:
        return
    if not question.reply:
        raise ProviderError("thiếu câu trả lời")
    said = {amount for part in (text, *(turn.text for turn in history if turn.role == "user")) for amount in find_amounts(part)}
    if not set(find_amounts(question.reply)) <= said:
        raise ProviderError("câu trả lời có số tiền tự nêu")
    if _CLAIM.search(fold(question.reply)):
        raise ProviderError("câu trả lời nhận là đã thực hiện thao tác")
    if re.search(r"https?://|www\.", question.reply, re.IGNORECASE):
        raise ProviderError("câu trả lời có liên kết")


class Agent:
    def __init__(self, provider: AgentProvider, timeout: float):
        self.provider = provider
        self.timeout = timeout
        self.rules = RulesProvider()
        self._local = self if isinstance(provider, RulesProvider) else Agent(self.rules, timeout)
        self._pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="agent")

    def close(self) -> None:
        self._pool.shutdown(wait=False, cancel_futures=True)
        if isinstance(self.provider, GroqProvider):
            self.provider.close()

    def for_consent(self, consent: str) -> "Agent":
        """Người dùng phải đồng ý đúng provider đang chạy. Chưa đồng ý thì chỉ dùng bộ luật."""
        return self if consent == self.provider.name else self._local

    def _run(self, method: str, text: str, result_type: type[Result],
             check: Callable[[Result, str], None] | None = None, *extra: object) -> tuple[Result, str]:
        """Trả (kết quả, tên provider đã xử lý)."""
        if not isinstance(self.provider, RulesProvider):
            future = None
            try:
                future = self._pool.submit(getattr(self.provider, method), text, *extra)
                result = result_type.model_validate(future.result(timeout=self.timeout))
                if check:
                    check(result, text)
                return result, self.provider.name
            except Exception as error:  # noqa: BLE001 - provider lỗi kiểu gì cũng không được làm hỏng luồng chính
                if future:
                    future.cancel()
                # Chỉ ghi loại lỗi, vì nội dung lỗi có thể chứa câu của người dùng hoặc API key.
                reason = str(error) if isinstance(error, ProviderError) else type(error).__name__
                log.warning("Provider %s lỗi ở %s (%s), chuyển sang bộ luật", self.provider.name, method, reason)
        return getattr(self.rules, method)(text, *extra), self.rules.name

    def parse_payment(self, text: str) -> tuple[PaymentIntent, str]:
        return self._run("parse_payment", text, PaymentIntent)

    def parse_split(self, text: str) -> tuple[SplitPlan, str]:
        return self._run("parse_split", text, SplitPlan, check_split)

    def parse_question(self, text: str, history: Sequence[ChatTurn] = ()) -> tuple[Question, str]:
        return self._run("parse_question", text, Question, lambda result, said: check_reply(result, said, history), history)


def build_agent(settings: Settings) -> Agent:
    providers = {"groq": GroqProvider, "external": ExternalProvider}
    build = providers.get(settings.agent_provider)
    return Agent(build(settings) if build else RulesProvider(), settings.agent_timeout)
