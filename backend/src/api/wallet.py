from typing import Annotated

from fastapi import APIRouter, Header

from ..schemas.api import ProfileOut, TopUpIn, TopUpOut, TransactionOut, UserQrIn, UserQrOut, WalletOut
from ..services import users, wallet
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/me", tags=["Ví"])


@router.get("/profile")
def get_profile(db: Db, account: CurrentAccount) -> ProfileOut:
    return users.own_profile(db, account)


@router.get("/wallet")
def get_wallet(db: Db, account: CurrentAccount) -> WalletOut:
    return wallet.summary(db, account)


@router.post("/qr")
def receive_qr(body: UserQrIn, db: Db, account: CurrentAccount) -> UserQrOut:
    """QR nhận tiền của chính người dùng máy."""
    return users.make_qr(db, account.session_id, account.id, body)


@router.post("/top-ups")
def top_up(body: TopUpIn, db: Db, account: CurrentAccount,
           idempotency_key: Annotated[str, Header(min_length=8, max_length=128)]) -> TopUpOut:
    return wallet.top_up(db, account, body.amount, idempotency_key)


@router.get("/transactions", response_model_exclude_none=True)
def get_transactions(db: Db, account: CurrentAccount) -> list[TransactionOut]:
    return wallet.history(db, account)
