from fastapi import APIRouter

from ..schemas.api import SessionOut
from ..services import sessions
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/demo", tags=["Phiên demo"])


@router.post("/sessions", status_code=201)
def create_session(db: Db) -> SessionOut:
    return sessions.create(db)


@router.delete("/session", status_code=204)
def delete_session(db: Db, account: CurrentAccount) -> None:
    sessions.delete(db, account)
