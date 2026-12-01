"""Đọc khoảng thời gian trong câu hỏi, theo giờ Việt Nam. AI không tính ngày.

Không chắc người dùng muốn khoảng nào thì báo UnclearPeriod để hỏi lại. Không được bỏ bộ lọc rồi hiện mọi thời gian.
"""
import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

from ..textutil import fold, nfc

VIETNAM = timezone(timedelta(hours=7))
DAY = timedelta(days=1)
_MONTHS = {"một": 1, "giêng": 1, "hai": 2, "ba": 3, "bốn": 4, "tư": 4, "năm": 5, "sáu": 6, "bảy": 7, "tám": 8, "chín": 9,
           "mười": 10, "mười một": 11, "mười hai": 12, "chạp": 12}
_MONTH_NUMBER = {fold(word): number for word, number in _MONTHS.items()}
_ROMAN = {"i": 1, "ii": 2, "iii": 3, "iv": 4}


class UnclearPeriod(Exception):
    """Câu có nói tới thời gian nhưng chưa rõ khoảng nào."""


@dataclass(frozen=True)
class Span:
    first: date
    end: date  # ngày ngay sau ngày cuối
    label: str

    def contains(self, ms: int) -> bool:
        return self.first <= datetime.fromtimestamp(ms / 1000, VIETNAM).date() < self.end


EVERYTHING = Span(date.min, date.max, "")


@dataclass(frozen=True)
class _Found:
    start: int
    stop: int
    span: Span
    guessed_year: bool = False


def _rx(pattern: str) -> re.Pattern[str]:
    """Mỗi từ có dấu cũng nhận cách gõ không dấu, ví dụ "tháng" và "thang". "Tuấn" vẫn khác "tuần"."""
    either = re.sub(r"[^\W\d_]*[à-ỹđ][^\W\d_]*", lambda word: f"(?:{word[0]}|{fold(word[0])})", pattern)
    return re.compile(rf"(?<!\w)(?:{either})(?!\w)")


_WORD_MONTH = "mười\\s+một|mười\\s+hai|mười|một|hai|ba|bốn|tư|năm(?!\\s+(?:nay|ngoái|trước|\\d{4}))|sáu|bảy|tám|chín|giêng|chạp"
_YEAR = r"(?:(?:\s*,)?\s+năm\s+(?P<year>\d{4}|nay|ngoái|trước))?"
_UNIT = r"(?:ngày|tuần|tháng|quý|năm)"

