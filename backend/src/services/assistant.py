"""Dùng kết quả của Agent để tạo bản nháp bill và trả lời về ví. Số liệu luôn lấy từ DB."""
import re

from ..ai.agent import Agent
from ..ai.types import QuestionKind
from ..db import Database
from ..errors import AppError
from ..repositories import accounts, bills, debts
from ..repositories.accounts import Account
from ..schemas.api import AgentMessageIn, AgentMessageOut, AgentSplitIn, AgentSplitOut, DraftPerson
from ..textutil import SELF_WORDS, is_self, leaves_out, mentions, money, name_key, nfc, same_name
from .bills import share_path
from .debts import SORTS
from .splitting import split_item
from .wallet import summarize


def _unclear(message: str) -> AppError:
    return AppError(422, "INTENT_UNCLEAR", message, "text")


# Các từ cho thấy người nói có thể cũng chia, nên không tự coi là bill thu tiền một người.
_SHARING = re.compile(r"(?<!\w)(?:chia|với|cùng|chung|mỗi\s+người|còn\s+lại|một\s+nửa"
                      r"|(?:tôi|mình|tớ)\s+và|và\s+(?:tôi|mình|tớ))(?!\w)")


def _only(text: str, name: str) -> bool:
    """Câu nói rõ "chỉ Nguyên" hoặc "một mình Nguyên"."""
    return bool(re.search(rf"(?<!\w)(?:chỉ|mỗi|một\s+mình)\s+(?:(?:có|mình|mỗi|một\s+mình)\s+)*{re.escape(name_key(name))}(?!\w)",
                          nfc(text).lower()))


def draft_split(db: Database, agent: Agent, account: Account, body: AgentSplitIn) -> AgentSplitOut:
    plan, provider = agent.parse_split(body.text)
    if plan.clarification:
        raise _unclear(plan.clarification)

    with db.read() as conn:
        # Viết khác hoa thường thì dùng đúng tên trong database, để không tạo thêm người mới.
        saved = {nfc(name).casefold(): accounts.by_name(conn, account.session_id, name) for name in plan.members}

    def named(name: str) -> str:
        user = saved.get(nfc(name).casefold())
        return account.name if is_self(name) else user.name if user else name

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
    note = " · ".join(f"{item.name} {money(item.amount)}" for item in plan.items) if len(plan.items) > 1 else None
    return AgentSplitOut(title=plan.title.strip(), owner=owner, total=sum(item.amount for item in plan.items),
                         people=people, note=note, provider=provider)


def answer(db: Database, agent: Agent, account: Account, body: AgentMessageIn) -> AgentMessageOut:
    question, provider = agent.parse_question(body.text, body.history)  # gọi AI trước khi mở transaction
    link = None
    with db.read() as conn:
        wallet = summarize(conn, account)
        if question.kind == QuestionKind.BILL_LINK:
            created = bills.created_by(conn, account.id)
            if created:
                link = share_path(created[-1].id)
                reply = "Đây là link bill của bạn. " + created[-1].title
            else:
                reply = "Bạn chưa có bill vừa tạo."
        elif question.kind == QuestionKind.READ_QR:
            reply = "Mình chưa thấy mã QR trên màn hình này. Bạn mở màn hình có mã QR rồi gọi mình lại nhé."
        elif question.kind == QuestionKind.CREATE_BILL:
            # Khay Agent tiếp tục gọi /agent/split để lập bản nháp. Ở đây không lưu gì.
            reply = "Mình sẽ lập bản nháp để bạn kiểm tra trước khi tạo bill."
        elif question.kind == QuestionKind.TRANSFER:
            # Khay có QR tự chuyển câu này sang bước kiểm tra giao dịch. Ở đây không tạo giao dịch nào.
            reply = "Hãy mở màn hình có mã QR rồi nhắn lại, hoặc mở ví Pay Agent và bấm Chuyển tiền."
        elif question.kind == QuestionKind.RECEIVABLES:
            reply = (f"Bạn còn cần thu {money(wallet.incoming)} từ các phần chưa thanh toán." if wallet.incoming
                     else "Hiện chưa có khoản nào cần thu.")
        elif question.kind == QuestionKind.DEBTS:
            saved = sorted(debts.open_for(conn, account.id), key=SORTS["recent"])
            recipients = list(dict.fromkeys(debt.recipient for debt in saved))
            reply = (f"Bạn cần trả {', '.join(recipients)}, tổng {money(wallet.outgoing)}." if recipients
                     else "Hiện chưa có khoản nào cần trả.")
        elif question.kind == QuestionKind.STATS:
            reply = f"Cần thu {money(wallet.incoming)} · Cần trả {money(wallet.outgoing)}."
        else:
            reply = question.reply or "Bạn có thể hỏi ai còn nợ mình, mình đang nợ ai hoặc xem thống kê."
    return AgentMessageOut(kind=question.kind, reply=reply, link=link, provider=provider)
