"""Dùng kết quả của Agent để tạo bản nháp bill và trả lời về ví. Số liệu luôn lấy từ DB."""
from ..ai.agent import Agent
from ..ai.types import QuestionKind
from ..db import Database
from ..errors import AppError
from ..repositories import accounts, bills, debts
from ..repositories.accounts import Account
from ..schemas.api import AgentMessageOut, AgentSplitIn, AgentSplitOut, DraftPerson
from ..textutil import money, nfc, same_name
from .bills import share_path
from .debts import SORTS
from .splitting import allocate
from .wallet import summarize


def draft_split(db: Database, agent: Agent, account: Account, body: AgentSplitIn) -> AgentSplitOut:
    plan, provider = agent.parse_split(body.text)
    if plan.clarification:
        raise AppError(422, "INTENT_UNCLEAR", plan.clarification, "text")
    amounts = {nfc(name).casefold(): 0 for name in plan.members}
    for item in plan.items:
        parts = allocate(item.amount, [participant.weight for participant in item.participants])
        for participant, part in zip(item.participants, parts, strict=True):
            amounts[nfc(participant.name).casefold()] += part
    if min(amounts.values()) < 1:
        raise AppError(422, "INTENT_UNCLEAR", "Số tiền quá nhỏ để chia cho từng người.", "text")
    with db.read() as conn:
        def available(name: str) -> bool:
            named = accounts.by_name(conn, account.session_id, name)
            return not named or named.id == account.id

        # Ưu tiên chủ bill của bản nháp, rồi người dùng máy, rồi tên đầu tiên. Không chọn tên của người dùng khác.
        owner = next((name for wanted in (body.owner, account.name) for name in plan.members
                      if same_name(name, wanted) and available(name)), None)
        if not owner:
            owner = plan.members[0] if available(plan.members[0]) else account.name
    people = [
        DraftPerson(id="lan" if same_name(name, "Lan") else f"person-{index}", name=name,
                    amount=amounts[nfc(name).casefold()], paid=same_name(name, owner) or same_name(name, account.name))
        for index, name in enumerate(plan.members)
    ]
    note = " · ".join(f"{item.name} {money(item.amount)}" for item in plan.items) if len(plan.items) > 1 else None
    return AgentSplitOut(title=plan.title.strip(), owner=owner, total=sum(item.amount for item in plan.items),
                         people=people, note=note, provider=provider)


def answer(db: Database, agent: Agent, account: Account, text: str) -> AgentMessageOut:
    question, provider = agent.parse_question(text)  # gọi AI trước khi mở transaction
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
            reply = "Bạn có thể hỏi ai còn nợ mình, mình đang nợ ai hoặc xem thống kê."
    return AgentMessageOut(reply=reply, link=link, provider=provider)
