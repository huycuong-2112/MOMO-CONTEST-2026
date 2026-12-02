"""Vẽ các hình kiến trúc và pipeline cho README theo kiểu hình trong bài báo.

Chạy từ gốc repo:
    python3 docs/figures/make_figures.py      # tạo docs/figures/svg/*.svg
    node docs/figures/render.mjs              # xuất docs/images/fig-*.png
    node docs/figures/showcase.mjs            # ghép banner và storyboard từ ảnh chụp app
"""
from html import escape
from pathlib import Path

OUT = Path(__file__).parent / "svg"

INK, MUTED, LINE = "#1d1d1f", "#5f5f66", "#3a3a40"
STYLE = {  # loại khối: (nền, viền, nhãn, màu nhãn)
    "llm": ("#fcecf4", "#a50064", "MÔ HÌNH AI", "#a50064"),
    "code": ("#f4f5f7", "#3a3a40", "CODE XÁC ĐỊNH", "#3a3a40"),
    "human": ("#fff6e5", "#b25e00", "NGƯỜI DÙNG", "#9a5200"),
    "data": ("#eef5ff", "#1f5fae", "DỮ LIỆU", "#1f5fae"),
}
REJECT = "#b42318"


class Fig:
    def __init__(self, width, height):
        self.w, self.h, self.parts = width, height, []

    def add(self, text):
        self.parts.append(text)

    def text(self, x, y, value, size=14, weight=400, fill=INK, anchor="start", italic=False, spacing=0):
        style = ' font-style="italic"' if italic else ""
        track = f' letter-spacing="{spacing}"' if spacing else ""
        self.add(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" fill="{fill}" '
                 f'text-anchor="{anchor}"{style}{track}>{escape(value)}</text>')

    def box(self, x, y, w, h, kind, title, lines=(), number=None):
        fill, stroke, tag, tag_fill = STYLE[kind]
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="7" fill="{fill}" stroke="{stroke}" stroke-width="1.4"/>')
        left = x + 14
        if number is not None:
            self.add(f'<circle cx="{x + 25}" cy="{y + 25}" r="12" fill="{stroke}"/>')
            self.text(x + 25, y + 30, str(number), 13, 700, "#fff", "middle")
            left = x + 45
        self.text(left, y + 30, title, 16, 700)
        self.text(x + 14, y + 54, tag, 10.5, 700, tag_fill, spacing=0.8)
        for i, line in enumerate(lines):
            self.text(x + 14, y + 78 + i * 20, line, 13.5, 400, MUTED)

    def cylinder(self, x, y, w, h, title, lines=()):
        fill, stroke, tag, tag_fill = STYLE["data"]
        ry = 10
        self.add(f'<path d="M{x},{y + ry} a{w / 2},{ry} 0 0,0 {w},0 v{h - 2 * ry} a{w / 2},{ry} 0 0,1 {-w},0 z" '
                 f'fill="{fill}" stroke="{stroke}" stroke-width="1.4"/>')
        self.add(f'<ellipse cx="{x + w / 2}" cy="{y + ry}" rx="{w / 2}" ry="{ry}" fill="{fill}" stroke="{stroke}" stroke-width="1.4"/>')
        self.text(x + w / 2, y + 44, title, 16, 700, anchor="middle")
        self.text(x + w / 2, y + 64, tag, 10.5, 700, tag_fill, "middle", spacing=0.8)
        for i, line in enumerate(lines):
            self.text(x + w / 2, y + 86 + i * 19, line, 13.5, 400, MUTED, "middle")

    def group(self, x, y, w, h, label, right=False):
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="none" stroke="#9a9aa3" '
                 f'stroke-width="1.2" stroke-dasharray="6 5"/>')
        width = len(label) * 8.6 + 16
        left = x + w - 14 - width if right else x + 14
        self.add(f'<rect x="{left}" y="{y - 11}" width="{width}" height="22" fill="#fff"/>')
        self.text(left + 8, y + 5, label.upper(), 12, 700, MUTED, spacing=1)

    def arrow(self, points, label=None, at=None, dashed=False, color=LINE, label_anchor="middle"):
        d = "M" + " L".join(f"{px},{py}" for px, py in points)
        dash = ' stroke-dasharray="5 4"' if dashed else ""
        marker = "reject" if color == REJECT else "arrow"
        self.add(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="1.5"{dash} marker-end="url(#{marker})"/>')
        if label:
            lx, ly = at or points[len(points) // 2]
            width = len(label) * 6.9 + 12
            bx = {"middle": lx - width / 2, "start": lx - 6, "end": lx - width + 6}[label_anchor]
            self.add(f'<rect x="{bx}" y="{ly - 13}" width="{width}" height="19" rx="3" fill="#fff"/>')
            self.text(lx, ly + 1, label, 12.5, 500, color if color == REJECT else MUTED, label_anchor, italic=True)

    def stop(self, x, y, text):
        """Điểm dừng: không tạo giao dịch."""
        width = len(text) * 7.7 + 36
        self.add(f'<rect x="{x - width / 2}" y="{y - 14}" width="{width}" height="28" rx="14" fill="#fff" '
                 f'stroke="{REJECT}" stroke-width="1.3"/>')
        self.text(x - width / 2 + 14, y + 5, "✕", 13, 700, REJECT)
        self.text(x - width / 2 + 28, y + 5, text, 12.5, 500, REJECT)

    def legend(self, x, y, kinds, stops=True):
        for kind in kinds:
            fill, stroke, tag, _ = STYLE[kind]
            self.add(f'<rect x="{x}" y="{y - 11}" width="22" height="14" rx="3" fill="{fill}" stroke="{stroke}" stroke-width="1.3"/>')
            label = {"llm": "Mô hình AI (Groq)", "code": "Code xác định", "human": "Người dùng quyết định",
                     "data": "Dữ liệu"}[kind]
            self.text(x + 30, y + 1, label, 13, 500, MUTED)
            x += 50 + len(label) * 7.4
        if stops:
            self.add(f'<path d="M{x},{y - 4} h26" stroke="{REJECT}" stroke-width="1.5" stroke-dasharray="5 4"/>')
            self.text(x + 34, y + 1, "Nhánh dừng hoặc dự phòng, không có hành động nào được thực hiện", 13, 500, MUTED)

    def save(self, name):
        head = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" viewBox="0 0 {self.w} {self.h}" '
                'font-family="Inter Variable, Inter, Noto Sans, DejaVu Sans, sans-serif">'
                '<defs>'
                f'<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" fill="{LINE}"/></marker>'
                f'<marker id="reject" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" fill="{REJECT}"/></marker>'
                '</defs>'
                f'<rect width="{self.w}" height="{self.h}" fill="#ffffff"/>')
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / f"{name}.svg").write_text(head + "".join(self.parts) + "</svg>\n", encoding="utf-8")


