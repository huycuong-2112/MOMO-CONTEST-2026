from typing import Annotated

from fastapi import APIRouter, Header

from ..schemas.api import AccountOut, AccountToken, MeOut, SessionOut
from ..services import phones, sessions
from .deps import CurrentAccount, CurrentSession, Db

router = APIRouter(prefix="/demo", tags=["Phiên demo"])


@router.post("/sessions", status_code=201)
def create_session(db: Db, authorization: Annotated[str | None, Header()] = None) -> SessionOut:
    """Gửi kèm token của phiên cũ để giữ người dùng. Token không còn hợp lệ thì tạo phiên mặc định."""
    scheme, _, token = (authorization or "").partition(" ")
    return sessions.create(db, token.strip() if scheme.lower() == "bearer" else "")


@router.get("/accounts")
def list_accounts(db: Db, session_id: CurrentSession) -> list[AccountOut]:
    return phones.list_accounts(db, session_id)


@router.post("/accounts/{account_id}/tokens", status_code=201)
def open_phone(account_id: str, db: Db, session_id: CurrentSession) -> AccountToken:
    return phones.open_phone(db, session_id, account_id)


@router.get("/me")
def me(account: CurrentAccount) -> MeOut:
    return MeOut(name=account.name)


@router.delete("/session", status_code=204)
def delete_session(db: Db, session_id: CurrentSession) -> None:
    sessions.delete(db, session_id)
