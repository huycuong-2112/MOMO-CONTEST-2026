from fastapi import APIRouter

from ..schemas.api import ProfileOut, WalletOut
from ..services import users, wallet
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/me", tags=["Ví"])


@router.get("/profile")
def get_profile(db: Db, account: CurrentAccount) -> ProfileOut:
    return users.own_profile(db, account)


@router.get("/wallet")
def get_wallet(db: Db, account: CurrentAccount) -> WalletOut:
    return wallet.summary(db, account)