_ALL_TIME = _rx(r"từ\s+trước\s+(?:đến|tới)\s+(?:nay|giờ)|mọi\s+thời\s+gian|toàn\s+bộ\s+thời\s+gian|tất\s+cả\s+các\s+(?:ngày|tuần|tháng|năm)(?!\s+(?:\d|trước|cũ))")
_VAGUE = (
    _rx(r"(?:đầu|giữa|cuối)\s+(?:tháng|tuần|quý|năm)"),
    _rx(rf"(?:theo|từng|mỗi|hàng|hằng|các|mấy|vài|những)\s+(?:từng\s+|các\s+)?{_UNIT}"
        rf"(?!\s+(?:\d|này|nay|trước|cũ|rồi|vừa|ngoái|{_WORD_MONTH}))"),
    _rx(rf"(?:mấy|vài)\s+{_UNIT}\s+(?:nay|trước|qua|vừa|gần)(?:\s+(?:qua|rồi|đây))?"),
    _rx(rf"(?:trước|sau|trừ|ngoài|không\s+phải|khác)\s+(?:cả\s+)?{_UNIT}\s+(?:\d{{1,4}}|này|nay|trước|{_WORD_MONTH})"),
    _rx(rf"(?:hơn|quá|trên|dưới|ít\s+nhất|gần)\s+\d+\s+{_UNIT}"),
    _rx(r"(?:cách\s+đây\s+)?\d+\s+(?:tuần|tháng|quý|năm)\s+trước|cách\s+đây\s+\d+\s+(?:tuần|tháng|quý|năm)"),
    _rx(r"ngày\s+mai|(?:tuần|tháng|quý|năm)\s+(?:sau|tới)|dạo\s+này|hôm\s+(?:nọ|trước)|hồi\s+(?:trước|đầu|giữa|cuối)"),
    _rx(r"(?:tuần|tháng|quý|năm)\s+nào.*nhất"),
)
_PATTERNS = (
    # "các tháng trước đây" là mọi tháng trước tháng này, không chỉ là tháng trước.
    ("before", _rx(r"(?:các|những|mọi)\s+(?P<unit>tuần|tháng|quý|năm)\s+(?:trước\s+đây|trước\s+đó|trước|cũ)")),
    ("date", _rx(r"(?:ngày\s+)?(?P<day>\d{1,2})[/.-](?P<month>\d{1,2})[/.-](?P<year>\d{4})")),
    ("date", _rx(rf"ngày\s+(?:mùng\s+)?(?P<day>\d{{1,2}})\s+tháng\s+(?P<month>\d{{1,2}}|{_WORD_MONTH}){_YEAR}")),
    ("month", _rx(r"(?:tháng\s+)?(?P<month>\d{1,2})\s?[/-]\s?(?P<year>\d{4})")),
    # Phân số như "2/3 người" không phải là ngày, nên ngày/tháng cần có từ đứng trước.
    ("date", _rx(r"(?:ngày|hôm|từ|đến|tới|vào|trong|hết)\s+(?P<day>\d{1,2})/(?P<month>\d{1,2})(?!\s?/)")),
    ("month", _rx(rf"tháng\s+(?P<month>\d{{1,2}}(?!\s?[/-]\s?\d)|{_WORD_MONTH}){_YEAR}")),
    ("quarter", _rx(rf"quý\s+(?P<quarter>\d|iv|iii|ii|i){_YEAR}")),
    ("ago", _rx(r"(?:cách\s+đây\s+(?P<before>\d{1,4})\s+ngày|(?P<count>\d{1,4})\s+ngày\s+trước)")),
    ("last", _rx(r"(?:trong\s+(?:vòng\s+)?)?(?P<count>\d{1,4})\s+(?P<unit>ngày|tuần|tháng|năm)\s+"
                 r"(?:qua|gần\s+đây|gần\s+nhất|vừa\s+qua|vừa\s+rồi|trở\s+lại(?:\s+đây)?)")),
    ("last", _rx(r"trong\s+(?:vòng\s+)?(?P<count>\d{1,4})\s+(?P<unit>ngày|tuần|tháng|năm)")),
    ("today", _rx(r"(?:hôm|bữa)\s+nay")), ("yesterday", _rx(r"(?:hôm|bữa)\s+qua")), ("before_yesterday", _rx(r"hôm\s+kia")),
    ("this_week", _rx(r"tuần\s+(?:này|nay)")), ("last_week", _rx(r"tuần\s+(?:trước|rồi|qua|vừa\s+(?:rồi|qua))")),
    ("this_month", _rx(r"tháng\s+(?:này|nay)")), ("last_month", _rx(r"tháng\s+(?:trước|rồi|qua|vừa\s+(?:rồi|qua))")),
    ("this_quarter", _rx(r"quý\s+(?:này|nay)")), ("last_quarter", _rx(r"quý\s+(?:trước|rồi|vừa\s+(?:rồi|qua))")),
    ("year", _rx(r"năm\s+(?P<year>\d{4}|nay|này|ngoái|trước|rồi)")),
    ("this_week", _rx(r"trong\s+tuần")), ("this_month", _rx(r"trong\s+tháng")),
)
# Phần thời gian chưa đọc được. Nếu bỏ qua thì câu trả lời sẽ tính sai khoảng.
_LEFT = _rx(rf"(?:ngày|tháng|quý)\s+\d{{1,4}}|\d{{1,2}}/\d{{4}}|\d{{1,2}}/\d{{1,2}}/\d{{2,4}}|(?:tuần|năm)\s+\d{{1,4}}"
            rf"|tháng\s+(?:{_WORD_MONTH})")
