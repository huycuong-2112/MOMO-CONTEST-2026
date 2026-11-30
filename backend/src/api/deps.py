from typing import Annotated

from fastapi import Depends, Header, Request

from ..ai.agent import Agent
from ..db import Database
from ..errors import session_required
from ..repositories import accounts
from ..repositories.accounts import Account


def get_db(request: Request) -> Database:
    return request.app.state.db


def get_agent(request: Request) -> Agent:
    return request.app.state.agent


Db = Annotated[Database, Depends(get_db)]
AgentDep = Annotated[Agent, Depends(get_agent)]


def current_account(db: Db, authorization: Annotated[str | None, Header()] = None) -> Account:
    """Suy ra tài khoản và vai trò từ token, không dùng vai trò do trình duyệt gửi lên."""
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise session_required()
    with db.read() as conn:
        account = accounts.by_token(conn, token.strip())
    if not account:
        raise session_required()
    return account


CurrentAccount = Annotated[Account, Depends(current_account)]
