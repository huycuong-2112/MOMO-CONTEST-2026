"""Kết quả mà mọi provider AI phải trả về. Agent kiểm tra lại theo các kiểu này trước khi dùng."""
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StringConstraints, model_validator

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
    clarification: str | None = Field(default=None, max_length=300)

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
    CREATE_BILL = "create_bill"  # lập bản nháp bill, chưa lưu gì
    BILL_LINK = "bill_link"      # lấy link bill vừa tạo
    READ_QR = "read_qr"          # quét QR đang hiện, chưa chuyển tiền
    TRANSFER = "transfer"        # muốn chuyển tiền, còn phải qua các bước kiểm tra
    OTHER = "other"


class ChatTurn(BaseModel):
    """Một câu trước đó trong cuộc trò chuyện. Không chứa câu trả lời lấy số liệu từ database."""

    role: Literal["user", "assistant"]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class Question(AgentResult):
    kind: QuestionKind
    # Câu trả lời của AI, chỉ dùng khi kind là other. Các loại khác do code trả lời bằng dữ liệu thật.
    reply: Annotated[str, StringConstraints(strip_whitespace=True, max_length=800)] | None = None
