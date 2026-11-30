from sqlite3 import Connection

from ..db import Database
from ..repositories import accounts, bills, debts
from ..repositories.accounts import Account
from ..schemas.api import WalletOut


def summarize(conn: Connection, account: Account) -> WalletOut:
    incoming = sum(share.remaining for bill in bills.created_by(conn, account.id) for share in bill.shares)
    outgoing = sum(debt.amount for debt in debts.open_for(conn, account.id))
    return WalletOut(balance=accounts.refresh(conn, account).balance, incoming=incoming, outgoing=outgoing)


def summary(db: Database, account: Account) -> WalletOut:
    with db.read() as conn:
        return summarize(conn, account)
