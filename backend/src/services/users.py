"""Quản lý người dùng demo: hồ sơ, số dư và dữ liệu mẫu. Chỉ máy Owner được dùng."""
import json
import re
from sqlite3 import Connection, Row
from uuid import uuid4

from ..db import Database
from ..errors import AppError
from ..repositories import accounts, bills, users
from ..repositories.accounts import Account
from ..schemas.api import BanksOut, ProfileOut, SamplesOut, UserCreate, UserDetail, UserOut, UserProfile, UserQrIn, UserQrOut, UserTransaction, UserUpdate
from ..textutil import name_key, same_name
from . import vietqr
from .payers import require_owner

SAMPLE_PAYER = "Lan"  # các bill mẫu luôn dùng người này

# Toàn bộ là dữ liệu giả. Email dùng tên miền example.com, dành riêng cho ví dụ.
SAMPLES = [
    ("Mai", "0900000001", "mai@example.com", "Vietcombank", "DEMO000001", 1_250_000, "Owner mẫu"),
    ("Lan", "0900000002", "lan@example.com", "MB Bank", "DEMO000002", 1_250_000, "Người trả mẫu"),
    ("Hùng", "0900000003", "hung@example.com", "Techcombank", "DEMO000003", 2_500_000, "Dữ liệu mẫu"),
    ("Trang", "0900000004", "trang@example.com", "ACB", "DEMO000004", 3_200_000, "Dữ liệu mẫu"),
    ("Bình", "0900000005", "binh@example.com", "BIDV", "DEMO000005", 800_000, "Dữ liệu mẫu"),
    ("Hà", "0900000006", "ha@example.com", "TPBank", "DEMO000006", 5_000_000, "Dữ liệu mẫu"),
    ("Phúc", "0900000007", "phuc@example.com", "VPBank", "DEMO000007", 150_000, "Dữ liệu mẫu, số dư thấp"),
]


def _user(row: Row) -> dict:
    return {
        **{column: row[column] for column in ("id", "role", "name", "balance", "initial_balance", "bill_count",
                                              "transaction_count", "receivable", "payable", *users.PROFILE)},
        "extra": json.loads(row["extra"]),
        "can_rename": not row["bill_count"] and not _is_sample(row),
        "can_delete": row["role"] == "payer" and not row["bill_count"] and not row["transaction_count"] and not _is_sample(row),
    }


def _is_sample(row: Row) -> bool:
    return row["role"] == "payer" and same_name(row["name"], SAMPLE_PAYER)


def _invalid(field: str, message: str) -> AppError:
    return AppError(422, "VALIDATION_ERROR", message, field)


def _clean(body: UserProfile) -> tuple[str, dict[str, str]]:
    name = " ".join(body.name.split())
    if not name or "," in name:
        raise _invalid("name", "Nhập tên và không dùng dấu phẩy.")
    phone = re.sub(r"[\s.\-]", "", body.phone)
    phone = re.sub(r"^\+84", "0", phone)
    if phone and not re.fullmatch(r"0[0-9]{9}", phone):
        raise _invalid("phone", "Số điện thoại cần có 10 chữ số và bắt đầu bằng 0.")
    if body.email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", body.email):
        raise _invalid("email", "Email chưa đúng.")
    bank_account = re.sub(r"\s", "", body.bank_account)
    if bool(body.bank_name) != bool(bank_account):
        raise _invalid("bankAccount" if body.bank_name else "bankName", "Nhập cả ngân hàng và số tài khoản, hoặc để trống cả hai.")
    if bank_account and not re.fullmatch(r"[A-Za-z0-9]{4,32}", bank_account):
        raise _invalid("bankAccount", "Số tài khoản gồm 4 đến 32 chữ cái không dấu hoặc chữ số.")
    labels = [name_key(item.label) for item in body.extra]
    if len(set(labels)) != len(labels):
        raise _invalid("extra", "Tên các thông tin thêm không được trùng nhau.")
    return name, {
        "phone": phone, "email": body.email, "bank_name": vietqr.canonical_bank(body.bank_name),
        "bank_account": bank_account, "note": body.note,
        "extra": json.dumps([item.model_dump() for item in body.extra], ensure_ascii=False),
    }


def _phone_taken(conn: Connection, session_id: str, profile: dict[str, str], except_id: str) -> bool:
    return bool(profile["phone"]) and users.taken(conn, session_id, "phone = ?", (profile["phone"],), except_id)


