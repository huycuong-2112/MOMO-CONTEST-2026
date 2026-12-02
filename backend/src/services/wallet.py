from sqlite3 import Connection

from ..db import Database
from ..errors import AppError
from ..repositories import accounts, bills, debts, payments, users
from ..repositories.accounts import Account
from ..schemas.api import TopUpOut, TransactionOut, WalletOut
from ..textutil import MAX_MONEY


def summarize(conn: Connection, account: Account) -> WalletOut:
    incoming = sum(share.remaining for bill in bills.created_by(conn, account.id) for share in bill.shares)
    outgoing = sum(debt.amount for debt in debts.open_for(conn, account.id))
    return WalletOut(balance=accounts.refresh(conn, account).balance, incoming=incoming, outgoing=outgoing)


def summary(db: Database, account: Account) -> WalletOut:
    with db.read() as conn:
        return summarize(conn, account)


def top_up(db: Database, account: Account, amount: int, key: str) -> TopUpOut:
    """Nạp tiền mô phỏng, giống sửa số dư trong database. Gửi lại cùng key thì chỉ cộng một lần."""
    transaction_id = f"topup-{account.id}-{key}"
    with db.write() as conn:
        current = accounts.refresh(conn, account)
        saved = payments.get_transaction(conn, account.session_id, transaction_id)
        if saved:
            if (saved["payee_account_id"], saved["amount"]) != (account.id, amount):
                raise AppError(409, "IDEMPOTENCY_CONFLICT", "Lần nạp này đã dùng cho số tiền khác. Thử nạp lại.")
            return TopUpOut(transaction_id=transaction_id, amount=amount, balance=current.balance)
        if not users.top_up(conn, account.id, amount, MAX_MONEY):
            raise AppError(422, "BALANCE_LIMIT", "Số dư sau khi nạp vượt quá giới hạn 1.000 tỷ đồng.", "amount")
        payments.insert_transaction(
            conn, session_id=account.session_id, id=transaction_id, origin="simulator", payer_account_id=None,
            payee_account_id=account.id, amount=amount, content="Nạp tiền", bill_id=None, person_id=None, outcome="receipt",
        )
        accounts.audit(conn, account, "wallet_topped_up", transaction_id=transaction_id, amount=amount)
        return TopUpOut(transaction_id=transaction_id, amount=amount, balance=current.balance + amount)


def history(db: Database, account: Account) -> list[TransactionOut]:
    """100 giao dịch mới nhất, mới nhất đứng trước."""
    with db.read() as conn:
        return [
            TransactionOut(
                id=row["id"], direction="out" if row["payer_account_id"] == account.id else "in", amount=row["amount"],
                title=row["memo"] or row["content"],
                counterparty=row["payee"] if row["payer_account_id"] == account.id else row["payer_name"],
                bank=f'{row["bank_name"]} · {row["account_number"]}'
                if row["bank_name"] and row["payer_account_id"] == account.id else None,
                created_at=row["created_at"],
            )
            for row in payments.history(conn, account.session_id, account.id)
        ]
