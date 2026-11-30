from fastapi import APIRouter

from ..schemas.api import BanksOut, SamplesOut, UserCreate, UserDetail, UserOut, UserQrIn, UserQrOut, UserUpdate
from ..services import users
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/users", tags=["Người dùng"])


@router.get("")
def list_users(db: Db, account: CurrentAccount) -> list[UserOut]:
    return users.list_users(db, account)


@router.post("", status_code=201)
def create_user(body: UserCreate, db: Db, account: CurrentAccount) -> UserOut:
    return users.create(db, account, body)


@router.post("/samples")
def fill_samples(db: Db, account: CurrentAccount) -> SamplesOut:
    return users.fill_samples(db, account)


@router.get("/banks")
def list_banks(account: CurrentAccount) -> BanksOut:
    return users.banks(account)


@router.post("/{user_id}/qr")
def make_qr(user_id: str, body: UserQrIn, db: Db, account: CurrentAccount) -> UserQrOut:
    return users.make_qr(db, account, user_id, body)


@router.get("/{user_id}")
def get_user(user_id: str, db: Db, account: CurrentAccount) -> UserDetail:
    return users.detail(db, account, user_id)


@router.put("/{user_id}")
def update_user(user_id: str, body: UserUpdate, db: Db, account: CurrentAccount) -> UserOut:
    return users.update(db, account, user_id, body)


@router.delete("/{user_id}", status_code=204)
def delete_user(user_id: str, db: Db, account: CurrentAccount) -> None:
    users.delete(db, account, user_id)