def _bank_taken(conn: Connection, session_id: str, profile: dict[str, str], except_id: str) -> bool:
    return bool(profile["bank_account"]) and users.taken(
        conn, session_id, "name_key(bank_name) = name_key(?) AND name_key(bank_account) = name_key(?)",
        (profile["bank_name"], profile["bank_account"]), except_id)


def _check_unique(conn: Connection, session_id: str, name: str, profile: dict[str, str], except_id: str = "") -> None:
    if users.taken(conn, session_id, "name_key = name_key(?)", (name,), except_id):
        raise AppError(409, "USER_DUPLICATE", f"Đã có người dùng tên {name}.", "name")
    if _phone_taken(conn, session_id, profile, except_id):
        raise AppError(409, "USER_DUPLICATE", "Số điện thoại này đã thuộc về người khác.", "phone")
    if _bank_taken(conn, session_id, profile, except_id):
        raise AppError(409, "USER_DUPLICATE", "Tài khoản ngân hàng này đã thuộc về người khác.", "bankAccount")


def _require(conn: Connection, account: Account, user_id: str) -> Row:
    row = users.get(conn, account.session_id, user_id)
    if not row:
        raise AppError(404, "USER_NOT_FOUND", "Không tìm thấy người dùng này.")
    return row


def _insert(conn: Connection, session_id: str, name: str, profile: dict[str, str], balance: int) -> str:
    user = Account(str(uuid4()), session_id, "payer", name, balance)
    accounts.create_account(conn, user)
    users.update(conn, user.id, name, profile)
    bills.claim_shares(conn, session_id, user.id, name)
    return user.id


def list_users(db: Database, account: Account) -> list[UserOut]:
    require_owner(account)
    with db.read() as conn:
        return [UserOut(**_user(row)) for row in users.list_all(conn, account.session_id)]


def detail(db: Database, account: Account, user_id: str) -> UserDetail:
    require_owner(account)
    with db.read() as conn:
        row = _require(conn, account, user_id)
        history = [
            UserTransaction(id=item["id"], direction="out" if item["payer_account_id"] == user_id else "in",
                            amount=item["amount"], content=item["content"], created_at=item["created_at"])
            for item in users.recent_transactions(conn, account.session_id, user_id)
        ]
        return UserDetail(**_user(row), transactions=history)


def own_profile(db: Database, account: Account) -> ProfileOut:
    """Hồ sơ của chính tài khoản đang dùng máy."""
    with db.read() as conn:
        accounts.refresh(conn, account)
        row = _require(conn, account, account.id)
        return ProfileOut(**{key: row[key] for key in ("name", "role", "balance", *users.PROFILE) if key != "extra"},
                          extra=json.loads(row["extra"]))


def create(db: Database, account: Account, body: UserCreate) -> UserOut:
    require_owner(account)
    name, profile = _clean(body)
    with db.write() as conn:
        accounts.refresh(conn, account)
        _check_unique(conn, account.session_id, name, profile)
        user_id = _insert(conn, account.session_id, name, profile, body.balance)
        accounts.audit(conn, account, "user_created", user_id=user_id)  # nhật ký không chứa thông tin cá nhân
        return UserOut(**_user(_require(conn, account, user_id)))


def update(db: Database, account: Account, user_id: str, body: UserUpdate) -> UserOut:
    require_owner(account)
    name, profile = _clean(body)
    with db.write() as conn:
        accounts.refresh(conn, account)
        row = _require(conn, account, user_id)
        if name != row["name"]:
            if not _user(row)["can_rename"]:
                raise AppError(409, "USER_IN_USE", "Người này đã có trong bill hoặc dữ liệu mẫu nên không đổi được tên.", "name")
        _check_unique(conn, account.session_id, name, profile, user_id)
        if body.balance is not None:
            # Có giao dịch sau khi form được mở thì không ghi đè số dư mới.
            if body.expected_balance != row["balance"]:
                raise AppError(409, "BALANCE_CHANGED", "Số dư vừa thay đổi do có giao dịch. Mở lại người dùng này rồi sửa.", "balance")
            users.set_balance(conn, user_id, body.balance)
        users.update(conn, user_id, name, profile)
        if name != row["name"] and row["role"] == "payer":
            users.release_shares(conn, user_id)
            bills.claim_shares(conn, account.session_id, user_id, name)
        accounts.audit(conn, account, "user_updated", user_id=user_id, balance_changed=body.balance is not None)
        return UserOut(**_user(_require(conn, account, user_id)))