# Pipeline hai hàng, mỗi hàng 4 bước.
BW, BH, GAP = 254, 160, 66
W = 2 * 34 + 4 * BW + 3 * GAP
X = [34 + i * (BW + GAP) for i in range(4)]
ROW1, ROW2 = 96, 96 + BH + 118


def pipeline(name, steps, stops, extra=None):
    fig = Fig(W, ROW2 + BH + 128)
    for i, (kind, title, lines) in enumerate(steps):
        row, col = divmod(i, 4)
        fig.box(X[col], (ROW1, ROW2)[row], BW, BH, kind, title, lines, i + 1)
    for i in range(len(steps) - 1):
        row, col = divmod(i, 4)
        y = (ROW1, ROW2)[row] + BH / 2
        if col < 3:
            fig.arrow([(X[col] + BW, y), (X[col + 1] - 3, y)])
    mid = ROW1 + BH + 59  # đường nối từ cuối hàng 1 về đầu hàng 2
    fig.arrow([(X[3] + BW / 2, ROW1 + BH), (X[3] + BW / 2, mid), (X[0] + BW / 2, mid), (X[0] + BW / 2, ROW2 - 3)])
    for step, text, label in stops:
        row, col = divmod(step - 1, 4)
        cx = X[col] + BW / 2 + 60
        if row == 0:
            fig.arrow([(cx, ROW1), (cx, 50)], label, (cx + 8, 76), dashed=True, color=REJECT, label_anchor="start")
            fig.stop(cx, 34, text)
        else:
            fig.arrow([(cx, ROW2 + BH), (cx, ROW2 + BH + 44)], label, (cx + 8, ROW2 + BH + 22), dashed=True,
                      color=REJECT, label_anchor="start")
            fig.stop(cx, ROW2 + BH + 60, text)
    if extra:
        extra(fig)
    fig.legend(34, ROW2 + BH + 112, ["human", "llm", "code"])
    fig.save(name)


