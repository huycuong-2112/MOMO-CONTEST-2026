from conftest import dinner, open_phones
from test_users import by_name, edit, profile


def test_accounts_include_every_user_without_fixed_role(client, owner, payer):
    owner.control.post("/users", profile("Cường"))
    cuong = owner.open("Cường")
    people = [{"id": "a", "name": "Cường", "amount": 1000, "paid": True}, {"id": "b", "name": "Mai", "amount": 1000}]
    cuong.create_bill(dinner(owner="Cường", total=2000, people=people))
    rows = owner.control.get("/demo/accounts").json()
    assert [(row["name"], row["unread"]) for row in rows] == [("Mai", 0), ("Lan", 0), ("Cường", 0)]
    assert all("role" not in row for row in rows)
    for phone in (owner, payer, cuong):
        assert phone.get("/demo/accounts").json()["code"] == "SESSION_TOKEN_REQUIRED"
    other, _ = open_phones(client)
    assert len(other.control.get("/demo/accounts").json()) == 2


def test_each_phone_gets_exactly_its_own_created_profile(client, owner):
    extra = [{"label": "Lớp", "value": "A1"}]
    owner.control.post("/users", profile("Cường", extra=extra))
    assert owner.open("Cường").get("/me/profile").json() == {
        **profile("Cường"), "extra": extra, "balance": 2_000_000}
    edit(owner, by_name(owner, "Mai"), note="Của Mai")
    assert owner.get("/me/profile").json()["note"] == "Của Mai"
    assert owner.open("Lan").get("/me/profile").json()["note"] == ""
    assert client.get("/api/v1/me/profile").status_code == 401


def test_another_user_cannot_be_named_as_bill_owner(owner):
    owner.control.post("/users", {"name": "Nguyên", "balance": 0})
    people = [{"id": "a", "name": "Nguyên", "amount": 1000}, {"id": "b", "name": "Cường", "amount": 1000}]
    draft = dinner(owner="nguyên", total=2000, people=people)
    response = owner.create_bill(draft)
    assert (response.status_code, response.json()["code"], response.json()["field"]) == (422, "OWNER_MISMATCH", "owner")
    assert by_name(owner, "Cường") is None  # lỗi thì không tạo thêm người
    bill = owner.create_bill({**draft, "owner": "Mai"}).json()["bill"]
    assert by_name(owner, "Nguyên")["payable"] == 0
    nguyen = owner.open("Nguyên")
    assert nguyen.put(f"/me/debts/{bill['id']}/a").status_code == 201
    assert by_name(owner, "Nguyên")["payable"] == 1000
    assert nguyen.create_bill({**draft, "owner": "Nguyên"}).status_code == 201


def test_voice_draft_always_includes_the_current_user_as_owner(owner):
    def split(text, bill_owner="Mai"):
        draft = owner.post("/agent/split", {"text": text, "owner": bill_owner}).json()
        return draft["owner"], [person["name"] for person in draft["people"] if not person["paid"]]

    text = "Đi ăn 240 nghìn, chia đều Nguyên và Cường"
    assert split(text) == ("Mai", ["Nguyên", "Cường"])
    assert split(text, "Nguyên") == ("Nguyên", ["Cường"])  # tên khác do chính người tạo bill đặt
    assert split(text, "Mai Anh") == ("Mai Anh", ["Nguyên", "Cường"])
    for word in ("tôi", "Mình"):
        assert split(f"Đi ăn 240 nghìn, chia đều {word} và Cường") == ("Mai", ["Cường"])
    draft = owner.post("/agent/split", {"text": text, "owner": "Mai"}).json()
    assert [(person["name"], person["amount"], person["paid"]) for person in draft["people"]] == [
        ("Mai", 80_000, True), ("Nguyên", 80_000, False), ("Cường", 80_000, False)]
    again = owner.post("/agent/split", {"text": "Đi ăn 240 nghìn, chia đều tôi, Mai và Cường", "owner": "Mai"})
    assert again.json()["code"] == "INTENT_UNCLEAR"
    owner.control.post("/users", {"name": "Nguyên", "balance": 0})
    assert split(text) == ("Mai", ["Nguyên", "Cường"])
    assert split(text, "Nguyên") == ("Mai", ["Nguyên", "Cường"])
    assert split("Đi ăn 240 nghìn, chia đều Nguyên và Mai", "Nguyên") == ("Mai", ["Nguyên"])
