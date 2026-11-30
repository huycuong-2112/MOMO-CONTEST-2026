from dataclasses import dataclass

import pytest
from fastapi.testclient import TestClient

from src.ai.agent import Agent
from src.ai.providers.rules import RulesProvider
from src.config import Settings
from src.main import create_app


@dataclass
class Phone:
    """Một máy đã đăng nhập phiên demo."""

    client: TestClient
    token: str

    def call(self, method: str, path: str, **kwargs):
        headers = {"Authorization": f"Bearer {self.token}", **kwargs.pop("headers", {})}
        return self.client.request(method, "/api/v1" + path, headers=headers, **kwargs)

    def get(self, path, **kwargs):
        return self.call("GET", path, **kwargs)

    def post(self, path, json=None, **kwargs):
        return self.call("POST", path, json=json, **kwargs)

    def put(self, path):
        return self.call("PUT", path)

    def create_bill(self, body, key="key-12345678"):
        return self.post("/bills", body, headers={"Idempotency-Key": key})

    def prepare(self, qr, request="Chuyển tiền theo QR", source="bill"):
        return self.post("/payments/prepare", {"qr": qr, "request": request, "source": source})

    def confirm(self, payment_id):
        return self.post(f"/payments/{payment_id}/confirm")

    def wallet(self):
        return self.get("/me/wallet").json()


@pytest.fixture
def settings(tmp_path):
    return Settings(db_path=tmp_path / "test.db")


@pytest.fixture
def make_client(settings):
    clients = []

    def make(provider=None, timeout=1.0):
        client = TestClient(create_app(settings, Agent(provider or RulesProvider(), timeout)))
        client.__enter__()
        clients.append(client)
        return client

    yield make
    for client in clients:
        client.__exit__(None, None, None)


def open_phones(client) -> tuple[Phone, Phone]:
    session = client.post("/api/v1/demo/sessions").json()
    return Phone(client, session["owner"]["token"]), Phone(client, session["payer"]["token"])


@pytest.fixture
def client(make_client):
    return make_client()


@pytest.fixture
def phones(client):
    return open_phones(client)


@pytest.fixture
def owner(phones):
    return phones[0]


@pytest.fixture
def payer(phones):
    return phones[1]


def dinner(**changes):
    return {
        "title": "Ăn tối", "owner": "Mai", "note": "Món chính", "total": 360_000,
        "people": [
            {"id": "mai", "name": "Mai", "amount": 120_000, "paid": True},
            {"id": "lan", "name": "Lan", "amount": 120_000, "paid": False},
            {"id": "minh", "name": "Minh", "amount": 120_000, "paid": False},
        ],
        **changes,
    }


LINH_QR = {"to": "Linh", "amount": 85_000, "memo": "Tiền cà phê", "ref": "demo-linh"}
POWER_QR = {"to": "Điện nước An Bình", "amount": 428_000, "memo": "Hóa đơn tháng 11", "ref": "demo-an-binh"}
COFFEE_QR = {"to": "Linh", "amount": 85_000, "memo": "Cà phê", "ref": "ca-phe:lan"}
