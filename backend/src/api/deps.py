from typing import Annotated

from fastapi import Depends, Header, Request

from ..ai.agent import Agent
from ..db import Database
from ..errors import AppError, session_required
from ..repositories import accounts
from ..repositories.accounts import Account


def get_db(request: Request) -> Database:
    return request.app.state.db


def get_agent(request: Request, x_ai_consent: Annotated[str, Header()] = "") -> Agent:
    """Câu của người dùng chỉ được gửi ra ngoài khi request ghi rõ provider mà họ đã đồng ý."""
    return request.app.state.agent.for_consent(x_ai_consent)


Db = Annotated[Database, Depends(get_db)]
AgentDep = Annotated[Agent, Depends(get_agent)]


def bearer_token(authorization: Annotated[str | None, Header()] = None) -> str:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise session_required()
    return token.strip()


Token = Annotated[str, Depends(bearer_token)]


def current_account(db: Db, token: Token) -> Account:
    """Máy đang dùng. Tài khoản luôn lấy từ token, không lấy từ dữ liệu trình duyệt gửi lên."""
    with db.read() as conn:
        account = accounts.by_token(conn, token)
    if not account:
        raise session_required()
    return account


def current_session(db: Db, token: Token) -> str:
    """Mã phiên của token điều khiển. Token của một máy không quản lý được người dùng hay mở máy khác."""
    with db.read() as conn:
        session_id = accounts.session_by_token(conn, token)
        if not session_id and accounts.by_token(conn, token):
            raise AppError(403, "SESSION_TOKEN_REQUIRED", "Máy của người dùng không dùng được chức năng này.")
    if not session_id:
        raise session_required()
    return session_id


CurrentAccount = Annotated[Account, Depends(current_account)]
CurrentSession = Annotated[str, Depends(current_session)]
