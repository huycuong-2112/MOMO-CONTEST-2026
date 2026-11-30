from fastapi import APIRouter

from ..schemas.api import AgentMessageIn, AgentMessageOut, AgentSplitIn, AgentSplitOut
from ..services import assistant
from .deps import AgentDep, CurrentAccount, Db

router = APIRouter(prefix="/agent", tags=["Agent"])


@router.post("/split", response_model_exclude_none=True)
def split(body: AgentSplitIn, db: Db, agent: AgentDep, account: CurrentAccount) -> AgentSplitOut:
    return assistant.draft_split(db, agent, account, body)


@router.post("/messages", response_model_exclude_none=True)
def message(body: AgentMessageIn, db: Db, agent: AgentDep, account: CurrentAccount) -> AgentMessageOut:
    return assistant.answer(db, agent, account, body.text)
