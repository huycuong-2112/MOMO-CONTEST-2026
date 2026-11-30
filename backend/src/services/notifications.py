from ..db import Database
from ..errors import AppError
from ..repositories import accounts, notifications
from ..repositories.accounts import Account
from ..schemas.api import NotificationOut


def list_for(db: Database, account: Account) -> list[NotificationOut]:
    with db.read() as conn:
        return [
            NotificationOut(
                id=row["id"], kind=row["kind"], bill_id=row["bill_id"], person_id=row["person_id"], title=row["title"],
                sender=row["owner"], amount=row["remaining"], paid=row["status"] in ("paid", "overpaid"),
                read=row["read_at"] is not None, created_at=row["created_at"],
            )
            for row in notifications.list_for(conn, account.id)
        ]


def mark_read(db: Database, account: Account, notification_id: int) -> None:
    with db.write() as conn:
        accounts.refresh(conn, account)
        if not notifications.mark_read(conn, account.id, notification_id):
            raise AppError(404, "NOTIFICATION_NOT_FOUND", "Không tìm thấy thông báo này.")
