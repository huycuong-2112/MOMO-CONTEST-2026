from typing import Annotated

from fastapi import APIRouter, Header, Response

from ..schemas.api import BillCreated, BillIn, BillOut, LinkOut, SplitIn, SplitOut
from ..services import bills
from ..services.splitting import split_evenly
from .deps import CurrentAccount, Db

router = APIRouter(tags=["Hóa đơn"])


@router.post("/bills/split")
def split(body: SplitIn, _: CurrentAccount) -> SplitOut:
    return SplitOut(amounts=split_evenly(body.total, len(body.people)))


@router.post("/bills", status_code=201, response_model_exclude_none=True)
def create_bill(body: BillIn, db: Db, account: CurrentAccount, response: Response,
                idempotency_key: Annotated[str, Header(min_length=8, max_length=128)]) -> BillCreated:
    result, created = bills.create(db, account, body, idempotency_key)
    if not created:
        response.status_code = 200
    return result


@router.get("/bills/{bill_id}", response_model_exclude_none=True)
def get_bill(bill_id: str, db: Db, account: CurrentAccount) -> BillOut:
    return bills.get(db, account, bill_id)


@router.get("/bills/{bill_id}/link")
def get_link(bill_id: str, db: Db, account: CurrentAccount) -> LinkOut:
    return LinkOut(link=bills.link(db, account, bill_id))


@router.post("/bills/{bill_id}/shares/{person_id}/reminders", response_model_exclude_none=True)
def remind(bill_id: str, person_id: str, db: Db, account: CurrentAccount) -> BillOut:
    return bills.remind(db, account, bill_id, person_id)


@router.get("/me/bills", response_model_exclude_none=True)
def my_bills(db: Db, account: CurrentAccount) -> list[BillOut]:
    return bills.created(db, account)
