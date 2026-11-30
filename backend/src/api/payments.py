from fastapi import APIRouter

from ..schemas.api import InspectQrIn, PrepareExternalIn, PrepareIn, PreparedPayment, QrInfo, Receipt
from ..services import payments
from .deps import AgentDep, CurrentAccount, Db

router = APIRouter(prefix="/payments", tags=["Chuyển tiền mô phỏng"])


@router.post("/qr/inspect", response_model_exclude_none=True)
def inspect_qr(body: InspectQrIn, db: Db, account: CurrentAccount) -> QrInfo:
    return payments.inspect_qr(db, account, body.payload)


@router.post("/external/prepare", response_model_exclude_none=True)
def prepare_external(body: PrepareExternalIn, db: Db, account: CurrentAccount) -> PreparedPayment:
    return payments.prepare_external(db, account, body)


@router.post("/prepare", response_model_exclude_none=True)
def prepare(body: PrepareIn, db: Db, agent: AgentDep, account: CurrentAccount) -> PreparedPayment:
    return payments.prepare(db, agent, account, body)


@router.post("/{payment_id}/confirm", response_model_exclude_none=True)
def confirm(payment_id: str, db: Db, account: CurrentAccount) -> Receipt:
    return payments.confirm(db, account, payment_id)
