"""Chạy từ thư mục backend: python -m uvicorn --factory src.main:create_app --port 8010"""
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.staticfiles import StaticFiles

from .ai.agent import Agent, build_agent
from .api import agent as agent_api
from .api import bills, debts, messages, notifications, payments, sessions, simulator, users, wallet
from .config import FRONTEND_DIST, Settings, load_settings
from .db import Database
from .errors import install_error_handlers
from .services.sessions import delete_expired


def create_app(settings: Settings | None = None, agent: Agent | None = None) -> FastAPI:
    settings = settings or load_settings()
    db = Database(settings.db_path)
    agent = agent or build_agent(settings)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        db.migrate()
        delete_expired(db)
        yield
        agent.close()

    app = FastAPI(title="Pay Agent API", version="1.0.0", lifespan=lifespan)
    app.state.db, app.state.agent = db, agent
    install_error_handlers(app)

    api = APIRouter(prefix="/api/v1")
    for module in (sessions, users, messages, notifications, bills, debts, wallet, payments, agent_api, simulator):
        api.include_router(module.router)

    @api.get("/health", tags=["Hệ thống"])
    def health() -> dict[str, str]:
        return {"status": "ok", "agentProvider": agent.provider.name}

    app.include_router(api)
    if FRONTEND_DIST.is_dir():  # đã build frontend thì phục vụ cả web và API trên một cổng
        app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
    return app