pipeline("fig-qr-transfer", [
    ("human", "Yêu cầu", ["Nhắn hoặc nói:", "“Trả tiền QR trên màn hình”", "Mỗi lệnh mới đều quét lại"]),
    ("llm", "Hiểu ý định", ["gpt-oss-120b, JSON strict", "→ muốn chuyển? số tiền?", "Không đồng ý Groq: bộ luật"]),
    ("code", "Quét màn hình", ["jsQR đọc ảnh đang hiển thị", "Bỏ khay Agent khỏi ảnh", "Ảnh không rời trình duyệt"]),
    ("human", "Chọn mã QR", ["Luôn phải bấm chọn,", "kể cả khi chỉ có một mã", ""]),
    ("code", "Kiểm tra chính sách", ["Người nhận đã khai báo", "Số tiền nói = số trong QR", "Đủ số dư · không tự trả"]),
    ("human", "Thẻ xác nhận", ["Người nhận, phần đang trả,", "số tiền, nội dung", "Bấm Xác nhận hoặc Hủy"]),
    ("code", "Ghi sổ mô phỏng", ["Prepare → confirm, idempotent", "Gửi lại không trừ hai lần", "Cập nhật bill và số dư"]),
    ("code", "Biên lai, thông báo", ["Biên lai trong khay chat", "Người nhận có thông báo", "Bill tự đánh dấu đã trả"]),
], [
    (2, "Trả lời, không chuyển", "không muốn chuyển"),
    (3, "Nhắc mở màn hình có mã", "không thấy mã"),
    (5, "Giải thích lý do", "vi phạm"),
    (6, "Không chuyển", "Hủy"),
])

pipeline("fig-bill-split", [
    ("human", "Câu nói", ["“Tạo bill ăn tối 360k", "chia đều tôi, Lan và Hùng”", "Gõ hoặc nói, không cần form"]),
    ("llm", "Tách cấu trúc", ["Tên bill, tổng tiền, người trả", "Phần cố định, “còn lại của tôi”,", "“không có tôi”"]),
    ("code", "Kiểm tra và chia", ["Các phần cộng đúng tổng", "Chủ bill có phần mặc định", "Tên chỉ lấy từ câu nói"]),
    ("human", "Bản nháp", ["Xem phần của từng người", "Xác nhận · Sửa · Hủy", "Chưa xác nhận thì chưa lưu"]),
    ("code", "Tạo bill", ["Link bill", "VietQR riêng cho mỗi phần", "Người tạo là người nhận tiền"]),
    ("human", "Chia sẻ", ["Mở Tin nhắn, chọn người", "Link điền sẵn, tự bấm gửi", ""]),
    ("human", "Người trả chọn phần", ["Ghi nợ: gắn phần với", "tài khoản, chủ bill nhắc trả", "Hoặc trả ngay"]),
    ("code", "Thanh toán", ["Theo pipeline Hình 1", "Bill tự cập nhật đã trả", ""]),
], [
    (3, "Hỏi lại phần còn thiếu", "thiếu, không khớp"),
    (4, "Không tạo bill", "Hủy"),
    (7, "Báo phần đã có người nhận", "đã có người ghi nợ"),
])

pipeline("fig-grounded-qa", [
    ("human", "Câu hỏi", ["“So sánh khoản cần trả", "tháng 11 với tháng 12”", ""]),
    ("code", "Chuẩn hóa thời gian", ["“tháng 12” → 01/12–31/12/2026", "Giờ Việt Nam, tuần từ thứ Hai", "Mốc không rõ thì hỏi lại"]),
    ("llm", "Gọi tool", ["get_data: nguồn, thời gian,", "người, tên bill, thứ tự", "Không có tham số tài khoản"]),
    ("code", "Đọc dữ liệu", ["Tài khoản lấy từ token máy", "Chỉ phần của chủ máy", "Tối đa 6 truy vấn mỗi lần"]),
    ("code", "Tính toán", ["Tổng, chênh lệch do code tính", "AI không tự cộng trừ", ""]),
    ("llm", "Viết câu trả lời", ["Tiếng Việt tự nhiên", "Chỉ dùng số liệu vừa đọc", "Tối đa 3 lượt gọi, 12 giây"]),
    ("code", "Kiểm chứng", ["Số tiền, ngày, tên, số lượng", "phải có trong dữ liệu", "Cấm link, cấm bịa thao tác"]),
    ("human", "Hiển thị", ["Câu trả lời + nhãn Groq viết", "Nút “Xem số liệu từ app”", "để tự đối chiếu"]),
], [
    (2, "Hỏi lại mốc thời gian", "không rõ"),
    (3, "Dùng bộ luật", "không đồng ý / lỗi"),
    (7, "Dùng câu do code viết", "không đạt"),
])


