from fastapi import APIRouter, Response

from ..schemas.api import DebtOut
from ..services import debts
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/me/debts", tags=["Cần trả"])


@router.get("")
def list_debts(db: Db, account: CurrentAccount, sort: str = "recent") -> list[DebtOut]:
    return debts.list_open(db, account, sort)


@router.put("/{bill_id}/{person_id}", status_code=201)
def save_debt(bill_id: str, person_id: str, db: Db, account: CurrentAccount, response: Response) -> DebtOut:
    debt, created = debts.save(db, account, bill_id, person_id)
    if not created:
        response.status_code = 200
    return debt
