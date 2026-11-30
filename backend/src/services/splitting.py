"""Tính tiền từng người. AI chỉ đưa ra quy tắc chia, mọi phép tính nằm ở đây."""
from collections.abc import Sequence


def allocate(total: int, weights: Sequence[int]) -> list[int]:
    """Chia total theo hệ số nguyên. Phần lẻ chia theo số dư lớn nhất, bằng nhau thì người đứng trước nhận trước."""
    weight_sum = sum(weights)
    if total < 0 or weight_sum <= 0 or any(weight < 0 for weight in weights):
        raise ValueError("Tổng tiền hoặc hệ số chia không hợp lệ")
    amounts = [total * weight // weight_sum for weight in weights]
    order = sorted(range(len(weights)), key=lambda index: (-(total * weights[index] % weight_sum), index))
    for index in order[: total - sum(amounts)]:
        amounts[index] += 1
    return amounts


def split_evenly(total: int, count: int) -> list[int]:
    return allocate(total, [1] * count)


def split_item(total: int, parts: Sequence[tuple[int, int | None]]) -> list[int] | None:
    """Mỗi phần là (hệ số, số tiền đã nói rõ). Người chưa có số tiền chia phần còn lại. Không khớp tổng thì trả None."""
    rest = total - sum(fixed or 0 for _, fixed in parts)
    weights = [weight for weight, fixed in parts if fixed is None]
    if rest < len(weights) or (rest and not weights):
        return None
    shares = iter(allocate(rest, weights) if weights else [])
    return [next(shares) if fixed is None else fixed for _, fixed in parts]
