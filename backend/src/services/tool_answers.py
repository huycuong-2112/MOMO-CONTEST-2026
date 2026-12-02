"""Trả lời bằng tool calling. Groq chọn dữ liệu cần xem và viết câu trả lời. Code quyết định tài khoản, ngày và phép tính.

`account` luôn lấy từ token của máy. Tool không có tham số tài khoản, nên Groq không chọn được dữ liệu của người khác.
Kết quả tool được gửi cho Groq, nên chỉ dùng khi người dùng đã đồng ý gửi dữ liệu.
"""
import logging
import re
import time
from dataclasses import dataclass, replace
from datetime import datetime
from itertools import combinations
from sqlite3 import Connection

from ..ai import tools
from ..ai.agent import Agent
from ..ai.providers.base import ProviderError, load_prompt
from ..ai.tools import Query
from ..ai.types import Missing, Question, QuestionKind, Topic
from ..db import Database, now_ms
from ..repositories import accounts
from ..repositories.accounts import Account
from ..schemas.api import AgentMessageIn, TraceStep
from ..textutil import fold, is_self, mentions, money, nfc, same_name
from . import periods, reply_check, trace, wallet_answers
from .periods import VIETNAM, Span, UnclearPeriod
from .wallet_answers import Filter

log = logging.getLogger("pay_agent")
TIME_LIMIT = 12.0  # frontend chờ tối đa 15 giây
MAX_ITEMS = 12
MAX_RESULT = 4_000  # số ký tự, vì gói miễn phí của Groq giới hạn số token mỗi phút
_WEEKDAYS = ("thứ Hai", "thứ Ba", "thứ Tư", "thứ Năm", "thứ Sáu", "thứ Bảy", "Chủ nhật")
# Câu hỏi cả hiện tại lẫn một khoảng thời gian, như "nợ hiện tại và giao dịch tháng 12".
_NOW = re.compile(r"(?<!\w)(?:hiện\s+(?:tại|giờ|nay)|bây\s+giờ|lúc\s+này)(?!\w)")
# Không lọc theo thời gian, vì app chỉ có số dư và hồ sơ hiện tại.
_CURRENT = ("balance", "profile")


@dataclass(frozen=True)
class Written:
    """Câu trả lời đã sẵn sàng để hiện. `data` là số liệu do code viết, để người dùng đối chiếu."""

    kind: QuestionKind
    reply: str
    data: str | None = None
    by_ai: bool = False
    trace: tuple[TraceStep, ...] = ()  # các bước sau bước xét quyền


class _Stop(Exception):
    """Dừng và dùng ngay kết quả này, không gọi Groq nữa."""

    def __init__(self, result: "Question | Written"):
        self.result = result


