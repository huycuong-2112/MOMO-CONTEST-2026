"""Câu trả lời cố định của Agent về cách dùng app. AI chỉ chọn chủ đề, không viết nội dung.

Khi đổi tên nút hoặc màn hình ở frontend, hãy sửa lại ở đây.
"""
from ..ai.types import Topic

ANSWERS: dict[Topic, str] = {
    Topic.GREETING: "Chào bạn! Mình trả lời được về khoản nợ, số dư, giao dịch, bill, tin nhắn, thông báo, hồ sơ của bạn và cách dùng app.",
    Topic.THANKS: "Không có gì. Cần gì bạn cứ hỏi tiếp nhé.",
    Topic.CANCELLED: "Được, mình không làm gì thêm. Câu này không tạo bill hay giao dịch nào.",
    Topic.FEATURES: "Bạn có thể hỏi ai còn nợ mình, mình nợ ai, từ ngày nào, số dư, giao dịch, tổng tiền vào và ra, tình trạng bill, "
                    "tin nhắn, thông báo hoặc hồ sơ của mình. "
                    "Bạn cũng có thể nhờ mình tạo bill, lấy link bill, hoặc đọc mã QR đang hiện để chuyển tiền.",
    Topic.SOURCE: "Số liệu lấy từ database của app, theo tài khoản đang dùng trên máy này. Phần hướng dẫn được viết sẵn trong app. "
                  "Nếu bạn đồng ý dùng Groq, app gửi các số liệu cần thiết cho Groq để viết câu trả lời, rồi đối chiếu lại. "
                  "Groq không truy cập được database và không xem được dữ liệu của người khác.",
    Topic.TRANSFER: "Mở ví Pay Agent rồi bấm Chuyển tiền, sau đó chọn Nhập tay hoặc Quét QR. "
                    "Kiểm tra thông tin rồi bấm xác nhận thì tiền mô phỏng mới được chuyển.",
    Topic.SCAN_QR: "Mở màn hình có mã QR, mở Pay Agent rồi nhắn \"Quét mã QR trên màn hình\" và bấm chọn mã. Nếu có ảnh QR, hãy mở ví Pay Agent rồi bấm Quét QR ở cuối màn hình.",
    Topic.RECEIVE: "Mở ví Pay Agent rồi bấm Nhận tiền để xem mã QR của bạn. "
                   "Nếu chưa có tài khoản ngân hàng, hãy bấm Người dùng ở đầu trang để thêm.",
    Topic.TOP_UP: "Mở ví Pay Agent rồi bấm Nạp tiền. Đây là tiền mô phỏng.",
    Topic.HISTORY: "Mở ví Pay Agent rồi bấm Lịch sử, chọn Từ lúc mở web hoặc Tất cả. Bạn cũng có thể hỏi mình \"Giao dịch gần đây\".",
    Topic.CREATE_BILL: "Nhắn cho mình tổng tiền, người trả và cách chia, ví dụ \"Ăn tối 360.000 đồng, chia đều Mai, Lan và Minh\". "
                       "Kiểm tra bản nháp rồi bấm Xác nhận tạo bill. Bạn cũng có thể bấm Tạo bill trong ví Pay Agent.",
    Topic.PAY_BILL: "Mở link bill trong Trình duyệt của máy rồi chọn phần của bạn, kể cả khi bill ghi tên khác. "
                    "Bấm Ghi nợ để nhận phần đó, tên trong bill sẽ đổi thành tên của bạn và khoản nợ nằm trong Cần trả. "
                    "Muốn trả ngay thì bấm Trả qua Pay Agent. Nếu bill ghi tên khác mà bạn chưa ghi nợ, đó là trả giúp.",
    Topic.REMIND: "Mở bill trong Cần thu rồi bấm Nhắc trả cạnh tên người cần nhắc. Nút này chỉ hiện khi phần chưa trả đã gắn với tài khoản, "
                  "thường là sau khi người đó bấm Ghi nợ.",
    Topic.MESSAGES: "Mở Tin nhắn, bấm dấu + rồi chọn người nhận. Bạn có thể kéo thả hoặc dán ảnh QR vào đoạn chat.",
    Topic.USERS: "Bấm Người dùng ở đầu trang để xem, thêm hoặc sửa người dùng. Bấm tên một người ở phía trên các máy để bật hoặc tắt máy của họ.",
    Topic.SAFETY: "Đừng đưa mật khẩu, PIN hay OTP cho ai. Nếu nghi bị lừa, hãy dừng lại và đừng bấm xác nhận. "
                  "Hãy gọi lại người gửi bằng số bạn đã biết. App này chỉ dùng tiền mô phỏng.",
    Topic.OTHER_ACCOUNT: "Mình chỉ xem được dữ liệu của người dùng máy này, không xem được dữ liệu riêng của người khác.",
    Topic.NO_DATA: "App không có thông tin này nên mình không trả lời được. Mình chỉ trả lời bằng dữ liệu có trong app.",
    Topic.OUT_OF_SCOPE: "Mình chỉ trả lời về dữ liệu trong ví và cách dùng app Pay Agent, nên không trả lời được câu này.",
    Topic.UNCLEAR: "Mình chưa hiểu ý bạn. Bạn có thể hỏi ai còn nợ mình, mình đang nợ ai, số dư, giao dịch gần đây, "
                   "hoặc nhờ mình tạo bill.",
}
