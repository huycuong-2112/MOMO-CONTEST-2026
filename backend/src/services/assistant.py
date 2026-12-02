"""Dùng kết quả của Agent để tạo bản nháp bill và trả lời về ví. Số liệu luôn lấy từ DB."""
import re

from ..ai.agent import Agent
from ..ai.providers.rules import one_side
from ..ai.types import QuestionKind, Topic
from ..db import Database
from ..errors import AppError
from ..repositories import accounts
from ..repositories.accounts import Account
from ..schemas.api import AgentMessageIn, AgentMessageOut, AgentSplitIn, AgentSplitOut, DraftPerson, TraceStep
from ..textutil import SELF_WORDS, fold, is_self, leaves_out, mentions, money, name_key, nfc, same_name
from . import tool_answers, trace, wallet_answers
from .bills import share_path
from .help_answers import ANSWERS
from .splitting import split_item


def _unclear(message: str) -> AppError:
    return AppError(422, "INTENT_UNCLEAR", message, "text")


# Các từ cho thấy người nói có thể cũng chia, nên không tự coi là bill thu tiền một người.
_SHARING = re.compile(r"(?<!\w)(?:chia|với|cùng|chung|mỗi\s+người|còn\s+lại|một\s+nửa"
                      r"|(?:tôi|mình|tớ)\s+và|và\s+(?:tôi|mình|tớ))(?!\w)")


def _only(text: str, name: str) -> bool:
    """Câu nói rõ "chỉ Nguyên" hoặc "một mình Nguyên"."""
    return bool(re.search(rf"(?<!\w)(?:chỉ|mỗi|một\s+mình)\s+(?:(?:có|mình|mỗi|một\s+mình)\s+)*{re.escape(name_key(name))}(?!\w)",
                          nfc(text).lower()))


# Câu hỏi lại khi lập bill. AI chỉ chọn mã.
_CLARIFY = {
    "total": "Tổng tiền của bill là bao nhiêu?",
    "payer": "Ai là người phải trả? Nhập tên giúp mình nhé.",
    "conflict": "Các phần chưa khớp nhau. Nói lại tổng tiền và phần của từng người giúp mình nhé.",
    "unclear": "Nhập tên bill, tổng tiền và ít nhất một người trả. Bạn có thể dùng câu mẫu bên dưới.",
}


def _grounded(label: str, text: str, fallback: str) -> str:
    """Tên bill và khoản chi chỉ gồm các từ người dùng đã nói. Nếu không thì dùng tên mặc định."""
    words = re.findall(r"\w+", fold(label))
    return label.strip() if words and set(words) <= set(re.findall(r"\w+", fold(text))) else fallback


