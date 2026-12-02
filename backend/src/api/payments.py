from fastapi import APIRouter

from ..schemas.api import InspectQrIn, PrepareExternalIn, PrepareIn, PrepareManualIn, PreparedPayment, QrInfo, Receipt, TransferRequestIn
from ..services import payments
from .deps import AgentDep, CurrentAccount, Db

router = APIRouter(prefix="/payments", tags=["Chuyển tiền mô phỏng"])


@router.post("/qr/inspect", response_model_exclude_none=True)
def inspect_qr(body: InspectQrIn, db: Db, account: CurrentAccount) -> QrInfo:
    return payments.inspect_qr(db, account.session_id, body.payload, account.id)


@router.post("/external/prepare", response_model_exclude_none=True)
def prepare_external(body: PrepareExternalIn, db: Db, agent: AgentDep, account: CurrentAccount) -> PreparedPayment:
    return payments.prepare_external(db, agent, account, body)


@router.post("/request/check", status_code=204)
def check_request(body: TransferRequestIn, agent: AgentDep, _: CurrentAccount) -> None:
    """Kiểm tra câu có phải lệnh chuyển tiền không, dùng trước khi hỏi người dùng chọn mã QR."""
    payments.read_request(agent, body.request)


@router.post("/manual/prepare", response_model_exclude_none=True)
def prepare_manual(body: PrepareManualIn, db: Db, account: CurrentAccount) -> PreparedPayment:
    return payments.prepare_manual(db, account, body)


@router.post("/prepare", response_model_exclude_none=True)
def prepare(body: PrepareIn, db: Db, agent: AgentDep, account: CurrentAccount) -> PreparedPayment:
    return payments.prepare(db, agent, account, body)


@router.post("/{payment_id}/confirm", response_model_exclude_none=True)
def confirm(payment_id: str, db: Db, account: CurrentAccount) -> Receipt:
    return payments.confirm(db, account, payment_id)