_AGE = _rx(r"(?:\d+|mấy|bao\s+nhiêu|nhiều|bao)")  # "nợ 2 tháng rồi" là hỏi đã bao lâu, không phải "tháng rồi"
_FROM = re.compile(r"(?<!\w)(?:kể\s+)?(?:từ|tu)\s+(?:(?:ngày|ngay|hôm|hom)\s+)?$")
_UNTIL = re.compile(r"(?<!\w)(?:đến|den|tới|toi)\s+(?:(?:hết|het)\s+)?(?:(?:ngày|ngay)\s+)?$")
_TO = re.compile(r"\s*(?:(?:cho\s+)?(?:đến|den|tới|toi)|[-–])\s*(?:(?:hết|het)\s+)?(?:(?:ngày|ngay)\s+)?")
_TO_NOW = re.compile(r"\s*(?:(?:cho\s+)?(?:đến|den|tới|toi)\s+(?:nay|giờ|gio|bây\s+giờ|hiện\s+tại)|trở\s+đi)(?!\w)")
_MORE = re.compile(r"\s*(?:,|và|va|hoặc|hoac|hay|[-–]|đến|den|tới|toi)\s*\d{1,2}(?!\d)(?!\s*(?:k|nghìn|ngàn|triệu|tr|đ|đồng|người|khoản|bill|giao)(?!\w))")


def _month(year: int, month: int) -> Span:
    first = date(year, month, 1)
    return Span(first, (first + 32 * DAY).replace(day=1), f"tháng {month:02}/{year}")


def _quarter(year: int, quarter: int) -> Span:
    if not 1 <= quarter <= 4:
        raise UnclearPeriod
    return Span(date(year, 3 * quarter - 2, 1), _month(year, 3 * quarter).end, f"quý {quarter}/{year}")


def _day(day: date) -> Span:
    return Span(day, day + DAY, f"ngày {day:%d/%m/%Y}")


def _between(first: date, end: date) -> Span:
    return Span(first, end, f"khoảng {first:%d/%m/%Y} đến {end - DAY:%d/%m/%Y}")