def draft_split(db: Database, agent: Agent, account: Account, body: AgentSplitIn) -> AgentSplitOut:
    plan, provider = agent.parse_split(body.text)
    if plan.clarification:
        raise _unclear(_CLARIFY[plan.clarification])
    by_rules = provider == agent.rules.name

    def named(name: str) -> str:
        """Giữ nguyên tên người trả, không tìm trong database. Chỉ đổi tên của chính người dùng máy."""
        return account.name if is_self(name) or same_name(name, account.name) else name

    members = [named(name) for name in plan.members]
    if len({nfc(name).casefold() for name in members}) != len(members):
        raise _unclear(f"Tên {account.name} xuất hiện hai lần. Kiểm tra lại câu rồi thử lại.")
    items = [(item.amount, [(named(part.name), part.weight, part.amount) for part in item.participants]) for item in plan.items]
    with db.read() as conn:
        def available(name: str) -> bool:
            user = accounts.by_name(conn, account.session_id, name)
            return not user or user.id == account.id

        # Chủ bill là người dùng máy, có thể mang tên khác đã đặt trong bản nháp. Không chọn tên của người dùng khác.
        owner = next((name for wanted in (body.owner, account.name) for name in members
                      if same_name(name, wanted) and available(name)), None)
        listed = owner is not None
        owner = owner or (body.owner if body.owner and available(body.owner) else account.name)
        if listed and len(members) == 1:
            raise _unclear(f"Bill cần ít nhất một người trả khác {owner}. Ai là người trả?")
        me = {*SELF_WORDS, account.name, owner}
        # Với bill nhiều khoản, câu có thể chỉ nói về một khoản, nên phải khớp với cách hiểu của AI.
        left_out = leaves_out(body.text, me) and (plan.without_me or len(items) == 1)
        if listed and left_out:
            if any(same_name(name, owner) and fixed for _, parts in items for name, _, fixed in parts):
                raise _unclear(f"Câu vừa nói không có {owner}, vừa nêu phần của {owner}. Nói lại giúp mình nhé.")
            members.remove(owner)
            items = [(total, [part for part in parts if not same_name(part[0], owner)]) for total, parts in items]
            if not all(parts for _, parts in items):
                raise _unclear(f"Có khoản chỉ tính cho {owner}. Ai trả khoản đó?")
        elif not listed and len(members) == 1:
            # Bill thu tiền một người, dùng thay cho gửi QR.
            if not left_out and _SHARING.search(nfc(body.text).lower()) and not _only(body.text, members[0]):
                raise _unclear(f"Chỉ {members[0]} trả, hay {owner} cũng chia? Trả lời \"chỉ {members[0]} trả\" "
                               f"hoặc \"chia đều {owner} và {members[0]}\".")
        elif not listed and not left_out and not (plan.without_me and mentions(body.text, me)):
            # Mặc định chủ bill cũng chia chung. Chỉ tự thêm khi biết chắc phần của họ bằng những người khác.
            shared = [parts for _, parts in items if len(parts) == len(members)]
            uneven = any(len({weight for _, weight, _ in parts}) > 1 or any(fixed for *_, fixed in parts) for parts in shared)
            if not shared or uneven:
                raise _unclear(f"Mình chưa rõ phần của {owner}. Nói thêm số tiền của {owner}, hoặc \"không có tôi\" nếu {owner} không chia.")
            for parts in shared:
                parts.insert(0, (owner, parts[0][1], None))
            members.insert(0, owner)
    amounts = {nfc(name).casefold(): 0 for name in members}
    for total, parts in items:
        shares = split_item(total, [(weight, fixed) for _, weight, fixed in parts])
        if not shares:
            fixed_total = sum(fixed or 0 for *_, fixed in parts)
            if not fixed_total:
                raise _unclear("Số tiền quá nhỏ để chia cho từng người.")
            raise _unclear(f"Các phần đã nói cộng lại là {money(fixed_total)}, chưa khớp với tổng {money(total)}. "
                           "Kiểm tra lại số tiền từng người.")
        for (name, *_), part in zip(parts, shares, strict=True):
            amounts[nfc(name).casefold()] += part
    if min(amounts.values()) < 1:
        raise _unclear("Số tiền quá nhỏ để chia cho từng người.")
    people = [
        DraftPerson(id="lan" if same_name(name, "Lan") else f"person-{index}", name=name,
                    amount=amounts[nfc(name).casefold()], paid=same_name(name, owner) or same_name(name, account.name))
        for index, name in enumerate(members)
    ]
    names = [item.name if by_rules else _grounded(item.name, body.text, f"Khoản {index}") for index, item in enumerate(plan.items, 1)]
    note = " · ".join(f"{name} {money(item.amount)}" for name, item in zip(names, plan.items, strict=True)) if len(names) > 1 else None
    title = plan.title.strip() if by_rules else _grounded(plan.title, body.text, "Thu tiền" if len(members) == 1 else "Bill nhóm")
    total = sum(item.amount for item in plan.items)
    return AgentSplitOut(title=title, owner=owner, total=total, people=people, note=note, provider=provider,
                         trace=_split_steps(plan, provider, title, owner, total, people))


def _split_steps(plan, provider: str, title: str, owner: str, total: int, people: list[DraftPerson]) -> list[TraceStep]:
    """AI chỉ trích xuất quy tắc chia từ câu nói. Số tiền từng người do code tính."""
    fixed = [f"{part.name} {money(part.amount)}" for item in plan.items for part in item.participants if part.amount]
    found = (f"{trace.provider(provider)} trích xuất" + (" (JSON strict)" if provider == "groq" else "") + f": tên bill “{plan.title or title}”, tổng {money(total)}, "
             f"người nhắc tới: {', '.join(plan.members)}" + (f", phần nói rõ: {', '.join(fixed)}" if fixed else ", chia đều")
             + (", người nói không chia" if plan.without_me else "") + (f", {len(plan.items)} khoản chi" if len(plan.items) > 1 else ""))
    shares = " · ".join(f"{person.name} {money(person.amount)}" for person in people)
    return [TraceStep(stage="extract", text=found),
            TraceStep(stage="split", text=f"Code chia tiền, chủ bill {owner} là người dùng máy: {shares} = {money(total)}. Ghi vào bản nháp, chưa lưu")]


# Yêu cầu làm việc, không phải câu hỏi về dữ liệu. Mỗi việc có bước kiểm tra quyền riêng.
_ACTIONS = (QuestionKind.CREATE_BILL, QuestionKind.TRANSFER, QuestionKind.READ_QR)


