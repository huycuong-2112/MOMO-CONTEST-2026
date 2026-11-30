from conftest import Phone, dinner, open_phones
from test_users import by_name, edit, profile


def open_user(owner, name):
    user = by_name(owner, name)
    return Phone(owner.client, owner.post(f"/demo/payers/{user['id']}/tokens").json()["token"])


def test_accounts_include_every_user_and_owner_unread(client, owner, payer):
    owner.post("/users", profile("Cường"))
    cuong = open_user(owner, "Cường")
    people = [{"id": "a", "name": "Cường", "amount": 1000, "paid": True}, {"id": "b", "name": "Mai", "amount": 1000}]
    cuong.create_bill(dinner(owner="Cường", total=2000, people=people))
    rows = owner.get("/demo/accounts").json()
    assert [(row["name"], row["role"], row["unread"]) for row in rows] == [
        ("Mai", "owner", 1), ("Lan", "payer", 0), ("Cường", "payer", 0)]
    assert [row["name"] for row in owner.get("/demo/payers").json()] == ["Lan", "Cường"]
    assert payer.get("/demo/accounts").json()["code"] == "OWNER_REQUIRED"
    other, _ = open_phones(client)
    assert len(other.get("/demo/accounts").json()) == 2


def test_each_phone_gets_exactly_its_own_created_profile(client, owner):
    extra = [{"label": "Lớp", "value": "A1"}]
    owner.post("/users", profile("Cường", extra=extra))
    assert open_user(owner, "Cường").get("/me/profile").json() == {
        **profile("Cường"), "extra": extra, "role": "payer", "balance": 2_000_000}
    edit(owner, by_name(owner, "Mai"), note="Của Mai")
    assert owner.get("/me/profile").json()["note"] == "Của Mai"
    assert open_user(owner, "Lan").get("/me/profile").json()["note"] == ""
    assert client.get("/api/v1/me/profile").status_code == 401


def test_another_user_cannot_be_named_as_bill_owner(owner):
    owner.post("/users", {"name": "Nguyên", "balance": 0})
    people = [{"id": "a", "name": "Nguyên", "amount": 1000}, {"id": "b", "name": "Cường", "amount": 1000}]
    draft = dinner(owner="nguyên", total=2000, people=people)
    response = owner.create_bill(draft)
    assert (response.status_code, response.json()["code"], response.json()["field"]) == (422, "OWNER_MISMATCH", "owner")
    assert by_name(owner, "Cường") is None  # lỗi thì không tạo thêm người
    bill = owner.create_bill({**draft, "owner": "Mai"}).json()["bill"]
    assert by_name(owner, "Nguyên")["payable"] == 1000
    nguyen = open_user(owner, "Nguyên")
    assert nguyen.get("/me/notifications").json()[0]["billId"] == bill["id"]
    assert nguyen.create_bill({**draft, "owner": "Nguyên"}).status_code == 201


def test_voice_draft_keeps_current_user_as_owner_when_first_name_is_another_user(owner):
    def split(text, bill_owner="Mai"):
        draft = owner.post("/agent/split", {"text": text, "owner": bill_owner}).json()
        return draft["owner"], [person["name"] for person in draft["people"] if not person["paid"]]

    text = "Đi ăn 240 nghìn, chia đều Nguyên và Cường"
    assert split(text) == ("Nguyên", ["Cường"])  # Nguyên chưa phải người dùng nên là tên khác của chủ bill
    owner.post("/users", {"name": "Nguyên", "balance": 0})
    assert split(text) == ("Mai", ["Nguyên", "Cường"])
    assert split(text, "Nguyên") == ("Mai", ["Nguyên", "Cường"])
    assert split("Đi ăn 240 nghìn, chia đều Nguyên và Mai", "Nguyên") == ("Mai", ["Nguyên"])