class _Session:
    """Các truy vấn của một câu hỏi, luôn cùng một tài khoản."""

    def __init__(self, db: Database, account: Account, body: AgentMessageIn):
        self.db, self.account, self.text = db, account, body.text
        self.asked = [body.text, *(turn.text for turn in body.history if turn.role == "user")]
        # Groq có thể hỏi tiếp về người hoặc bill đã có trong câu trả lời trước và trong dữ liệu vừa lấy.
        self.seen = [turn.text for turn in body.history] + [body.text]
        self.done: list[tuple[QuestionKind, Filter]] = []
        self.totals: list[tuple[str, int]] = []
        self.evidence: list[str] = []
        self.unclear_period = False
        self.calls: list[str] = []  # từng truy vấn get_data, để hiện trong bảng tiến trình

    def get_data(self, queries: list[Query]) -> str:
        with self.db.read() as conn:
            if wallet_answers.asks_about_others(conn, self.account, Question(kind=QuestionKind.OTHER), self.text):
                raise _Stop(Question(kind=QuestionKind.OTHER, topic=Topic.OTHER_ACCOUNT))
            spans = self._spans(conn, queries)
            results = [self._run(conn, query, span) for query, span in zip(queries, spans, strict=True)]
        result = tools.as_json({"results": results, "calculations": self._calculations()})
        if len(result) > MAX_RESULT:
            # Cắt cả phần dùng để đối chiếu, để Groq không được nêu số mà nó chưa nhận.
            result = result[:MAX_RESULT] + "… (kết quả quá dài nên đã được rút gọn, hãy nói là còn mục chưa liệt kê)"
        self.evidence.append(result)
        self.seen.append(result)
        return result

    def _spans(self, conn: Connection, queries: list[Query]) -> list[Span | UnclearPeriod | None]:
        """Đổi chữ chỉ thời gian ra ngày. Không để Groq bỏ sót hay tự thêm thời gian."""
        spans: list[Span | UnclearPeriod | None] = []
        timed = any(wallet_answers.TIME_WORD.search(nfc(line).lower()) or wallet_answers.is_time(line) for line in self.asked)
        for query in queries:
            try:
                spans.append(periods.parse(query.period, now_ms()) if query.period and timed else None)
                if query.period and timed and spans[-1] is None:
                    spans[-1] = UnclearPeriod()
            except UnclearPeriod as error:
                spans.append(error)
        dated = [index for index, query in enumerate(queries) if query.source not in _CURRENT]
        try:
            said = wallet_answers.said_span(conn, self.account, self.text)
        except UnclearPeriod:
            # Câu như "đầu tháng 12" hoặc so sánh nhiều tháng. Groq phải nêu rõ từng khoảng, không được bỏ bộ lọc.
            if dated and any(spans[index] is None for index in dated):
                raise _Stop(Written(QuestionKind.STATS, wallet_answers.UNCLEAR_PERIOD,
                                    trace=self.trace("Chưa rõ khoảng thời gian, nên hỏi lại thay vì đoán", ok=False))) from None
            return spans
        # "Thống kê tháng 12" mà Groq chỉ ghi tháng cho một truy vấn thì thêm cho các truy vấn còn lại.
        if said and said is not periods.EVERYTHING and not _NOW.search(nfc(self.text).lower()):
            spans = [said if index in dated and span is None else span for index, span in enumerate(spans)]
        return spans

    def _run(self, conn: Connection, query: Query, span: Span | UnclearPeriod | None) -> dict[str, str]:
        kind = QuestionKind(query.source)
        people = [name for name in query.people if not is_self(name) and not same_name(name, self.account.name)]
        if people and query.source in _CURRENT:
            raise _Stop(Question(kind=QuestionKind.OTHER, topic=Topic.OTHER_ACCOUNT))
        titles = [title for title in query.titles if not wallet_answers.is_time(title) or self._known(title)]
        source = trace.SOURCES[query.source]
        if isinstance(span, UnclearPeriod):
            self.unclear_period = True
            self.calls.append(f"{source}: chưa rõ thời gian")
            return {"source": query.source, "error": "Chưa rõ khoảng thời gian. Hãy hỏi lại người dùng."}
        if not all(self._known(value) for value in (*people, *titles)):
            self.calls.append(f"{source}: có tên người dùng chưa nhắc tới")
            return {"source": query.source, "error": "Có tên mà người dùng chưa nhắc tới. Hãy hỏi lại người dùng."}
        limit = min(query.limit, MAX_ITEMS) if query.limit and query.limit > 0 else MAX_ITEMS
        missing = {Missing.DUE_DATE} if wallet_answers.asks_due_date(self.text) and query.source in ("debts", "receivables") else set()
        wanted = Filter(people, titles, None if span is periods.EVERYTHING else span, False, query.order, limit, missing, full=True)
        self.done.append((kind, wanted))
        label = wanted.span.label if wanted.span and query.source not in _CURRENT else ""
        scope = ", ".join([*(f"người: {name}" for name in people), *(f"bill: {title}" for title in titles)])
        self.calls.append(f"{source} ({label or ('hiện tại' if query.source in _CURRENT else 'mọi lúc')}{', ' + scope if scope else ''})")
        for name, value in wallet_answers.totals(conn, self.account, kind, wanted):
            who = f" của {', '.join(people)}" if people else ""
            what = f" ({', '.join(titles)})" if titles else ""
            self.totals.append((f"{name}{who}{what}" + (f" {label}" if label else ""), value))
        return {"source": query.source, "period": label or ("hiện tại" if query.source in _CURRENT else "mọi lúc"),
                "data": wallet_answers.write(conn, self.account, kind, wanted)}

    def _known(self, value: str) -> bool:
        return any(mentions(fold(line), [fold(value)]) for line in self.seen)

    def _calculations(self) -> list[str]:
        """Code tính sẵn tổng và chênh lệch, để Groq không phải tự tính."""
        unique = list(dict(self.totals).items())[:4]
        lines = [f"{name} = {money(value)}" for name, value in unique]
        for (left, first), (right, second) in combinations(unique, 2):
            if first == second:
                lines.append(f"{left} bằng {right}")
            else:
                more, less = (left, right) if first > second else (right, left)
                lines.append(f"{more} nhiều hơn {less} {money(abs(first - second))}")
            lines.append(f"{left} cộng {right} = {money(first + second)}")
        return lines

    def _merged(self) -> list[tuple[QuestionKind, Filter]]:
        """Cần thu và cần trả cùng bộ lọc thì viết chung như một câu thống kê."""
        merged: list[tuple[QuestionKind, Filter]] = []
        both = {QuestionKind.RECEIVABLES, QuestionKind.DEBTS}
        for kind, wanted in self.done:
            same = next((index for index, (other, saved) in enumerate(merged) if {kind, other} == both
                         and (saved.people, saved.titles, saved.span) == (wanted.people, wanted.titles, wanted.span)), None)
            if same is None:
                merged.append((kind, wanted))
            else:
                merged[same] = (QuestionKind.STATS, wanted)
        return merged

    def written_by_code(self, conn: Connection) -> str:
        parts = list(dict.fromkeys(
            wallet_answers.write(conn, self.account, kind, replace(wanted, full=False, limit=min(wanted.limit, wallet_answers.MAX_LINES)))
            for kind, wanted in self._merged()))
        return "\n\n".join(parts + ([f"So sánh: {self._calculations()[2]}."] if len(dict(self.totals)) == 2 and self._comparable() else []))

    def _comparable(self) -> bool:
        """Chỉ tự thêm câu so sánh khi cùng một loại số liệu ở hai khoảng khác nhau."""
        return len(self.done) == 2 and self.done[0][0] == self.done[1][0]

    def trace(self, check: str, ok: bool = True) -> tuple[TraceStep, ...]:
        """Các bước đã chạy. `check` là kết quả bước cuối, hoặc lý do dừng."""
        steps = [TraceStep(stage="understand", text=f"Groq gọi tool get_data với {len(self.calls)} truy vấn"),
                 TraceStep(stage="tool", text="get_data: " + "; ".join(self.calls) if self.calls else "Chưa gọi tool", ok=ok or bool(self.done))]
        if self.done:
            steps.append(trace.data(self.totals, len(self.done)))
        steps.append(TraceStep(stage="check", text=check, ok=ok))
        return tuple(steps) if self.done or not ok else tuple(steps[:1])

    def kind(self) -> QuestionKind:
        kinds = {kind for kind, _ in self.done}
        return kinds.pop() if len(kinds) == 1 else QuestionKind.STATS