def _read(kind: str, match: re.Match[str], today: date) -> tuple[Span, bool]:
    """Trả (khoảng thời gian, năm có phải do code suy ra không)."""
    parts = {key: fold(value) for key, value in match.groupdict().items() if value}
    said_year = parts.get("year")
    year = None if said_year is None else int(said_year) if said_year.isdigit() else today.year - (said_year in ("ngoai", "truoc", "roi"))
    month = parts.get("month")
    if month:
        month = int(month) if month.isdigit() else _MONTH_NUMBER[" ".join(month.split())]
    this_month = _month(today.year, today.month)
    this_quarter = (today.month + 2) // 3
    monday = today - today.weekday() * DAY
    if kind == "date":
        span = _day(date(year or today.year, month, int(parts["day"])))
    elif kind == "month":
        span = _month(year or today.year, month)
    elif kind == "quarter":
        number = parts["quarter"]
        span = _quarter(year or today.year, _ROMAN.get(number) or int(number))
    elif kind == "before":
        unit = parts["unit"]
        end, name = {"tuan": (monday, f"tuần bắt đầu {monday:%d/%m/%Y}"), "thang": (this_month.first, this_month.label),
                     "quy": (_quarter(today.year, this_quarter).first, f"quý {this_quarter}/{today.year}"),
                     "nam": (date(today.year, 1, 1), f"năm {today.year}")}[unit]
        return Span(date.min, end, f"thời gian trước {name}"), False
    elif kind == "year":
        return Span(date(year, 1, 1), date(year + 1, 1, 1), f"năm {year}"), False
    elif kind == "ago":
        return _day(today - int(parts.get("count") or parts["before"]) * DAY), False
    elif kind == "last":
        count, unit = int(parts["count"]), parts["unit"]
        if not count:
            raise UnclearPeriod
        if unit in ("ngay", "tuan"):
            return _between(today - (count * (7 if unit == "tuan" else 1) - 1) * DAY, today + DAY), False
        months = today.year * 12 + today.month - 1 - count * (12 if unit == "nam" else 1)
        first = date(months // 12, months % 12 + 1, 1)
        last_day = (_month(first.year, first.month).end - DAY).day
        return _between(first.replace(day=min(today.day, last_day)) + DAY, today + DAY), False
    else:
        last = this_month.first - DAY
        return {
            "today": lambda: _day(today), "yesterday": lambda: _day(today - DAY), "before_yesterday": lambda: _day(today - 2 * DAY),
            "this_week": lambda: _between(monday, monday + 7 * DAY), "last_week": lambda: _between(monday - 7 * DAY, monday),
            "this_month": lambda: this_month, "last_month": lambda: _month(last.year, last.month),
            "this_quarter": lambda: _quarter(today.year, this_quarter),
            "last_quarter": lambda: _quarter(today.year, this_quarter - 1) if this_quarter > 1 else _quarter(today.year - 1, 4),
        }[kind](), False
    if year is None and span.first > today:
        # Không nói năm thì lấy lần gần nhất đã tới, ví dụ hỏi "tháng 12" vào tháng 1.
        return _move_year(span, kind, today.year - 1), True
    return span, year is None


def _move_year(span: Span, kind: str, year: int) -> Span:
    if kind == "date":
        return _day(span.first.replace(year=year))
    return _month(year, span.first.month) if kind == "month" else _quarter(year, (span.first.month + 2) // 3)


def parse(text: str, now_ms: int) -> Span | None:
    """Trả None nếu câu không nói tới khoảng thời gian, EVERYTHING nếu câu nói rõ mọi thời gian."""
    try:
        return _parse(" ".join(nfc(text).lower().split()), datetime.fromtimestamp(now_ms / 1000, VIETNAM).date())
    except (ValueError, OverflowError):  # ngày không có thật, như 31/2 hoặc tháng 13
        raise UnclearPeriod from None


def _parse(said: str, today: date) -> Span | None:
    if _ALL_TIME.search(said):
        return EVERYTHING
    if any(pattern.search(said) for pattern in _VAGUE):
        raise UnclearPeriod
    rest, kinds, found = said, {}, []
    for kind, pattern in _PATTERNS:
        for match in pattern.finditer(rest):
            before = said[:match.start()].rstrip()
            if kind in ("last_week", "last_month", "year") and any(hit.end() == len(before) for hit in _AGE.finditer(before)):
                continue
            # Từ như "từ" hay "đến" đứng trước ngày dùng để ghép khoảng, nên không tính vào ngày.
            start = match.start("day") if kind == "date" else match.start()
            span, guessed = _read(kind, match, today)
            item = _Found(start, match.end(), span, guessed)
            found.append(item)
            kinds[item] = kind
            rest = rest[:match.start()] + "·" * (match.end() - match.start()) + rest[match.end():]
    if _LEFT.search(rest):
        raise UnclearPeriod
    found.sort(key=lambda item: item.start)
    if len(found) == 2 and _TO.fullmatch(said[found[0].stop:found[1].start]):
        return _join(found[0], found[1], kinds)
    if len({(item.span.first, item.span.end) for item in found}) > 1:
        raise UnclearPeriod  # nhiều khoảng rời nhau, như "so sánh tháng 11 với tháng 12"
    if not found:
        return None
    item = found[0]
    before, after = said[:item.start], said[found[-1].stop:]
    if _FROM.search(before):
        if not _TO_NOW.match(after) and _TO.match(after) and _TO.match(after)[0].strip():
            raise UnclearPeriod
        if item.span.first > today:
            raise UnclearPeriod
        return _between(item.span.first, today + DAY)
    if _UNTIL.search(before) or _MORE.match(after):
        raise UnclearPeriod
    return item.span


def _join(first: _Found, last: _Found, kinds: dict[_Found, str]) -> Span:
    start, stop = first.span, last.span
    if first.guessed_year and last.guessed_year:
        # Hai đầu cùng năm, tính theo ngày bắt đầu đã tới. Hỏi "từ 1/12 đến 10/12" vào ngày 1/12 vẫn là năm nay.
        # Khoảng đi qua năm mới mà không nói năm, như "từ tháng 11 đến tháng 2", thì có thể là hai mùa khác nhau nên phải hỏi lại.
        stop = _move_year(stop, kinds[last], start.first.year)
    elif first.guessed_year:
        # "từ tháng 1 đến tháng 3/2025" đều thuộc năm 2025, còn "từ tháng 12 đến tháng 11/2026" bắt đầu từ năm 2025.
        start = _move_year(start, kinds[first], stop.first.year)
        if start.first >= stop.end:
            start = _move_year(start, kinds[first], stop.first.year - 1)
    elif last.guessed_year:
        stop = _move_year(stop, kinds[last], start.first.year)
        if start.first >= stop.end:
            stop = _move_year(stop, kinds[last], start.first.year + 1)
    if start.first >= stop.end:
        raise UnclearPeriod
    return _between(start.first, stop.end)
