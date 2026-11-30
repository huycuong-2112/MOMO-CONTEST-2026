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
