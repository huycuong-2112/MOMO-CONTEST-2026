import json
import logging
import threading
from pathlib import Path

import pytest
from conftest import BILL_QR, dinner, open_phones

from src.ai.agent import Agent, build_agent
from src.ai.providers.external import ExternalProvider
from src.ai.providers.rules import RulesProvider
from src.config import BACKEND_DIR, Settings, load_settings

DATASET = json.loads((BACKEND_DIR.parent / "evals/datasets/agent.v1.json").read_text(encoding="utf-8"))
SAMPLE = "Ăn tối 360.000 đồng, chia đều Mai, Lan và Minh."


class FakeProvider:
    name = "external"

    def __init__(self, **results):
        self.results = results
        self.seen = []

    def _result(self, method, text):
        self.seen.append(text)
        result = self.results[method]
        if isinstance(result, Exception):
            raise result
        return result() if callable(result) else result

    def parse_payment(self, text):
        return self._result("payment", text)

    def parse_split(self, text):
        return self._result("split", text)

    def parse_question(self, text, history=()):
        return self._result("question", text)


# ---- Bộ câu mẫu chạy với rules
@pytest.mark.parametrize("case", DATASET["payment"], ids=lambda case: case["text"])
def test_payment_dataset(case):
    assert RulesProvider().parse_payment(case["text"]).model_dump() == case["expected"]


@pytest.mark.parametrize("case", DATASET["payment_guard"], ids=lambda case: case["text"])
def test_payment_guard_dataset(payer, case):
    response = payer.prepare({**BILL_QR, "amount": case["qr_amount"]}, case["text"])
    assert response.json().get("code") == case["code"]


@pytest.mark.parametrize("case", DATASET["split"], ids=lambda case: case["text"])
def test_split_dataset(case):
    plan = RulesProvider().parse_split(case["text"])
    if case.get("unclear"):
        assert plan.clarification
    else:
        assert (plan.title, plan.members, sum(item.amount for item in plan.items)) == (
            case["title"], case["members"], case["total"])


@pytest.mark.parametrize("case", DATASET["question"], ids=lambda case: case["text"])
def test_question_dataset(case):
    assert RulesProvider().parse_question(case["text"]).kind == case["expected"]


@pytest.mark.parametrize(("kind", "texts"), [
    ("read_qr", ["quét mã QR trên màn hình", "Quét QR", "quet ma qr tren man hinh", "Đọc mã QR này giúp mình", "quét màn hình đi",
                 "Kiểm tra mã QR", "scan QR", "Thử QR trên màn hình này", "quét mã bên kia vừa gửi", "Quét đi"]),
    ("transfer", ["Chuyển tiền", "Chuyển tiền theo mã QR", "quét QR rồi chuyển 50k", "Quét mã và thanh toán", "quét mã rồi trả giúp mình",
                  "gửi Hoa 85k", "Gửi 50.000 đồng", "trả khoản tôi nợ Hoa"]),
    ("create_bill", ["tạo bill nhóm cho tôi và Lan", SAMPLE, "Tạo giúp mình một hóa đơn", "chia tiền ăn tối giúp mình",
                     "tạo bill 300k cho tôi và Lan, Lan trả 200k"]),
    ("bill_link", ["Lấy link bill vừa tạo"]),
    ("receivables", ["ai đang nợ tui", "Lan còn nợ mình không", "ai chưa trả tiền mình", "Lan nợ tôi bao nhiêu",
                     "Liệt kê thời gian các khoản cần thu", "Lan nợ tui bao ngày rồi"]),
    ("debts", ["tui đang nợ ai", "mình còn nợ Hoa bao nhiêu", "chi tiết các khoản nợ", "Tôi cần trả bao nhiêu?",
               "Thống kê chi tiết hóa đơn nợ", "thống kê số tiền cần trả và thời hạn"]),
    ("stats", ["Thống kê", "thống kê cần thu và cần trả"]),
    ("cashflow", ["Thống kê chuyển tiền trong tháng này", "tổng tiền vào tuần này"]),
    ("bills", ["Liệt kê các bill", "bill ăn tối ai chưa trả"]),
    ("joined", ["tôi tham gia bill nào", "phần của mình trong bill cà phê"]),
    ("messages", ["Mai nhắn cho tôi gì", "xem tin nhắn"]),
    ("notices", ["có thông báo nào không", "ai nhắc mình trả tiền"]),
    ("profile", ["số tài khoản của tôi", "thông tin của mình"]),
    ("balance", ["số dư của mình", "ví còn bao nhiêu tiền"]),
    ("history", ["xem lịch sử giao dịch", "giao dịch gần đây"]),
    ("other", ["đừng tạo bill", "thôi không chia tiền nữa", "Cách tạo bill?", "chào", "đừng quét mã QR", "không cần quét QR", "Cách quét mã QR?", "quét QR thế nào", "mã QR là gì", "Trả lời giúp mình"]),
])
def test_rules_fallback_separates_scans_transfers_and_chat(kind, texts):
    assert {text: RulesProvider().parse_question(text).kind.value for text in texts} == dict.fromkeys(texts, kind)


