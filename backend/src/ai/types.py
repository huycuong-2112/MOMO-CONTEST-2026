"""Kết quả mà mọi provider AI phải trả về. Agent kiểm tra lại theo các kiểu này trước khi dùng."""
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StringConstraints, field_validator, model_validator

from ..textutil import MAX_MONEY, nfc

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Money = Annotated[StrictInt, Field(ge=1, le=MAX_MONEY)]


class AgentResult(BaseModel):
    model_config = ConfigDict(extra="forbid")


class PaymentIntent(AgentResult):
    wants_transfer: StrictBool
    amount: Money | None = None  # số tiền nghe được trong câu, không phải số tiền trên QR


class SplitParticipant(AgentResult):
    name: Name
    weight: Annotated[StrictInt, Field(ge=1, le=1000)] = 1  # "gấp đôi" = 2
    amount: Money | None = None  # số tiền nói rõ cho người này. Không có thì chia phần còn lại theo weight


class SplitItem(AgentResult):
    name: Name
    amount: Money
    participants: Annotated[list[SplitParticipant], Field(min_length=1, max_length=100)]


class SplitPlan(AgentResult):
    """Quy tắc chia. Không có số tiền từng người, vì phần đó do code tính.

    Có `clarification` nghĩa là câu chưa đủ ý, các trường khác để trống.
    """

    title: str = Field(default="", max_length=200)
    members: list[Name] = Field(default_factory=list, max_length=100)
    # Người nói không có phần trong bill. Backend kiểm tra lại với câu gốc trước khi dùng.
    without_me: StrictBool = False
    items: list[SplitItem] = Field(default_factory=list, max_length=100)
    # Chỉ là mã. Câu hỏi lại do code viết.
    clarification: Literal["total", "payer", "conflict", "unclear"] | None = None

    @field_validator("clarification", mode="before")
    @classmethod
    def none_means_clear(cls, value):
        return None if value == "none" else value

    @model_validator(mode="after")
    def check(self):
        if self.clarification:
            return self
        members = [nfc(name).casefold() for name in self.members]
        if not self.title.strip() or not members or len(set(members)) != len(members) or not self.items:
            raise ValueError("cần tên bill, các thành viên khác nhau và một khoản chi")
        used = set()
        for item in self.items:
            names = [nfc(participant.name).casefold() for participant in item.participants]
            if len(set(names)) != len(names) or not set(names) <= set(members):
                raise ValueError("người chia từng khoản phải khác nhau và nằm trong danh sách thành viên")
            used.update(names)
        if used != set(members) or sum(item.amount for item in self.items) > MAX_MONEY:
            raise ValueError("mỗi thành viên phải có ít nhất một khoản và tổng tiền phải hợp lệ")
        return self


class QuestionKind(StrEnum):
    RECEIVABLES = "receivables"  # ai còn nợ tôi
    DEBTS = "debts"              # tôi nợ ai
    STATS = "stats"              # thống kê
    BALANCE = "balance"          # số dư ví
    HISTORY = "history"          # danh sách giao dịch
    CASHFLOW = "cashflow"        # tổng tiền vào và tiền ra
    BILLS = "bills"              # bill mình tạo, ai đã trả
    JOINED = "joined"            # phần của mình trong bill người khác tạo
    MESSAGES = "messages"        # tin nhắn của mình
    NOTICES = "notices"          # thông báo nhắc trả
    PROFILE = "profile"          # hồ sơ của mình
    CREATE_BILL = "create_bill"  # lập bản nháp bill, chưa lưu gì
    BILL_LINK = "bill_link"      # lấy link bill vừa tạo
    READ_QR = "read_qr"          # quét QR đang hiện, chưa chuyển tiền
    TRANSFER = "transfer"        # muốn chuyển tiền, còn phải qua các bước kiểm tra
    OTHER = "other"


class Topic(StrEnum):
    """Chủ đề cho kind other. Câu trả lời của từng chủ đề nằm trong services/help_answers.py."""

    GREETING = "greeting"
    THANKS = "thanks"
    CANCELLED = "cancelled"
    FEATURES = "features"
    SOURCE = "source"
    TRANSFER = "transfer"
    SCAN_QR = "scan_qr"
    RECEIVE = "receive"
    TOP_UP = "top_up"
    HISTORY = "history"
    CREATE_BILL = "create_bill"
    PAY_BILL = "pay_bill"
    REMIND = "remind"
    MESSAGES = "messages"
    USERS = "users"
    SAFETY = "safety"
    OTHER_ACCOUNT = "other_account"  # hỏi dữ liệu riêng của người khác
    NO_DATA = "no_data"
    OUT_OF_SCOPE = "out_of_scope"
    UNCLEAR = "unclear"


class Period(StrEnum):
    ALL = "all"
    TODAY = "today"
    WEEK = "week"
    MONTH = "month"
    LAST_MONTH = "last_month"


class Order(StrEnum):
    DEFAULT = "default"
    NEWEST = "newest"
    OLDEST = "oldest"
    LARGEST = "largest"
    SMALLEST = "smallest"


class Missing(StrEnum):
    """Phần được hỏi mà app không có, để câu trả lời nói rõ."""

    DUE_DATE = "due_date"
    PERIOD = "period"
    OTHER = "other"


class ChatTurn(BaseModel):
    """Một câu trước đó trong cuộc trò chuyện. Không chứa câu trả lời lấy số liệu từ database."""

    role: Literal["user", "assistant"]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class Question(AgentResult):
    """Cách hiểu câu hỏi. Không có trường nào cho AI viết câu trả lời, nên AI không thể bịa nội dung hiện ra."""

    kind: QuestionKind
    topic: Topic = Topic.UNCLEAR  # chỉ dùng khi kind là other
    # Tên người và tên bill trong câu, chỉ dùng để lọc dữ liệu của chính người hỏi.
    people: list[Name] = Field(default_factory=list, max_length=20)
    titles: list[Name] = Field(default_factory=list, max_length=20)
    period: Period = Period.ALL
    order: Order = Order.DEFAULT
    limit: StrictInt | None = None
    missing: list[Missing] = Field(default_factory=list, max_length=10)
