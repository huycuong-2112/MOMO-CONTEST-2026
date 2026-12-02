"""Dữ liệu gửi và nhận của API. Tên trường dạng camelCase, khớp với frontend/src/lib/demo.ts."""
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StringConstraints
from pydantic.alias_generators import to_camel

from ..ai.types import ChatTurn, QuestionKind, Topic
from ..textutil import MAX_MONEY

BillRole = Literal["owner", "payer"]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]
RequestText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
Money = Annotated[StrictInt, Field(ge=1, le=MAX_MONEY)]


class Schema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class SessionOut(Schema):
    token: str  # quản lý người dùng và mở máy, không thuộc tài khoản nào


class MeOut(Schema):
    name: str


Balance = Annotated[StrictInt, Field(ge=0, le=MAX_MONEY)]


class ExtraField(Schema):
    label: Annotated[ShortText, Field(min_length=1, max_length=40)]
    value: Annotated[ShortText, Field(min_length=1)]


class UserProfile(Schema):
    name: Annotated[ShortText, Field(max_length=60)]
    phone: Annotated[ShortText, Field(max_length=20)] = ""
    email: ShortText = ""
    bank_name: Annotated[ShortText, Field(max_length=100)] = ""
    bank_account: Annotated[ShortText, Field(max_length=40)] = ""
    note: LongText = ""
    extra: Annotated[list[ExtraField], Field(max_length=10)] = []


class ProfileOut(UserProfile):
    balance: int


class UserCreate(UserProfile):
    balance: Balance


class UserUpdate(UserProfile):
    # Chỉ gửi khi sửa số dư. expectedBalance là số dư người dùng thấy lúc mở form.
    balance: Balance | None = None
    expected_balance: StrictInt | None = None


class UserOut(UserProfile):
    id: str
    balance: int
    initial_balance: int
    bill_count: int
    transaction_count: int
    receivable: int  # còn phải thu từ bill đã tạo
    payable: int  # chưa trả trong mọi bill, kể cả khoản chưa bấm Ghi nợ
    can_rename: bool
    can_delete: bool


class UserTransaction(Schema):
    id: str
    direction: Literal["in", "out"]
    amount: int
    content: str
    created_at: int


class UserDetail(UserOut):
    transactions: list[UserTransaction]


class UserQrIn(Schema):
    amount: Money | None = None
    memo: Annotated[ShortText, Field(max_length=50)] = ""


class UserQrOut(Schema):
    payload: str
    bank_name: str
    account_number: str
    amount: int | None
    memo: str
    is_sample: bool  # số tài khoản giả bắt đầu bằng DEMO


class BanksOut(Schema):
    banks: list[str]


class SamplesOut(Schema):
    created: int
    updated: int


class AccountOut(Schema):
    id: str
    name: str
    in_bills: bool
    unread: int


class AccountToken(Schema):
    id: str
    name: str
    token: str


class ContactOut(Schema):
    id: str
    name: str


class ConversationOut(ContactOut):
    text: str  # tin nhắn cuối
    mine: bool
    unread: int
    created_at: int


class MessageIn(Schema):
    # Cần có ít nhất một trong hai. qr là nội dung đọc từ mã, không phải ảnh.
    text: LongText = ""
    qr: Annotated[str, Field(min_length=1, max_length=4300)] | None = None


class MessageOut(Schema):
    id: int
    mine: bool
    text: str
    qr: str | None = None
    qr_label: str | None = None
    read: bool
    created_at: int


class ReadIn(Schema):
    last_id: Annotated[StrictInt, Field(ge=1, le=2**53)]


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
    linked: Literal[True] | None = None  # đã biết phần này thuộc tài khoản nào


class BillOut(Schema):
    id: str
    title: str
    owner: str
    note: str
    total: int
    people: list[PersonOut]
    occurred_at: str | None = None
    my_role: BillRole | None = None  # vai của người đang xem trong riêng bill này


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


class TopUpIn(Schema):
    amount: Money


class TopUpOut(Schema):
    transaction_id: str
    amount: int
    balance: int
    simulated: Literal[True] = True


class TransactionOut(Schema):
    id: str
    direction: Literal["in", "out"]
    amount: int
    title: str
    counterparty: str | None = None  # bên kia của giao dịch, không có khi nạp tiền
    bank: str | None = None  # ngân hàng và số tài khoản nhận, chỉ có khi chuyển ra
    created_at: int


