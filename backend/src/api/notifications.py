from typing import Annotated

from fastapi import APIRouter, Path

from ..schemas.api import NotificationOut
from ..services import notifications
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/me/notifications", tags=["Thông báo"])


@router.get("")
def list_notifications(db: Db, account: CurrentAccount) -> list[NotificationOut]:
    return notifications.list_for(db, account)


@router.post("/{notification_id}/read", status_code=204)
def mark_read(notification_id: Annotated[int, Path(ge=1, le=2**53)], db: Db, account: CurrentAccount) -> None:
    notifications.mark_read(db, account, notification_id)
