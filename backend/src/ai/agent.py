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
from .types import AgentResult, ChatTurn, PaymentIntent, Question, QuestionKind, SplitItem, SplitPlan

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
    # Che tên có số ở cuối như "Cường 1" để số đó không bị đọc thành tiền, kể cả khi viết "Cường 1 200 000".
    spoken = folded
    for name in sorted((fold(name) for name in plan.members), key=len, reverse=True):
        if re.search(r"[^\W\d]\s*\d{1,2}$", name):
            spoken = re.sub(rf"(?<!\w){re.escape(name)}(?!\w)", ";", spoken)
    heard = set(find_amounts(spoken))
    if not heard:
        return

    def stated(item: SplitItem) -> bool:
        """Tổng được nói ra, hoặc là tổng các phần đều được nói rõ."""
        parts = [part.amount for part in item.participants]
        return item.amount in heard or (all(part in heard for part in parts) and sum(parts) == item.amount)

    if sum(item.amount for item in plan.items) not in heard and not all(stated(item) for item in plan.items):
        raise ValueError("số tiền không khớp với câu")
    for item in plan.items:
        fixed = [part.amount for part in item.participants if part.amount is not None]
        unheard = [amount for amount in fixed if amount not in heard]
        # AI có thể tự tính giúp "phần còn lại" của đúng một người. Chỉ nhận khi code tính ra cùng kết quả.
        if unheard and not (len(unheard) == 1 and len(fixed) == len(item.participants) and sum(fixed) == item.amount):
            raise ValueError("phần tiền của một người không có trong câu")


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

    def transcribe(self, audio: bytes, content_type: str) -> str:
        """Không có phương án dự phòng: lỗi thì báo để người dùng nhập tay. Không ghi nội dung nghe được."""
        future = self._pool.submit(self.provider.transcribe, audio, content_type)
        try:
            return future.result(timeout=self.timeout)
        except Exception as error:  # noqa: BLE001 - chỉ báo loại lỗi an toàn
            future.cancel()
            reason = str(error) if isinstance(error, ProviderError) else type(error).__name__
            log.warning("Provider %s lỗi ở transcribe (%s)", self.provider.name, reason)
            raise ProviderError(reason) from None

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
