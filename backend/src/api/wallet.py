from fastapi import APIRouter

from ..schemas.api import WalletOut
from ..services import wallet
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/me/wallet", tags=["Ví"])


@router.get("")
def get_wallet(db: Db, account: CurrentAccount) -> WalletOut:
    return wallet.summary(db, account)
