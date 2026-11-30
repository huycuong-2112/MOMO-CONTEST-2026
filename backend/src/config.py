"""Cấu hình đọc từ biến môi trường và backend/.env (biến môi trường được ưu tiên)."""
import os
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
MIGRATIONS_DIR = BACKEND_DIR / "db" / "migrations"
FRONTEND_DIST = BACKEND_DIR.parent / "frontend" / "dist"
MAX_AGENT_TIMEOUT = 12.0  # frontend chờ tối đa 15 giây


@dataclass(frozen=True)
class Settings:
    db_path: Path = BACKEND_DIR / "data" / "pay-agent.db"
    agent_provider: str = "rules"
    agent_api_url: str = ""
    agent_api_key: str = field(default="", repr=False)  # không để lộ khi in cấu hình
    agent_model: str = ""
    agent_timeout: float = 8.0


def read_env_file(path: Path) -> dict[str, str]:
    if not path.is_file():
        return {}
    values = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip("\"'")
    return values


def load_settings() -> Settings:
    env = {**read_env_file(BACKEND_DIR / ".env"), **os.environ}
    provider = env.get("AGENT_PROVIDER") or "rules"
    if provider not in ("rules", "groq", "external"):
        raise ValueError("AGENT_PROVIDER phải là rules, groq hoặc external")
    timeout = float(env.get("AGENT_TIMEOUT_SECONDS") or 8)
    if not 0 < timeout <= MAX_AGENT_TIMEOUT:
        raise ValueError(f"AGENT_TIMEOUT_SECONDS phải lớn hơn 0 và không quá {MAX_AGENT_TIMEOUT:g}")
    return Settings(
        db_path=Path(env.get("PAY_AGENT_DB") or Settings.db_path),
        agent_provider=provider,
        agent_api_url=env.get("AGENT_API_URL", ""),
        agent_api_key=env.get("AGENT_API_KEY", ""),
        agent_model=env.get("AGENT_MODEL", ""),
        agent_timeout=timeout,
    )