def architecture():
    """Bố cục dọc để hình hẹp, chữ vẫn đọc được khi GitHub thu nhỏ."""
    fig = Fig(1048, 984)
    x1, x2, x3, w, h = 44, 394, 744, 260, 134
    rb, s1, s2, ex = 72, 300, 488, 748  # hàng: trình duyệt, máy chủ 1, máy chủ 2, dịch vụ ngoài
    fig.group(24, 40, 1000, 196, "Trình duyệt")
    fig.group(24, 268, 1000, 388, "Máy chủ Pay Agent · FastAPI", right=True)
    fig.group(24, 716, 1000, 196, "Dịch vụ ngoài · chỉ khi người dùng đồng ý")

    fig.box(x1, rb, w, h, "human", "Giao diện React", ["Nhiều điện thoại demo,", "mỗi máy một người dùng"])
    fig.box(x2, rb, w, h, "code", "Đọc QR (jsQR)", ["Đọc ảnh đang hiển thị", "ngay trong trình duyệt"])
    fig.box(x3, rb, w, h, "human", "Đồng ý gửi dữ liệu", ["chữ · dữ liệu ví · giọng nói", "Mặc định: chỉ dùng bộ luật"])

    fig.box(x1, s1, w, h, "code", "REST API /api/v1", ["Token phiên xác định", "tài khoản của từng máy"])
    fig.box(x2, s1, w, h, "code", "Nghiệp vụ", ["Bill, ghi nợ, giao dịch,", "tin nhắn, thông báo"])
    fig.cylinder(x3 + 50, s1, w - 100, h, "SQLite", ["WAL, 11 migration", "tách theo phiên"])
    fig.box(x1, s2, w, h, "code", "Bộ luật tiếng Việt", ["Hiểu câu không dấu, viết tắt", "Thời gian: periods.py"])
    fig.box(x2, s2, w, h, "llm", "Agent điều phối", ["Tool calling, tối đa 3 lượt", "Hết giờ hoặc lỗi: bộ luật"])
    fig.box(x3, s2, w, h, "code", "Kiểm tra câu trả lời", ["reply_check: chặn số tiền,", "ngày, tên không có thật"])

    fig.box(x2, ex, w, h, "llm", "Groq", ["openai/gpt-oss-120b", "JSON strict, tools"])
    fig.box(x3, ex, w, h, "llm", "Groq Whisper", ["whisper-large-v3", "giọng nói → chữ"])

    mid = lambda x: x + w / 2
    # Trong trình duyệt
    fig.arrow([(x1 + w, rb + 67), (x2 - 3, rb + 67)], "ảnh", (x1 + w + 45, rb + 53))
    # Trình duyệt → API
    fig.arrow([(mid(x1) - 40, rb + h), (mid(x1) - 40, s1 - 3)], "JSON", (mid(x1) - 50, 252), label_anchor="end")
    fig.add(f'<path d="M{mid(x3)},{rb + h} V252 H{mid(x2)}" fill="none" stroke="{LINE}" stroke-width="1.5"/>')
    fig.arrow([(mid(x2), rb + h), (mid(x2), 252), (mid(x1) + 40, 252), (mid(x1) + 40, s1 - 3)])
    # Máy chủ
    fig.arrow([(x1 + w, s1 + 67), (x2 - 3, s1 + 67)])
    fig.arrow([(x2 + w, s1 + 67), (x3 + 47, s1 + 67)], "đọc, ghi", (x2 + w + 70, s1 + 53))
    fig.arrow([(mid(x1), s1 + h), (mid(x1), s1 + h + 27), (mid(x2) - 40, s1 + h + 27), (mid(x2) - 40, s2 - 3)])
    fig.arrow([(mid(x2) + 40, s2), (mid(x2) + 40, s1 + h + 3)], "chỉ đọc", (mid(x2) + 50, s1 + h + 27), label_anchor="start")
    fig.arrow([(x2, s2 + 67), (x1 + w + 3, s2 + 67)], "dự phòng", (x1 + w + 45, s2 + 53))
    fig.arrow([(x2 + w, s2 + 67), (x3 - 3, s2 + 67)], "kiểm tra", (x2 + w + 45, s2 + 53))
    # Ra ngoài
    fig.arrow([(mid(x2), s2 + h), (mid(x2), ex - 3)], "chữ, dữ liệu", (mid(x2) + 10, 686), label_anchor="start")
    fig.arrow([(x2 + w - 30, s2 + h), (x2 + w - 30, 674), (mid(x3), 674), (mid(x3), ex - 3)], "giọng nói", (mid(x3) - 12, 698),
              label_anchor="end")
    fig.legend(34, 952, ["human", "llm", "code", "data"], stops=False)
    fig.save("fig-system-architecture")


architecture()
print("Đã tạo", ", ".join(sorted(p.name for p in OUT.glob("*.svg"))))