def answer(db: Database, agent: Agent, account: Account, body: AgentMessageIn) -> tuple[Question, str] | Written | None:
    """Trả (Question, provider) để app xử lý như trước, Written để hiện luôn, hoặc None để dùng cách phân loại cũ."""
    session, deadline = _Session(db, account, body), time.monotonic() + TIME_LIMIT

    def chat(messages, available, choice):
        left = deadline - time.monotonic()
        if left <= 0:
            raise ProviderError("hết thời gian")
        return agent.chat(messages, available, choice, left)

    today = datetime.fromtimestamp(now_ms() / 1000, VIETNAM)
    # Phần thay đổi nằm cuối để Groq dùng lại được phần prompt cố định trong bộ nhớ đệm.
    system = (load_prompt("tools.v1") + f"\nHôm nay là {_WEEKDAYS[today.weekday()]}, {today:%d/%m/%Y}, giờ Việt Nam. "
              f"Người dùng máy tên là {tools.as_json(account.name)}.")
    try:
        result = tools.run(chat, system, body.history, body.text, session.get_data)
    except _Stop as stop:
        return stop.result if isinstance(stop.result, Written) else (stop.result, agent.provider.name)
    except Exception as error:  # noqa: BLE001 - Groq lỗi kiểu gì cũng phải có câu trả lời
        # Chỉ ghi loại lỗi, vì nội dung lỗi có thể chứa dữ liệu của người dùng.
        log.warning("Tool calling lỗi (%s)", str(error) if isinstance(error, ProviderError) else type(error).__name__)
        if not session.done:
            # Lỗi 400 thường do Groq chọn sai tool, nên thử cách phân loại cũ nếu còn đủ thời gian. Lỗi khác thì dùng bộ luật.
            return None if str(error) == "HTTP 400" and deadline - time.monotonic() >= agent.timeout else (agent.rules.parse_question(body.text), agent.rules.name)
        return _code_only(db, session)
    if isinstance(result, Question):
        return result, agent.provider.name
    if not session.done:  # mọi truy vấn đều báo lỗi nên chưa có dữ liệu nào
        if session.unclear_period:
            return Written(QuestionKind.STATS, wallet_answers.UNCLEAR_PERIOD,
                           trace=session.trace("Chưa rõ khoảng thời gian, nên hỏi lại thay vì đoán", ok=False))
        return Question(kind=QuestionKind.OTHER, topic=Topic.UNCLEAR), agent.provider.name
    reply = reply_check.clean(result)
    with db.read() as conn:
        others = [row["name"] for row in accounts.list_all(conn, account.session_id) if row["id"] != account.id]
        reason = reply_check.problem(reply, "\n".join([*session.evidence, system[-120:]]), "\n".join(session.asked), others)
        data = session.written_by_code(conn)
    if reason:
        log.warning("Không dùng câu Groq viết (%s)", reason)
        return Written(session.kind(), data, trace=session.trace(f"Câu của Groq chưa khớp dữ liệu ({reason}), nên app dùng câu do code viết"))
    return Written(session.kind(), reply, data, by_ai=True,
                   trace=session.trace("Đạt: số tiền, ngày và tên đều có trong dữ liệu. Hiện câu Groq viết kèm số liệu gốc"))


def _code_only(db: Database, session: _Session) -> Written:
    with db.read() as conn:
        return Written(session.kind(), session.written_by_code(conn),
                       trace=session.trace("Groq lỗi giữa chừng, nên app dùng câu do code viết từ dữ liệu đã đọc"))
