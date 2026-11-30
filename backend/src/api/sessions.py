from typing import Annotated

from fastapi import APIRouter, Header

from ..schemas.api import AccountOut, MeOut, SessionOut
from ..services import payers, sessions
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/demo", tags=["Phiên demo"])


@router.post("/sessions", status_code=201)
def create_session(db: Db, authorization: Annotated[str | None, Header()] = None) -> SessionOut:
    """Gửi kèm token Owner của phiên cũ để giữ người dùng. Token không còn hợp lệ thì tạo phiên mặc định."""
    scheme, _, token = (authorization or "").partition(" ")
    return sessions.create(db, token.strip() if scheme.lower() == "bearer" else "")


@router.get("/accounts")
def list_accounts(db: Db, account: CurrentAccount) -> list[AccountOut]:
    return payers.list_accounts(db, account)


@router.get("/me")
def me(account: CurrentAccount) -> MeOut:
    return MeOut(name=account.name, role=account.role)


@router.delete("/session", status_code=204)
def delete_session(db: Db, account: CurrentAccount) -> None:
    sessions.delete(db, account)
