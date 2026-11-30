from fastapi import APIRouter

from ..schemas.api import PayerOut, PayerToken
from ..services import payers
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/demo/payers", tags=["Máy người trả"])


@router.get("")
def list_payers(db: Db, account: CurrentAccount) -> list[PayerOut]:
    return payers.list_payers(db, account)


@router.post("/{payer_id}/tokens", status_code=201)
def open_payer(payer_id: str, db: Db, account: CurrentAccount) -> PayerToken:
    return payers.open_payer(db, account, payer_id)
