from fastapi import APIRouter

from ..schemas.api import IncomingIn, IncomingOut
from ..services import reconcile
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/simulator", tags=["Giả lập ngân hàng"])


@router.post("/incoming")
def incoming(body: IncomingIn, db: Db, account: CurrentAccount) -> IncomingOut:
    return reconcile.receive(db, account, body)