# ---- API của Agent
def test_split_draft_uses_current_owner_and_code_calculated_amounts(owner):
    draft = owner.post("/agent/split", {"text": "Ăn tối 100.000 đồng, chia đều Lan, Mai và Minh", "owner": "Mai"}).json()
    assert draft["owner"] == "Mai"
    assert [(p["id"], p["amount"], p["paid"]) for p in draft["people"]] == [
        ("lan", 33_334, False), ("person-1", 33_333, True), ("person-2", 33_333, False)]
    assert owner.create_bill({key: value for key, value in draft.items() if key != "provider"}).status_code == 201


@pytest.mark.parametrize(("text", "title", "expected"), [
    ("Tạo 1 cái bill cho tôi chuyển tiền ăn trưa 100k. Nguyên là người phải trả, không có tôi.", "tiền ăn trưa", ["Nguyên"]),
    ("Tạo bill 100k cho Nguyên", "Thu tiền", ["Nguyên"]),
    ("Tạo bill ăn trưa 100k cho Cường 1", "ăn trưa", ["Cường 1"]),
    ("Tạo bill ăn trưa 100k, chia cho Lan, không chia cho tôi", "ăn trưa", ["Lan"]),
    ("Tạo bill Ăn tối 100k, chia đều Lan và Minh, trừ mình ra", "Ăn tối", ["Lan", "Minh"]),
])
def test_rules_support_bills_without_the_owner(owner, text, title, expected):
    assert owner.post("/agent/messages", {"text": text}).json()["kind"] == "create_bill"
    result = owner.post("/agent/split", {"text": text}).json()
    assert (result["provider"], result["title"], [item["name"] for item in result["people"]]) == ("rules", title, expected)
    assert not any(item["paid"] for item in result["people"])


@pytest.mark.parametrize("text", [
    "Tạo bill 100k cho tôi", "Tạo bill 100k, chia đều Lan, không có Mai", "Tạo bill ăn 100k, Lan và Minh trả",
    "Tạo bill ăn 100k, không có tôi",
])
def test_rules_never_read_other_words_as_a_name(owner, text):
    assert owner.post("/agent/split", {"text": text}).json()["code"] == "INTENT_UNCLEAR"


def test_unclear_split_asks_user(owner):
    response = owner.post("/agent/split", {"text": "Ăn tối"})
    assert (response.status_code, response.json()["code"]) == (422, "INTENT_UNCLEAR")
    assert response.json()["message"].startswith("Nhập tên bill, tổng tiền")


def test_answers_use_account_data(owner, payer):
    def ask(phone, text):
        return phone.post("/agent/messages", {"text": text}).json()

    assert ask(owner, "Lấy link bill vừa tạo")["reply"] == "Bạn chưa có bill vừa tạo."
    assert ask(owner, "Ai còn nợ tôi?")["reply"] == "Hiện chưa có khoản nào cần thu."
    bill = owner.create_bill(dinner()).json()
    link = ask(owner, "Lấy link bill vừa tạo")
    assert (link["reply"], link["link"]) == ("Đây là link bill của bạn. Ăn tối", bill["link"])
    assert "240.000 ₫" in ask(owner, "Ai còn nợ tôi?")["reply"]
    assert ask(payer, "Tôi nợ ai?")["reply"].startswith("Bạn cần trả Hoa, Minh, tổng 180.000 ₫:\n• Mua sách: 120.000 ₫ cho Hoa")
    owing = ask(owner, "ai đang nợ tui")["reply"]
    assert owing.startswith("Bạn còn cần thu 240.000 ₫:\n• Lan: 120.000 ₫\n   – Ăn tối, tạo ") and "\n• Minh: 120.000 ₫" in owing
    assert ask(owner, "Thống kê")["reply"] == "Cần thu 240.000 ₫ · Cần trả 0 ₫.\n\n" + owing
    assert "link" not in ask(payer, "Thống kê")