def answer(db: Database, agent: Agent, account: Account, body: AgentMessageIn, use_tools: bool = False) -> AgentMessageOut:
    """Có đồng ý gửi dữ liệu thì AI gọi tool và viết câu trả lời (tool_answers.py).

    Không thì AI chỉ phân loại câu, mọi chữ hiện ra do code viết từ dữ liệu của tài khoản đang dùng hoặc help_answers.py.
    """
    chosen = tool_answers.answer(db, agent, account, body) if use_tools else None
    if isinstance(chosen, tool_answers.Written):
        return AgentMessageOut(kind=chosen.kind, reply=chosen.reply, provider=agent.provider.name,
                               ai_written=True if chosen.by_ai else None, data=chosen.data, trace=[trace.auth(account), *chosen.trace])
    question, provider = chosen or agent.parse_question(body.text, body.history)  # gọi AI trước khi mở transaction
    kind, link, topic = question.kind, None, None
    if kind == QuestionKind.OTHER and provider == agent.rules.name and question.topic == Topic.UNCLEAR:
        # Bộ luật không biết tên người hỏi, nên thử lại với "tôi", ví dụ hỏi "ai nợ Lan" trên máy Lan.
        own = re.sub(rf"(?<!\w){re.escape(name_key(account.name))}(?!\w)", "tôi", nfc(body.text).lower())
        question = agent.rules.parse_question(own)
        # Chỉ dùng cho câu hỏi về dữ liệu, không biến câu này thành yêu cầu chuyển tiền hay tạo bill.
        kind = question.kind if question.kind not in _ACTIONS else QuestionKind.OTHER
    if kind == QuestionKind.STATS:
        kind = one_side(body.text) or kind  # "thống kê khoản cần trả" thì không trả lời thêm khoản cần thu
    with db.read() as conn:
        if kind not in _ACTIONS and wallet_answers.asks_about_others(conn, account, question, body.text):
            kind, question = QuestionKind.OTHER, question.model_copy(update={"topic": Topic.OTHER_ACCOUNT})
        earlier = [turn.text for turn in body.history if turn.role == "user"]
        wanted = wallet_answers.read_filter(conn, account, question, body.text, earlier, provider == agent.rules.name)
        if kind == QuestionKind.BILL_LINK:
            found = wallet_answers.find_bills(conn, account, wanted)
            if not wanted.titles and not wanted.span:
                found = found[-1:]
            if wanted.unclear_period:
                reply = wallet_answers.UNCLEAR_PERIOD
            elif len(found) > 1:
                reply = wallet_answers.same_title(found)
            elif found:
                link = share_path(found[0].id)
                reply = "Đây là link bill của bạn. " + found[0].title
            else:
                reply = wallet_answers.no_bill(wanted)
        elif kind == QuestionKind.READ_QR:
            reply = "Mình chưa thấy mã QR trên màn hình này. Bạn mở màn hình có mã QR rồi gọi mình lại nhé."
        elif kind == QuestionKind.CREATE_BILL:
            # Khay Agent tiếp tục gọi /agent/split để lập bản nháp. Ở đây không lưu gì.
            reply = "Mình sẽ lập bản nháp để bạn kiểm tra trước khi tạo bill."
        elif kind == QuestionKind.TRANSFER:
            # Khay có QR tự chuyển câu này sang bước kiểm tra giao dịch. Ở đây không tạo giao dịch nào.
            reply = "Hãy mở màn hình có mã QR rồi nhắn lại, hoặc mở ví Pay Agent và bấm Chuyển tiền."
        elif kind == QuestionKind.OTHER:
            topic = question.topic
            reply = ANSWERS[topic]
        else:
            reply = wallet_answers.write(conn, account, kind, wanted)
        steps = _steps(conn, account, kind, question, wanted, provider)
    return AgentMessageOut(kind=kind, topic=topic, reply=reply, link=link, provider=provider, trace=steps)


def _steps(conn, account: Account, kind: QuestionKind, question, wanted: wallet_answers.Filter, provider: str) -> list[TraceStep]:
    """Các bước của cách trả lời không dùng tool: AI hoặc bộ luật phân loại câu, code đọc database và viết câu trả lời."""
    if kind == QuestionKind.OTHER and question.topic == Topic.OTHER_ACCOUNT:
        return [trace.refused()]
    steps = [trace.auth(account), TraceStep(stage="understand", text=f"{trace.provider(provider)} phân loại câu hỏi: {trace.SOURCES[kind]}")]
    if kind in _ACTIONS or kind in (QuestionKind.OTHER, QuestionKind.BILL_LINK):
        return steps
    period = f" ({wanted.span.label})" if wanted.span else ""
    if wanted.unclear_period:
        return [*steps, TraceStep(stage="tool", text="Chưa rõ khoảng thời gian, nên hỏi lại thay vì đoán", ok=False)]
    return [*steps, TraceStep(stage="tool", text=f"Code đọc {trace.SOURCES[kind]}{period} trong database, không qua AI"),
            trace.data(trace.totals(conn, account, kind, wanted), 1),
            TraceStep(stage="check", text="Câu trả lời do code viết từ database nên không cần kiểm chứng thêm")]
