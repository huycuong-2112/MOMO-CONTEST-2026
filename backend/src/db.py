"""Kết nối SQLite. Mỗi thao tác mở một kết nối riêng nên an toàn khi FastAPI chạy nhiều luồng."""
import sqlite3
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from .config import MIGRATIONS_DIR
from .textutil import name_key


def now_ms() -> int:
    return time.time_ns() // 1_000_000


class Database:
    def __init__(self, path: Path):
        self.path = Path(path)

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, timeout=5, isolation_level=None)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.create_function("name_key", 1, name_key, deterministic=True)
        return conn

    @contextmanager
    def _transaction(self, begin: str) -> Iterator[sqlite3.Connection]:
        conn = self._connect()
        try:
            conn.execute(begin)
            yield conn
            conn.execute("COMMIT")
        finally:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            conn.close()

    def read(self):
        """Nhiều câu SELECT cùng thấy một trạng thái dữ liệu."""
        return self._transaction("BEGIN")

    def write(self):
        """Khóa ghi ngay từ đầu để kiểm tra và cập nhật không bị chen giữa. Không gọi AI trong khối này."""
        return self._transaction("BEGIN IMMEDIATE")

    def migrate(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        conn = self._connect()
        try:
            conn.execute("PRAGMA journal_mode = WAL")
            # Tắt khi dựng lại bảng để DROP TABLE không xóa dây chuyền. Khóa ngoại được kiểm tra trước khi COMMIT.
            conn.execute("PRAGMA foreign_keys = OFF")
            conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)")
            applied = {row["name"] for row in conn.execute("SELECT name FROM schema_migrations")}
            for file in sorted(MIGRATIONS_DIR.glob("*.sql")):
                if file.name in applied:
                    continue
                try:
                    conn.executescript(
                        f"BEGIN IMMEDIATE;\n{file.read_text(encoding='utf-8')}\n"
                        f"INSERT INTO schema_migrations (name) VALUES ('{file.name}');"
                    )
                    if conn.execute("PRAGMA foreign_key_check").fetchone():
                        raise sqlite3.IntegrityError(f"{file.name} làm sai khóa ngoại")
                    conn.execute("COMMIT")
                except sqlite3.Error:
                    if conn.in_transaction:
                        conn.execute("ROLLBACK")
                    raise
        finally:
            conn.close()