def test_long_wallet_answers_are_shortened(owner):
    for index in range(10):
        name = f"Bạn {index}"
        owner.create_bill(dinner(total=10_000, people=[{"id": "a", "name": name, "amount": 10_000, "paid": False}]), key=f"key-1234567{index}")
    reply = owner.post("/agent/messages", {"text": "Ai nợ tôi?"}).json()["reply"]
    assert "100.000 ₫" in reply and reply.count("•") == 8 and reply.endswith("Và 2 mục khác.")


# ---- Provider ngoài
def _plan(**changes):
    return {
        "title": "Ăn tối", "members": ["Mai", "Lan", "Minh"],
        "items": [
            {"name": "Món chính", "amount": 300_000, "participants": [{"name": "Mai"}, {"name": "Lan"}, {"name": "Minh"}]},
            {"name": "Nước", "amount": 60_000, "participants": [{"name": "Mai"}, {"name": "Minh", "weight": 2}]},
        ],
        **changes,
    }


def test_external_rules_are_calculated_by_code(make_client):
    provider = FakeProvider(split=_plan())
    owner, _ = open_phones(make_client(provider))
    text = "Ăn tối gồm món chính 300 nghìn, nước 60 nghìn, Mai, Lan, Minh, Lan không uống, Minh gấp đôi tiền nước"
    draft = owner.post("/agent/split", {"text": text, "owner": "Mai"}).json()
    assert draft["provider"] == "external"
    assert [person["amount"] for person in draft["people"]] == [120_000, 100_000, 140_000]
    assert draft["note"] == "Món chính 300.000 ₫ · Nước 60.000 ₫"
    assert provider.seen == [text]  # chỉ nhận câu của người dùng


def test_missing_owner_is_added_only_when_their_part_is_clear(make_client):
    def split(*items):
        provider = FakeProvider(split={"title": "Ăn tối", "members": ["Lan", "Minh"], "items": [
            {"name": name, "amount": amount, "participants": [{"name": who, "weight": weight} for who, weight in parts]}
            for name, amount, parts in items]})
        owner, _ = open_phones(make_client(provider))
        return owner.post("/agent/split", {"text": "Ăn tối 300 nghìn, nước 60 nghìn, Lan, Minh", "owner": "Mai"}).json()

    both = [("Lan", 1), ("Minh", 1)]
    draft = split(("Món chính", 300_000, both), ("Nước", 60_000, [("Minh", 1)]))
    assert [(person["name"], person["amount"]) for person in draft["people"]] == [
        ("Mai", 100_000), ("Lan", 100_000), ("Minh", 160_000)]  # nước chỉ của Minh
    assert draft["total"] == 360_000
    assert split(("Món chính", 300_000, [("Lan", 1), ("Minh", 2)]))["code"] == "INTENT_UNCLEAR"
    assert split(("Món chính", 300_000, [("Lan", 1)]), ("Nước", 60_000, [("Minh", 1)]))["code"] == "INTENT_UNCLEAR"


@pytest.mark.parametrize("bad", [
    RuntimeError("lỗi có khóa bí-mật"),
    None,
    {"title": "Ăn tối"},
    {**_plan(), "amounts": [1, 2, 3]},
    _plan(members=["Mai", "Lan", "Hùng"]),
    _plan(members=["Mai", "Lan", "Minh", "Hùng"]),
    _plan(members=["Mai", "Lan"], items=[{"name": "Ăn", "amount": 999_000, "participants": [{"name": "Mai"}, {"name": "Lan"}]}]),
    _plan(members=["Mai", "Hùng"], items=[{"name": "Ăn", "amount": 360_000, "participants": [{"name": "Mai"}, {"name": "Hùng"}]}]),
], ids=["lỗi", "rỗng", "thiếu trường", "tự tính tiền", "người lạ trong khoản", "người không có khoản", "sai tổng", "tên không có trong câu"])
def test_bad_external_split_falls_back_to_rules(make_client, caplog, bad):
    owner, _ = open_phones(make_client(FakeProvider(split=bad)))
    with caplog.at_level(logging.WARNING, logger="pay_agent"):
        draft = owner.post("/agent/split", {"text": SAMPLE, "owner": "Mai"}).json()
    assert (draft["provider"], draft["total"]) == ("rules", 360_000)
    assert "chuyển sang bộ luật" in caplog.text
    assert "bí-mật" not in caplog.text and "Ăn tối" not in caplog.text