def delete(db: Database, account: Account, user_id: str) -> None:
    require_owner(account)
    with db.write() as conn:
        accounts.refresh(conn, account)
        if not _user(_require(conn, account, user_id))["can_delete"]:
            raise AppError(409, "USER_IN_USE", "Không xóa được Owner, Lan hoặc người đã có bill hay giao dịch.")
        users.release_shares(conn, user_id)  # chỉ còn phần trong bill mẫu
        users.delete(conn, user_id)
        accounts.audit(conn, account, "user_deleted", user_id=user_id)


def fill_samples(db: Database, account: Account) -> SamplesOut:
    """Thêm người mẫu còn thiếu, điền ô trống của người trùng tên và của người chưa từng được sửa.

    Không đổi số dư hay dữ liệu đã nhập. Người khác tên mẫu mà đã được sửa thì giữ nguyên.
    """
    require_owner(account)
    created = updated = 0
    with db.write() as conn:
        accounts.refresh(conn, account)
        for name, phone, email, bank_name, bank_account, balance, note in SAMPLES:
            sample = {"phone": phone, "email": email, "bank_name": bank_name, "bank_account": bank_account, "note": note, "extra": "[]"}
            existing = accounts.by_name(conn, account.session_id, name)
            row = _require(conn, account, existing.id) if existing else None
            user_id = row["id"] if row else ""
            # Bỏ thông tin mà người khác đang dùng.
            if _phone_taken(conn, account.session_id, sample, user_id):
                sample["phone"] = ""
            if _bank_taken(conn, account.session_id, sample, user_id):
                sample["bank_name"] = sample["bank_account"] = ""
            if not row:
                _insert(conn, account.session_id, name, sample, balance)
                created += 1
                continue
            profile = {column: row[column] or sample[column] for column in users.PROFILE}
            if profile != {column: row[column] for column in users.PROFILE}:
                users.update(conn, user_id, row["name"], profile)
                updated += 1
        sample_names = {name_key(sample[0]) for sample in SAMPLES}
        number = 100
        for row in users.list_all(conn, account.session_id):
            if row["managed"] or row["name_key"] in sample_names:
                continue
            while True:
                number += 1
                fake = {
                    "phone": f"0900{number:06d}", "email": f"user{number}@example.com",
                    "bank_name": SAMPLES[number % len(SAMPLES)][3], "bank_account": f"DEMO{number:06d}",
                    "note": "Dữ liệu mẫu", "extra": row["extra"],
                }
                if not _phone_taken(conn, account.session_id, fake, row["id"]) and not _bank_taken(conn, account.session_id, fake, row["id"]):
                    break
            users.update(conn, row["id"], row["name"], fake)
            updated += 1
        accounts.audit(conn, account, "samples_filled", created=created, updated=updated)
    return SamplesOut(created=created, updated=updated)


def banks(account: Account) -> BanksOut:
    """Các ngân hàng app nhận ra, dùng để gợi ý và tạo QR."""
    require_owner(account)
    return BanksOut(banks=list(vietqr.BANKS.values()))


def make_qr(db: Database, account: Account, user_id: str, body: UserQrIn) -> UserQrOut:
    """Tạo QR từ thông tin đã lưu. Không ghi gì vào database."""
    require_owner(account)
    with db.read() as conn:
        row = _require(conn, account, user_id)
    if not row["bank_account"]:
        raise AppError(422, "BANK_REQUIRED", "Lưu ngân hàng và số tài khoản trước khi tạo QR.", "bankAccount")
    bank_bin = vietqr.find_bin(row["bank_name"])
    if not bank_bin:
        raise AppError(422, "BANK_UNSUPPORTED", "Chọn một ngân hàng trong danh sách gợi ý để tạo QR.", "bankName")
    memo = vietqr.clean_memo(body.memo)
    return UserQrOut(
        payload=vietqr.build(bank_bin, row["bank_account"], body.amount, memo), bank_name=vietqr.BANKS[bank_bin],
        account_number=row["bank_account"], amount=body.amount, memo=memo,
        is_sample=row["bank_account"].upper().startswith("DEMO"),
    )
