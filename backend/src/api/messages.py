from typing import Annotated

from fastapi import APIRouter, Header, Response

from ..schemas.api import ContactOut, ConversationOut, MessageIn, MessageOut, ReadIn
from ..services import messages
from .deps import CurrentAccount, Db

router = APIRouter(prefix="/me", tags=["Tin nhắn"])


@router.get("/contacts")
def list_contacts(db: Db, account: CurrentAccount) -> list[ContactOut]:
    return messages.contacts(db, account)


@router.get("/conversations")
def list_conversations(db: Db, account: CurrentAccount) -> list[ConversationOut]:
    return messages.conversations(db, account)


@router.get("/conversations/{user_id}/messages", response_model_exclude_none=True)
def list_messages(user_id: str, db: Db, account: CurrentAccount) -> list[MessageOut]:
    return messages.list_between(db, account, user_id)


@router.post("/conversations/{user_id}/messages", status_code=201, response_model_exclude_none=True)
def send_message(user_id: str, body: MessageIn, db: Db, account: CurrentAccount, response: Response,
                 idempotency_key: Annotated[str, Header(min_length=8, max_length=128)]) -> MessageOut:
    message, created = messages.send(db, account, user_id, body, idempotency_key)
    if not created:
        response.status_code = 200
    return message


@router.post("/conversations/{user_id}/read", status_code=204)
def mark_read(user_id: str, body: ReadIn, db: Db, account: CurrentAccount) -> None:
    messages.mark_read(db, account, user_id, body.last_id)