def test_slow_provider_times_out():
    release = threading.Event()
    agent = Agent(FakeProvider(question=lambda: release.wait(5)), timeout=0.05)
    try:
        result, provider = agent.parse_question("Thống kê")
        assert (result.kind, provider) == ("stats", "rules")
    finally:
        release.set()
        agent.close()


def test_empty_slot_falls_back_to_rules():
    agent = build_agent(Settings(agent_provider="external"))
    try:
        assert isinstance(agent.provider, ExternalProvider)
        assert agent.parse_payment("Chuyển 85k")[1] == "rules"
        assert agent.parse_split(SAMPLE)[1] == "rules"
        assert agent.parse_question("Thống kê")[1] == "rules"
    finally:
        agent.close()


def test_external_slot_receives_prompt_and_user_text_only(monkeypatch):
    calls = []
    monkeypatch.setattr(ExternalProvider, "_complete", lambda self, prompt, text, history=(): calls.append((prompt, text)) or {"kind": "stats"})
    agent = build_agent(Settings(agent_provider="external", agent_api_key="bi-mat"))
    try:
        assert agent.parse_question("Tổng quan giúp mình")[1] == "external"
    finally:
        agent.close()
    assert calls[0][1] == "Tổng quan giúp mình" and "receivables" in calls[0][0]


@pytest.mark.parametrize(("text", "code"), [
    ("Không chuyển", "INTENT_UNCLEAR"), ("Đừng trả", "INTENT_UNCLEAR"), ("Chuyển 90k", "AMOUNT_MISMATCH"),
])
def test_external_provider_cannot_bypass_payment_checks(make_client, text, code):
    provider = FakeProvider(payment={"wants_transfer": True, "amount": 85_000})
    _, payer = open_phones(make_client(provider))
    assert payer.prepare(BILL_QR, text).json()["code"] == code
    allowed = payer.prepare(BILL_QR, "Bank cho Hoa đi").json()
    assert allowed["provider"] == "external"
    assert payer.wallet()["balance"] == 1_250_000  # vẫn phải xác nhận


def test_health_and_settings_do_not_expose_key(make_client, monkeypatch, tmp_path):
    monkeypatch.setattr("src.config.BACKEND_DIR", tmp_path)
    Path(tmp_path / ".env").write_text("# ghi chú\nAGENT_PROVIDER=external\nAGENT_API_KEY='bi-mat'\n", encoding="utf-8")
    for name in ("AGENT_PROVIDER", "AGENT_API_KEY", "AGENT_TIMEOUT_SECONDS"):
        monkeypatch.delenv(name, raising=False)
    settings = load_settings()
    assert (settings.agent_provider, settings.agent_api_key) == ("external", "bi-mat")
    assert "bi-mat" not in repr(settings)
    assert make_client().get("/api/v1/health").json() == {"status": "ok", "agentProvider": "rules"}
    monkeypatch.setenv("AGENT_TIMEOUT_SECONDS", "30")
    with pytest.raises(ValueError):
        load_settings()


def test_split_draft_shows_what_was_extracted_and_how_it_was_split(owner):
    draft = owner.post("/agent/split", {"text": "Ăn tối 360.000 đồng, chia đều Mai, Lan và Minh", "owner": "Mai"}).json()
    extract, split = draft["trace"]
    assert extract["stage"] == "extract" and "tổng 360.000 ₫" in extract["text"] and "Lan" in extract["text"]
    assert split["stage"] == "split" and "Mai 120.000 ₫ · Lan 120.000 ₫ · Minh 120.000 ₫ = 360.000 ₫" in split["text"]
