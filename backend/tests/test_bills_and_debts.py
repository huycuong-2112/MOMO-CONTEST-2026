import pytest
from conftest import dinner

from src.db import Database
from src.services.splitting import allocate, split_evenly


def test_sample_bill_matches_contract(payer):
    assert payer.get("/bills/ca-phe").json() == {
        "id": "ca-phe", "title": "Cà phê", "owner": "Linh", "note": "Chia đều cho ba người", "total": 255000,
        "people": [
            {"id": "lan", "name": "Lan", "amount": 85000, "paid": False, "reminders": 3, "linked": True},
            {"id": "linh", "name": "Linh", "amount": 85000, "paid": True, "reminders": 0},
            {"id": "minh", "name": "Minh", "amount": 85000, "paid": False, "reminders": 0},
        ],
        "myRole": "payer",
    }


# ---- Ghi nợ
def test_saving_a_debt_twice_keeps_the_same_card(payer):
    first = payer.put("/me/debts/ca-phe/lan")
    again = payer.put("/me/debts/ca-phe/lan")
    assert (first.status_code, again.status_code) == (201, 200)
    assert first.json() == again.json()
    card = first.json()
    assert isinstance(card.pop("savedAt"), int)
    assert card == {"id": "ca-phe:lan", "billId": "ca-phe", "personId": "lan", "title": "Cà phê",
                    "recipient": "Linh", "amount": 85000, "reminders": 3}
    assert [debt["id"] for debt in payer.get("/me/debts").json()].count("ca-phe:lan") == 1


@pytest.mark.parametrize(("path", "status", "code"), [
    ("ca-phe/minh", 409, "SHARE_ALREADY_CLAIMED"),
    ("khong-co/lan", 404, "BILL_NOT_FOUND"),
    ("ca-phe/khong-co", 404, "SHARE_NOT_FOUND"),
])
def test_debt_errors(payer, path, status, code):
    response = payer.put("/me/debts/" + path)
    assert (response.status_code, response.json()["code"]) == (status, code)
    assert len(payer.get("/me/debts").json()) == 2


def test_only_people_in_a_bill_have_its_debts(owner):
    assert owner.get("/me/debts").json() == []
    assert owner.put("/me/debts/phim/lan").json()["code"] == "SHARE_NOT_ALLOWED"
    assert "myRole" not in owner.get("/bills/ca-phe").json()


def test_same_person_is_owner_of_one_bill_and_payer_of_another(owner, payer):
    def bill(phone, name, other, key):
        people = [{"id": "a", "name": name, "amount": 1000, "paid": True}, {"id": "b", "name": other, "amount": 1000}]
        return phone.create_bill(dinner(owner=name, total=2000, people=people), key=key).json()["bill"]["id"]

    by_mai, by_lan = bill(owner, "Mai", "Lan", "key-mai-12345"), bill(payer, "Lan", "Mai", "key-lan-12345")
    roles = [[phone.get(f"/bills/{bill_id}").json().get("myRole") for bill_id in (by_mai, by_lan)] for phone in (owner, payer)]
    assert roles == [["owner", None], [None, "owner"]]  # chưa ghi nợ hay trả thì chưa gắn với ai
    assert owner.put(f"/me/debts/{by_lan}/b").status_code == payer.put(f"/me/debts/{by_mai}/b").status_code == 201
    roles = [[phone.get(f"/bills/{bill_id}").json()["myRole"] for bill_id in (by_mai, by_lan)] for phone in (owner, payer)]
    assert roles == [["owner", "payer"], ["payer", "owner"]]
    assert owner.post(f"/bills/{by_lan}/shares/b/reminders").json()["code"] == "BILL_NOT_ALLOWED"
    assert payer.post(f"/bills/{by_lan}/shares/b/reminders").status_code == 200


def test_paid_share_cannot_be_saved(owner):
    bill = owner.create_bill(dinner()).json()["bill"]
    response = owner.put(f"/me/debts/{bill['id']}/mai")
    assert (response.status_code, response.json()["code"]) == (409, "SHARE_CLOSED")


def test_debt_sorting(payer):
    payer.put("/me/debts/ca-phe/lan")

    def order(sort):
        return [debt["billId"] for debt in payer.get(f"/me/debts?sort={sort}").json()]

    assert order("recent") == ["ca-phe", "phim", "taxi"]
    assert order("oldest") == ["taxi", "phim", "ca-phe"]
    assert order("amount") == ["phim", "ca-phe", "taxi"]
    assert order("reminders") == ["ca-phe", "phim", "taxi"]
    response = payer.get("/me/debts?sort=sai")
    assert (response.status_code, response.json()["code"]) == (400, "INVALID_SORT")


def test_sort_ties_use_newer_then_id(payer, settings):
    with Database(settings.db_path).write() as conn:
        conn.execute("UPDATE shares SET amount = 60000, reminders = 0")
    for sort in ("amount", "reminders"):
        assert [debt["billId"] for debt in payer.get(f"/me/debts?sort={sort}").json()] == ["phim", "taxi"]
    with Database(settings.db_path).write() as conn:
        conn.execute("UPDATE debts SET saved_at = 1")
    for sort in ("recent", "oldest", "amount", "reminders"):
        assert [debt["billId"] for debt in payer.get(f"/me/debts?sort={sort}").json()] == ["phim", "taxi"]


