"""Đọc khoảng thời gian trong câu hỏi. Hôm nay trong test là thứ Ba, 01/12/2026."""
from datetime import datetime

import pytest

from src.services.periods import EVERYTHING, VIETNAM, UnclearPeriod, parse


def at(text):
    return int(datetime.fromisoformat(text).replace(tzinfo=VIETNAM).timestamp() * 1000)


NOW = at("2026-12-01T20:30")


def read(text, now=NOW):
    span = parse(text, now)
    return None if span is None else (str(span.first), str(span.end))


@pytest.mark.parametrize(("texts", "first", "end"), [
    # Ba câu thật từng bị bỏ bộ lọc.
    (["Thống kê tất cả ở tháng 12", "Thống kê tháng 12/2026", "thong ke thang 12", "thống kê thang 12", "tháng mười hai", "tháng chạp",
      "thống kê theo tháng 12", "tháng này", "tháng này (tháng 12)", "trong tháng mình chuyển bao nhiêu"], "2026-12-01", "2027-01-01"),
    (["Thống kê tất cả nợ tháng 11", "tháng trước", "11-2026", "tháng mười một", "tháng 11 năm nay"], "2026-11-01", "2026-12-01"),
    (["tháng 11 năm ngoái", "tháng 11 năm 2025"], "2025-11-01", "2025-12-01"),
    (["tháng năm", "tháng 5"], "2026-05-01", "2026-06-01"),
    (["20/11/2026", "ngày 20/11", "ngày 20 tháng 11", "ngay 20 thang 11"], "2026-11-20", "2026-11-21"),
    (["hôm qua", "hom qua", "1 ngày trước"], "2026-11-30", "2026-12-01"), (["hôm nay", "bữa nay"], "2026-12-01", "2026-12-02"),
    (["các tuần trước"], "0001-01-01", "2026-11-30"), (["các quý trước"], "0001-01-01", "2026-10-01"), (["những năm trước"], "0001-01-01", "2026-01-01"),
    (["Thống kê các tháng trước đây nữa.", "các tháng trước", "tất cả các tháng trước", "những tháng cũ", "cac thang truoc day"], "0001-01-01", "2026-12-01"),
    (["tuần này"], "2026-11-30", "2026-12-07"), (["tuần trước", "tuần vừa rồi"], "2026-11-23", "2026-11-30"),
    (["quý 4", "quý iv", "quý này"], "2026-10-01", "2027-01-01"), (["quý 3 năm 2025"], "2025-07-01", "2025-10-01"),
    (["năm nay", "năm 2026"], "2026-01-01", "2027-01-01"), (["năm ngoái"], "2025-01-01", "2026-01-01"),
    (["7 ngày qua", "trong 7 ngày", "1 tuần gần đây"], "2026-11-25", "2026-12-02"), (["3 tháng gần đây"], "2026-09-02", "2026-12-02"),
    (["từ tháng 10 đến tháng 12", "tháng 10 - tháng 12"], "2026-10-01", "2027-01-01"),
    (["từ 10/11 đến 20/11", "từ ngày 10/11/2026 tới hết ngày 20/11/2026"], "2026-11-10", "2026-11-21"),
    (["từ tháng 11 đến nay", "từ tháng 11"], "2026-11-01", "2026-12-02"),
    (["từ tháng 12 đến tháng 11/2026"], "2025-12-01", "2026-12-01"),
    # Ngày cuối chưa tới thì vẫn là năm nay, không lùi cả khoảng về năm trước.
    (["từ 1/12 đến 10/12", "từ ngày 1/12/2026 đến 10/12"], "2026-12-01", "2026-12-11"),
    (["từ tháng 11/2025 đến tháng 2"], "2025-11-01", "2026-03-01"), (["từ tháng 1 đến tháng 3/2025"], "2025-01-01", "2025-04-01"),
])
def test_clear_periods(texts, first, end):
    assert {text: read(text) for text in texts} == dict.fromkeys(texts, (first, end))


@pytest.mark.parametrize("text", [
    "đầu tháng 12", "cuối tuần", "trừ tháng 11", "không phải tháng 11", "trước tháng 11", "đến tháng 11", "tháng 13", "tháng 0",
    "ngày 31/2/2026", "quý 5", "ngày 20", "năm 26", "tháng 10, 11", "tháng 10 và 11", "từ tháng 10 đến 12", "tháng 11 và tháng 12",
    "so sánh tháng 11 với tháng 12", "từ tháng 12/2026 đến tháng 11/2026", "từ tháng 11 đến tháng 2", "2 tháng trước", "theo từng tháng", "mấy ngày nay", "mấy tháng trước", "vài tháng trước đây", "hơn 30 ngày",
    "tháng sau", "tháng nào nợ nhiều nhất", "0 ngày qua", "dạo này",
])
def test_unclear_periods_are_never_ignored(text):
    with pytest.raises(UnclearPeriod):
        parse(text, NOW)


@pytest.mark.parametrize("text", [
    "Thống kê", "Ai nợ tôi?", "Lan nợ tui bao ngày rồi", "Lan nợ 2 tháng rồi", "Lan nợ mấy tháng rồi", "nợ từ bao giờ", "nợ từ ngày nào",
    "Tuấn nợ tôi", "Nam nợ tôi", "2/3 người đã trả", "chia 50.000 cho năm người", "giao dịch gần đây", "5 giao dịch gần nhất",
    "chuyển 1.250.000", "ai nợ từ 50k",
])
def test_other_numbers_and_names_are_not_periods(text):
    assert parse(text, NOW) is None


def test_all_time_is_explicit():
    assert all(parse(text, NOW) is EVERYTHING for text in ("thống kê từ trước đến nay", "mọi thời gian"))


def test_periods_cross_new_year_and_use_vietnam_time():
    january = at("2027-01-01T00:30")  # ở giờ UTC vẫn là 31/12/2026
    assert read("tháng này", january) == ("2027-01-01", "2027-02-01")
    assert read("tháng 12", january) == read("tháng trước", january) == ("2026-12-01", "2027-01-01")
    assert read("quý trước", january) == ("2026-10-01", "2027-01-01")
    assert read("hôm qua", january) == ("2026-12-31", "2027-01-01")
    december = parse("tháng 12", NOW)
    assert [december.contains(at(text)) for text in (
        "2026-11-30T23:59:59", "2026-12-01T00:00", "2026-12-31T23:59:59", "2027-01-01T00:00")] == [False, True, True, False]
