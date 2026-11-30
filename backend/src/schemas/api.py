"""Dữ liệu gửi và nhận của API. Tên trường dạng camelCase, khớp với frontend/src/lib/demo.ts."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StringConstraints
from pydantic.alias_generators import to_camel

from ..textutil import MAX_MONEY

Role = Literal["owner", "payer"]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]
RequestText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
Money = Annotated[StrictInt, Field(ge=1, le=MAX_MONEY)]


class Schema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class SessionAccount(Schema):
    token: str
    name: str


class SessionOut(Schema):
    owner: SessionAccount
    payer: SessionAccount


class PayerOut(Schema):
    id: str
    name: str
    in_bills: bool
    unread: int


class PayerToken(Schema):
    id: str
    name: str
    token: str


class NotificationOut(Schema):
    id: int
    kind: Literal["bill", "reminder"]
    bill_id: str
    person_id: str
    title: str
    sender: str
    amount: int  # số tiền còn phải trả
    paid: bool
    read: bool
    created_at: int


# ---- Hóa đơn
class PersonIn(Schema):
    id: ShortText
    name: ShortText
    # Không giới hạn ở đây: service kiểm tra để trả đúng câu báo lỗi mà giao diện đang dùng.
    amount: StrictInt
    paid: StrictBool = False


class BillIn(Schema):
    title: ShortText
    owner: ShortText
    note: LongText = ""
    total: StrictInt
    occurred_at: ShortText | None = None
    people: Annotated[list[PersonIn], Field(max_length=100)]


class PersonOut(Schema):
    id: str
    name: str
    amount: int
    paid: bool
    reminders: int
    # Chỉ có khi trả thiếu hoặc trả dư.
    status: Literal["partial", "overpaid"] | None = None
    paid_amount: int | None = None


class BillOut(Schema):
    id: str
    title: str
    owner: str
    note: str
    total: int
    people: list[PersonOut]
    occurred_at: str | None = None
    created_by: Role | None = None


class PaymentData(Schema):
    to: str
    amount: int
    memo: str
    ref: str


class BillCreated(Schema):
    bill: BillOut
    link: str
    payments: dict[str, PaymentData]


class LinkOut(Schema):
    link: str


class SplitIn(Schema):
    total: Money
    people: Annotated[list[ShortText], Field(min_length=1, max_length=100)]


class SplitOut(Schema):
    amounts: list[int]


# ---- Khoản cần trả và ví
class DebtOut(Schema):
    id: str
    bill_id: str
    person_id: str
    title: str
    recipient: str
    amount: int
    saved_at: int
    reminders: int


class WalletOut(Schema):
    balance: int
    incoming: int
    outgoing: int


# ---- Chuyển tiền
class QrIn(Schema):
    to: Annotated[ShortText, Field(min_length=1)]
    amount: Money
    memo: LongText
    ref: ShortText


class PrepareIn(Schema):
    qr: QrIn
    request: RequestText
    source: Literal["messages", "utilities", "bill"]


class PreparedPayment(PaymentData):
    payment_id: str
    provider: str


class Receipt(PaymentData):
    payment_id: str
    transaction_id: str
    simulated: Literal[True] = True


class IncomingIn(Schema):
    txn_id: Annotated[ShortText, Field(min_length=1)]
    amount: Money
    content: LongText


class IncomingOut(Schema):
    transaction_id: str
    outcome: Literal["matched", "partial", "overpaid", "surplus", "unmatched"]
    duplicate: bool
    simulated: Literal[True] = True


# ---- Agent
class AgentSplitIn(Schema):
    text: RequestText
    owner: ShortText = ""  # chủ bill của bản nháp, giữ lại nếu có tên trong câu


class DraftPerson(Schema):
    id: str
    name: str
    amount: int
    paid: bool
    reminders: int = 0


class AgentSplitOut(Schema):
    title: str
    owner: str
    total: int
    people: list[DraftPerson]
    note: str | None = None  # chỉ có khi câu nói nêu nhiều khoản chi
    provider: str


class AgentMessageIn(Schema):
    text: RequestText


class AgentMessageOut(Schema):
    reply: str
    link: str | None = None
    provider: str