# ---- Chuyển tiền
class QrIn(Schema):
    to: Annotated[ShortText, Field(min_length=1)]
    amount: Money
    memo: LongText
    ref: ShortText


class PrepareIn(Schema):
    qr: QrIn
    request: RequestText
    source: Literal["messages", "utilities", "bill", "upload"]


QrPayload = Annotated[str, Field(min_length=1, max_length=4300)]


class InspectQrIn(Schema):
    payload: QrPayload


class QrInfo(Schema):
    kind: Literal["transfer", "unsupported"]
    label: str
    message: str | None = None  # lý do chưa hỗ trợ
    bank_name: str | None = None
    account_number: str | None = None
    account_type: Literal["account", "card"] | None = None
    amount: int | None = None
    memo: str | None = None
    recipient: str | None = None
    # Người trong database demo có đúng ngân hàng và số tài khoản này.
    matched_name: str | None = None
    is_self: bool | None = None
    name_differs: bool | None = None  # tên trong QR khác tên trong database


class PrepareExternalIn(Schema):
    payload: QrPayload
    # Chỉ dùng khi QR không có sẵn.
    amount: Money | None = None
    memo: ShortText = ""
    # Câu người dùng nói với Agent. Có câu này thì số tiền còn thiếu lấy từ câu, không lấy từ amount.
    request: RequestText | None = None


class PrepareManualIn(Schema):
    bank_name: Annotated[ShortText, Field(min_length=1, max_length=100)]
    account_number: Annotated[ShortText, Field(min_length=1, max_length=40)]
    amount: Money
    memo: ShortText = ""


class TransferRequestIn(Schema):
    request: RequestText


class BankDetails(PaymentData):
    # Chỉ có khi chuyển tới tài khoản ngân hàng (QR ngoài hoặc nhập tay). Tên người nhận luôn là chưa xác minh.
    bank_name: str | None = None
    account_number: str | None = None
    recipient_verified: Literal[False] | None = None
    recipient_matched: Literal[True] | None = None  # tên lấy từ database demo


class PreparedPayment(BankDetails):
    payment_id: str
    provider: str
    # Chỉ có khi trả bill: tên của phần đang trả, và có phải trả giúp người khác không.
    share_of: str | None = None
    helping: Literal[True] | None = None
    trace: list["TraceStep"] = []  # các bước backend đã chạy, cho bảng "Tiến trình kỹ thuật"


class Receipt(BankDetails):
    payment_id: str
    transaction_id: str
    simulated: Literal[True] = True
    trace: list["TraceStep"] = []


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


class TraceStep(Schema):
    """Một bước Agent đã chạy, để giao diện cho thấy luồng kỹ thuật. Không chứa token, khóa API hay mã nội bộ."""
    stage: Literal["auth", "understand", "tool", "data", "check", "extract", "split", "pay"]
    text: str
    ok: bool = True  # False: dừng ở bước này, không làm các bước sau


PreparedPayment.model_rebuild()  # hai lớp này nhắc tới TraceStep trước khi nó được định nghĩa
Receipt.model_rebuild()


class AgentSplitOut(Schema):
    title: str
    owner: str
    total: int
    people: list[DraftPerson]
    note: str | None = None  # chỉ có khi câu nói nêu nhiều khoản chi
    provider: str
    trace: list[TraceStep] | None = None


class AgentChat(Schema):
    # Giao diện tự dựng lại từng lượt. Backend chỉ giữ hộ, không dùng để quyết định giao dịch.
    turns: Annotated[list[dict[str, Any]], Field(max_length=40)]


class TranscriptOut(Schema):
    text: str


class AgentMessageIn(Schema):
    text: RequestText
    # Các câu trò chuyện trước với đúng provider đang dùng, cũ trước mới sau.
    history: Annotated[list[ChatTurn], Field(max_length=8)] = []


class AgentMessageOut(Schema):
    kind: QuestionKind  # other là trò chuyện, các loại khác lấy số liệu hoặc link từ database
    topic: Topic | None = None  # chỉ có khi kind là other
    reply: str
    link: str | None = None
    provider: str
    # Chỉ có khi AI viết câu trả lời từ dữ liệu. data là số liệu do code viết để đối chiếu.
    ai_written: Literal[True] | None = None
    data: str | None = None
    trace: list[TraceStep] | None = None
