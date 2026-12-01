from dataclasses import dataclass

import pytest
from fastapi.testclient import TestClient

from src.ai.agent import Agent
from src.ai.providers.rules import RulesProvider
from src.config import Settings
from src.main import create_app
from src.repositories import bills, debts
from src.repositories.bills import Bill, Share
from src.services import sessions


@dataclass
class Phone:
    """Một máy đã mở trong phiên demo."""

    client: TestClient
    token: str
    session: str = ""  # token điều khiển của phiên, không thuộc máy nào

    @property
    def control(self) -> "Phone":
        """Phần quản lý của trang demo: người dùng và mở máy."""
        return Phone(self.client, self.session, self.session)

    def open(self, name: str) -> "Phone":
        """Mở máy của một người trong phiên."""
        user = next(item for item in self.control.get("/demo/accounts").json() if item["name"] == name)
        response = self.control.post(f"/demo/accounts/{user['id']}/tokens")
        assert response.status_code == 201
        assert (response.json()["id"], response.json()["name"]) == (user["id"], name)
        return Phone(self.client, response.json()["token"], self.session)

    def call(self, method: str, path: str, **kwargs):
        # Provider giả trong test tên là "external". Test riêng kiểm tra lúc chưa đồng ý.
        headers = {"Authorization": f"Bearer {self.token}", "X-AI-Consent": "external", **kwargs.pop("headers", {})}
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

    def add_user(self, name, balance=1_250_000) -> "Phone":
        """Khai báo một người trong database rồi mở máy của họ."""
        assert self.control.post("/users", {"name": name, "balance": balance}).status_code == 201
        return self.open(name)

    def wallet(self):
        return self.get("/me/wallet").json()


@pytest.fixture(autouse=True)
def test_bills(request, monkeypatch):
    """Thêm hai bill của Hoa vào mỗi phiên, chỉ có trong test: bill nhiều người chưa ghi nợ và bill đã ghi nợ.

    Test gắn @pytest.mark.real_seed dùng đúng dữ liệu mẫu của app.
    """
    if request.node.get_closest_marker("real_seed"):
        return
    real_seed = sessions._seed

    def seed(conn, session_id, lan):
        def share(bill_id, person_id, name, amount, paid=False, reminders=0):
            return Share(bill_id, person_id, name, amount, amount if paid else 0, "paid" if paid else "open",
                         reminders, lan if person_id == "lan" else None)

        bills.insert(conn, session_id, Bill("kem", "Ăn kem", "Hoa", "Chia đều cho ba người", 255_000, None, None, [
            share("kem", "lan", "Lan", 85_000, reminders=3), share("kem", "hoa", "Hoa", 85_000, paid=True),
            share("kem", "minh", "Minh", 85_000)]))
        bills.insert(conn, session_id, Bill("sach", "Mua sách", "Hoa", "", 120_000, None, None, [
            share("sach", "lan", "Lan", 120_000, reminders=1)]))
        debts.insert(conn, lan, session_id, "sach", "lan", sessions.now_ms() - 5 * sessions.DAY)
        real_seed(conn, session_id, lan)

    monkeypatch.setattr(sessions, "_seed", seed)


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
    """Máy Mai và máy Lan. Hai máy có quyền như nhau."""
    return start(client)


def start(client, previous="") -> tuple[Phone, Phone]:
    headers = {"Authorization": f"Bearer {previous}"} if previous else {}
    token = client.post("/api/v1/demo/sessions", headers=headers).json()["token"]
    control = Phone(client, token, token)
    first = control.get("/demo/accounts").json()[0]["name"]  # Mai, hoặc tên mới nếu đã đổi
    return control.open(first), control.open("Lan")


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


POWER_QR = {"to": "Điện nước An Bình", "amount": 428_000, "memo": "Hóa đơn tháng 11", "ref": "demo-an-binh"}
BILL_QR = {"to": "Hoa", "amount": 85_000, "memo": "Ăn kem", "ref": "kem:lan"}
