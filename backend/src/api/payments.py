from fastapi import APIRouter

from ..schemas.api import PrepareIn, PreparedPayment, Receipt
from ..services import payments
from .deps import AgentDep, CurrentAccount, Db

router = APIRouter(prefix="/payments", tags=["Chuyển tiền mô phỏng"])


@router.post("/prepare")
def prepare(body: PrepareIn, db: Db, agent: AgentDep, account: CurrentAccount) -> PreparedPayment:
    return payments.prepare(db, agent, account, body)


@router.post("/{payment_id}/confirm")
def confirm(payment_id: str, db: Db, account: CurrentAccount) -> Receipt:
    return payments.confirm(db, account, payment_id)