# ---- Chia tiền
def test_allocation_always_matches_total():
    assert split_evenly(100, 3) == [34, 33, 33]
    assert allocate(60_000, [1, 2]) == [20_000, 40_000]
    assert allocate(100, [1, 2, 3]) == [17, 33, 50]
    for total in (1, 7, 99_999, 360_001):
        for weights in ([1], [1, 1, 1], [2, 1, 5], [3, 0, 7]):
            assert sum(allocate(total, weights)) == total
    for total, weights in ((10, []), (10, [0]), (10, [1, -1]), (-1, [1])):
        with pytest.raises(ValueError):
            allocate(total, weights)


def test_split_endpoint(owner):
    assert owner.post("/bills/split", {"total": 100, "people": ["A", "B", "C"]}).json() == {"amounts": [34, 33, 33]}
    response = owner.post("/bills/split", {"total": 0, "people": ["A"]})
    assert (response.status_code, response.json()["code"], response.json()["field"]) == (422, "VALIDATION_ERROR", "total")


# ---- Tạo bill
def test_create_bill_returns_link_and_payment_data(owner, payer):
    response = owner.create_bill(dinner(myRole="payer", occurredAt="29/11/2026 · 19:30"))
    assert response.status_code == 201
    result = response.json()
    bill = result["bill"]
    assert bill["myRole"] == "owner"  # theo token, không theo dữ liệu gửi lên
    assert bill["occurredAt"] == "29/11/2026 · 19:30"
    assert sum(person["amount"] for person in bill["people"]) == bill["total"] == 360_000
    assert result["link"] == f"/?bill={bill['id']}" == owner.get(f"/bills/{bill['id']}/link").json()["link"]
    assert set(result["payments"]) == {"lan", "minh"}
    assert result["payments"]["lan"] == {"to": "Mai", "amount": 120_000, "memo": "Ăn tối", "ref": f"{bill['id']}:lan"}
    assert [person.get("linked") for person in bill["people"]] == [True, None, None]  # mới biết chắc người tạo bill
    assert payer.get(f"/bills/{bill['id']}").json() == {key: value for key, value in bill.items() if key != "myRole"}
    assert payer.put(f"/me/debts/{bill['id']}/lan").status_code == 201
    assert payer.get(f"/bills/{bill['id']}").json()["myRole"] == "payer"
    assert owner.wallet()["incoming"] == 240_000
    assert [item["id"] for item in owner.get("/me/bills").json()] == [bill["id"]]
    assert payer.get("/me/bills").json() == []


def test_create_bill_is_idempotent(owner, payer):
    first, again = owner.create_bill(dinner()), owner.create_bill(dinner())
    assert (first.status_code, again.status_code) == (201, 200)
    assert first.json() == again.json()
    changed = owner.create_bill(dinner(title="Ăn trưa"))
    assert (changed.status_code, changed.json()["code"]) == (409, "IDEMPOTENCY_CONFLICT")
    assert len(owner.get("/me/bills").json()) == 1
    # Key thuộc riêng từng tài khoản.
    assert payer.create_bill(dinner(owner="Lan")).status_code == 201
    assert owner.create_bill(dinner(), key="key-87654321").status_code == 201


def _people(*changes):
    people = dinner()["people"]
    for index, change in changes:
        people[index] = {**people[index], **change}
    return people


@pytest.mark.parametrize(("changes", "field"), [
    ({"title": "  "}, "title"),
    ({"owner": ""}, "owner"),
    ({"total": 0}, "total"),
    ({"total": 365_000}, "people"),
    ({"people": dinner()["people"][:1]}, "people"),
    ({"people": _people((1, {"id": "mai"}))}, "people"),
    ({"people": _people((1, {"id": "a:b"}))}, "people"),
    ({"people": _people((1, {"name": " "}))}, "people.1.name"),
    ({"people": _people((1, {"amount": 0}), (2, {"amount": 240_000}))}, "people.1.amount"),
])
def test_invalid_bill_points_to_field(owner, changes, field):
    response = owner.create_bill(dinner(**changes))
    assert response.status_code == 422
    assert response.json()["field"] == field
    assert response.json()["message"] == "Kiểm tra tên, người chia và tổng các phần tiền trước khi tạo bill."
    assert owner.get("/me/bills").json() == []


def test_money_must_be_an_integer_and_key_is_required(owner):
    assert owner.create_bill(dinner(total=360_000.5)).json()["field"] == "total"
    assert owner.create_bill(dinner(total="360000")).json()["code"] == "VALIDATION_ERROR"
    assert owner.post("/bills", dinner()).json()["code"] == "VALIDATION_ERROR"


# ---- Nhắc trả
def test_reminder_updates_both_phones(owner, payer):
    bill = owner.create_bill(dinner()).json()["bill"]
    payer.put(f"/me/debts/{bill['id']}/lan")
    reminded = owner.post(f"/bills/{bill['id']}/shares/lan/reminders").json()
    assert reminded["people"][1]["reminders"] == 1
    debt = next(item for item in payer.get("/me/debts").json() if item["billId"] == bill["id"])
    assert debt["reminders"] == 1


def test_only_creator_can_remind_or_get_link_and_only_open_shares(owner, payer):
    bill = owner.create_bill(dinner()).json()["bill"]
    assert payer.post(f"/bills/{bill['id']}/shares/lan/reminders").status_code == 403
    assert payer.get(f"/bills/{bill['id']}/link").status_code == 403
    assert owner.post("/bills/ca-phe/shares/lan/reminders").status_code == 403
    assert owner.post(f"/bills/{bill['id']}/shares/mai/reminders").json()["code"] == "SHARE_CLOSED"
    assert owner.get(f"/bills/{bill['id']}").json()["people"][0]["reminders"] == 0
