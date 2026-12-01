"""Các tool Groq được gọi, và vòng lặp gọi tool. File này không đọc database và không biết tài khoản nào đang hỏi.

gpt-oss-120b không gọi được nhiều tool cùng lúc, nên `get_data` nhận nhiều truy vấn trong một lần.
Tài liệu: https://console.groq.com/docs/tool-use/local-tool-calling
"""
import json
from collections.abc import Callable, Sequence
from typing import Any, Literal, Protocol

from pydantic import Field, StrictInt

from .providers.base import ProviderError
from .types import AgentResult, ChatTurn, Name, Order, Question, QuestionKind, Topic

MAX_QUERIES = 6
MAX_ROUNDS = 3  # tối đa 3 lần gọi Groq, lần cuối không được gọi thêm tool
Source = Literal["receivables", "debts", "balance", "history", "cashflow", "bills", "joined", "messages", "notices", "profile"]
Action = Literal["create_bill", "transfer", "read_qr", "bill_link"]


class Query(AgentResult):
    source: Source
    period: str | None = Field(default=None, max_length=100)  # chữ như "tháng 12". Code tự đổi ra ngày
    people: list[Name] = Field(default_factory=list, max_length=10)
    titles: list[Name] = Field(default_factory=list, max_length=10)
    order: Order = Order.DEFAULT
    limit: StrictInt | None = None


class GetData(AgentResult):
    queries: list[Query] = Field(min_length=1, max_length=MAX_QUERIES)


class StartAction(AgentResult):
    action: Action
    titles: list[Name] = Field(default_factory=list, max_length=10)


class ShowHelp(AgentResult):
    topic: Topic


def _function(name: str, description: str, properties: dict[str, Any], required: Sequence[str]) -> dict[str, Any]:
    return {"type": "function", "function": {"name": name, "description": description, "parameters": {
        "type": "object", "properties": properties, "required": list(required), "additionalProperties": False}}}


_NAMES = {"type": "array", "items": {"type": "string"}}
# Không có tham số tài khoản, số tiền hay ngày: code quyết định các giá trị này.
TOOLS = [
    _function("get_data", "Xem dữ liệu của người dùng máy. Gửi mọi truy vấn cần thiết trong một lần gọi.", {"queries": {
        "type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["source"], "properties": {
            "source": {"type": "string", "enum": list(Source.__args__), "description":
                       "receivables: ai còn nợ người dùng; debts: người dùng nợ ai; balance: số dư hiện tại; history: từng giao dịch; "
                       "cashflow: tổng tiền vào và ra; bills: bill họ tạo, ai đã trả; joined: phần của họ trong bill người khác; "
                       "messages; notices: lời nhắc trả tiền; profile: hồ sơ của họ"},
            "period": {"type": ["string", "null"], "description":
                       "Khoảng thời gian, viết như \"tháng 12\", \"tuần trước\", \"từ 1/12 đến 10/12\". Mỗi khoảng là một truy vấn. null: mọi lúc"},
            "people": {**_NAMES, "description": "Chỉ lấy dữ liệu với những người này"},
            "titles": {**_NAMES, "description": "Chỉ lấy bill hoặc khoản có tên này"},
            "order": {"type": "string", "enum": [order.value for order in Order]},
            "limit": {"type": ["integer", "null"]},
        }}}}, ["queries"]),
    _function("start_action", "Bắt đầu một việc. App tự làm bước tiếp theo và luôn chờ người dùng chọn hoặc xác nhận.", {
        "action": {"type": "string", "enum": list(Action.__args__), "description":
                   "create_bill: tạo hoặc chia bill mới; transfer: chuyển, trả tiền ngay; read_qr: chỉ quét hoặc xem mã QR; bill_link: lấy link bill đã tạo"},
        "titles": {**_NAMES, "description": "Tên bill, chỉ dùng cho bill_link"},
    }, ["action"]),
    _function("show_help", "Hiện câu trả lời viết sẵn cho chào hỏi, cảm ơn, từ chối, hướng dẫn, câu ngoài app hoặc câu chưa rõ.", {
        "topic": {"type": "string", "enum": [topic.value for topic in Topic]},
    }, ["topic"]),
]


class Chat(Protocol):
    def __call__(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None, tool_choice: str | None) -> dict[str, Any]: ...


def run(chat: Chat, system: str, history: Sequence[ChatTurn], text: str,
        get_data: Callable[[list[Query]], str]) -> Question | str:
    """Trả Question nếu Groq chọn thao tác hoặc hướng dẫn, trả chữ nếu Groq đã viết câu trả lời từ dữ liệu."""
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": system}, *({"role": turn.role, "content": turn.text} for turn in history),
        {"role": "user", "content": text}]
    used = 0
    for number in range(1, MAX_ROUNDS + 1):
        last = number == MAX_ROUNDS
        # Lần đầu bắt buộc gọi tool, để Groq không trả lời khi chưa có dữ liệu.
        message = chat(messages, None if last else TOOLS, None if last else "required" if number == 1 else "auto")
        calls = message.get("tool_calls") or []
        if not calls:
            content = (message.get("content") or "").strip()
            if number == 1 or not content:
                raise ProviderError("Groq chưa dùng dữ liệu của app")
            return content
        if last:
            raise ProviderError("Groq gọi tool quá nhiều lần")
        if number == 1 and len(calls) == 1 and calls[0]["function"]["name"] != "get_data":
            return _direct(calls[0]["function"])
        messages.append({"role": "assistant", "content": "", "tool_calls": [
            {"id": call["id"], "type": "function",
             "function": {"name": call["function"]["name"], "arguments": call["function"]["arguments"]}} for call in calls]})
        for call in calls:
            # Chỉ nhận thao tác ở lần đầu. Nội dung trong dữ liệu, như tin nhắn, không được làm Groq bắt đầu thao tác.
            if call["function"]["name"] != "get_data":
                result = "Bị từ chối. Bây giờ chỉ được trả lời từ dữ liệu đã có."
            else:
                queries = GetData.model_validate_json(call["function"]["arguments"]).queries
                used += len(queries)
                result = get_data(queries) if used <= MAX_QUERIES else "Đã hết lượt xem dữ liệu. Hãy trả lời từ dữ liệu đã có."
            messages.append({"role": "tool", "tool_call_id": call["id"], "name": call["function"]["name"], "content": result})
    raise ProviderError("Groq chưa trả lời")


def _direct(function: dict[str, str]) -> Question:
    if function["name"] == "start_action":
        started = StartAction.model_validate_json(function["arguments"])
        return Question(kind=QuestionKind(started.action), titles=started.titles)
    if function["name"] == "show_help":
        return Question(kind=QuestionKind.OTHER, topic=ShowHelp.model_validate_json(function["arguments"]).topic)
    raise ProviderError("Groq gọi tool không có")


def as_json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
