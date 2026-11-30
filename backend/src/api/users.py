from fastapi import APIRouter

from ..schemas.api import BanksOut, InspectQrIn, QrInfo, SamplesOut, UserCreate, UserDetail, UserOut, UserQrIn, UserQrOut, UserUpdate
from ..services import payments, users
from .deps import CurrentSession, Db

router = APIRouter(prefix="/users", tags=["Người dùng"])


@router.get("")
def list_users(db: Db, session_id: CurrentSession) -> list[UserOut]:
    return users.list_users(db, session_id)


@router.post("", status_code=201)
def create_user(body: UserCreate, db: Db, session_id: CurrentSession) -> UserOut:
    return users.create(db, session_id, body)


@router.post("/samples")
def fill_samples(db: Db, session_id: CurrentSession) -> SamplesOut:
    return users.fill_samples(db, session_id)


@router.get("/banks")
def list_banks(_: CurrentSession) -> BanksOut:
    return users.banks()


@router.post("/qr/inspect")
def inspect_qr(body: InspectQrIn, db: Db, session_id: CurrentSession) -> QrInfo:
    """Đọc QR để điền form người dùng."""
    return payments.inspect_qr(db, session_id, body.payload)


@router.post("/{user_id}/qr")
def make_qr(user_id: str, body: UserQrIn, db: Db, session_id: CurrentSession) -> UserQrOut:
    return users.make_qr(db, session_id, user_id, body)


@router.get("/{user_id}")
def get_user(user_id: str, db: Db, session_id: CurrentSession) -> UserDetail:
    return users.detail(db, session_id, user_id)


@router.put("/{user_id}")
def update_user(user_id: str, body: UserUpdate, db: Db, session_id: CurrentSession) -> UserOut:
    return users.update(db, session_id, user_id, body)


@router.delete("/{user_id}", status_code=204)
def delete_user(user_id: str, db: Db, session_id: CurrentSession) -> None:
    users.delete(db, session_id, user_id)
