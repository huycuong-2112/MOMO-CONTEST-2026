# Chuyển khoản từ QR trên màn hình

Luồng đề xuất cho demo tích hợp. Payer đang xem mã QR trên điện thoại mô phỏng, mở Pay Agent, nói hoặc nhập yêu cầu và duyệt giao dịch ngay trong chat. Mọi giao dịch trong luồng này dùng ví mô phỏng.

LLM diễn giải yêu cầu và trích thông tin người dùng đã nói. Ứng dụng điều phối các bước chụp màn hình, đọc mã và kiểm tra giao dịch. Backend lấy danh tính từ phiên, xác minh dữ liệu và lưu kết quả khi người dùng duyệt. [Tham khảo kiến trúc workflow](https://www.anthropic.com/research/building-effective-agents)

## Luồng xử lý

| Bước | Thành phần | Hành vi |
| --- | --- | --- |
| 1. Hiểu yêu cầu | Speech-to-text và LLM | Hiện bản chép lời trong ô chat. Khi người dùng gửi, backend đưa văn bản cùng prompt hệ thống vào LLM. Kết quả có cấu trúc gồm hành động, nguồn QR, tên người nhận được nhắc, số tiền và nội dung nếu có. Câu *“Chuyển theo QR trên màn hình”* đủ để bắt đầu đọc mã. Nếu hành động mơ hồ, Agent hỏi làm rõ. |
| 2. Chụp và giải mã | Frontend và trình đọc QR | Chụp vùng hiển thị của đúng điện thoại demo đã gửi lệnh, gắn với yêu cầu đó. Dùng trình đọc QR để giải mã. Frontend có thể gửi dữ liệu đã đọc cho backend, nơi kiểm tra định dạng và tham chiếu bằng dữ liệu demo. Nếu có nhiều mã, cho người dùng chọn. |
| 3. Xác minh và đối chiếu | Backend | Tra mã tài khoản người nhận từ dữ liệu QR. Xác định ví gửi từ phiên Payer. Đối chiếu tên, số tiền và nội dung nếu người dùng đã nói. Với bill, lấy số tiền và mã đối soát từ phần tiền đã lưu. QR thiếu số tiền thì dùng số tiền rõ ràng người dùng đã cung cấp hoặc hỏi bổ sung. |
| 4. Chuẩn bị bản nháp | Backend qua `prepare_transfer` | Khi thông tin hợp lệ, kiểm tra số dư khả dụng và tạo draft gắn với tài khoản gửi. Pop-up hiện người nhận, tài khoản nhận, số tiền, nội dung và nút **Xác nhận**. Số dư và lịch sử giữ nguyên ở bước này. |
| 5. Duyệt và ghi giao dịch | Giao diện và backend qua `confirm_transfer` | Nút **Xác nhận** gửi mã draft. Backend lấy dữ liệu từ draft đã lưu, kiểm tra chủ draft, trạng thái và số dư hiện tại. Ghi giao dịch mô phỏng và cập nhật hai ví trong cùng một lần ghi. Trả biên lai có mã giao dịch và thời điểm. Lịch sử chuyển đi và tiền vào dùng cùng mã. |

Tên thao tác là đề xuất cho tích hợp. Luồng Agent dừng tại thẻ nháp và bước xác nhận được kích hoạt bằng thao tác của người dùng trên giao diện. Với thanh toán liên kết bill, backend đối chiếu mã thanh toán, người nhận và số tiền để cập nhật đúng phần phải trả.

## Nhánh lỗi và thử lại

| Tình huống | Cách xử lý |
| --- | --- |
| Màn hình không có mã hoặc mã không hợp lệ | Báo đúng lỗi trong chat và cho mở hoặc chọn QR khác. |
| QR trỏ tới tài khoản chưa có trong demo | Báo chưa tìm thấy tài khoản nhận và hướng dẫn dùng QR của tài khoản đã tạo. Dừng trước khi tạo draft. |
| Dịch vụ xác minh tài khoản tạm lỗi | Báo chưa kiểm tra được tài khoản và cho thử lại bước xác minh. |
| Người dùng nói khác người nhận hoặc số tiền ghi trên mã | Hiện thông tin đang lệch để người dùng sửa câu lệnh hoặc đổi QR. Ví dụ bill ghi **85.000 ₫** còn câu nói là **100.000 ₫**. Mã đối soát của bill luôn lấy từ dữ liệu đã lưu. |
| Thiếu số dư lúc chuẩn bị hoặc lúc duyệt | Hiện lý do và dừng giao dịch. Backend kiểm tra lại lúc duyệt vì số dư có thể đã thay đổi khi draft đang mở. |
| Bấm duyệt lại hoặc mất phản hồi sau khi gửi | Tra kết quả bằng cùng mã draft. Nếu giao dịch đã ghi, trả cùng biên lai và mã giao dịch. Hai ví chỉ thay đổi một lần sau các lần gửi lặp. Nếu kết quả chưa rõ, chat hiển thị đang kiểm tra. |

## Tiến trình trong chat

**Đang chụp màn hình** → **Đang kiểm tra mã QR** → **Đang kiểm tra người nhận và số dư** → **Chờ bạn xác nhận** → **Đã chuyển · Mô phỏng**

Chat và cột tiến trình nhận trạng thái từ bước thực tế, gắn theo lượt thử, điện thoại và yêu cầu. Chỉ đánh dấu hoàn tất sau khi bước tương ứng trả thành công. Khi lỗi, giữ pop-up trên màn hình đang thao tác để người dùng sửa hoặc thử lại từ bước gặp lỗi.

## Hiện trạng frontend

Frontend hiện giải mã ảnh QR có sẵn từ giao diện và hiển thị thẻ xác nhận mô phỏng. Chụp vùng màn hình theo yêu cầu, phân tích bằng LLM, xác thực ví, lưu draft và ghi hai chiều vào lịch sử là các phần cần tích hợp. [Mã đọc QR](../frontend/src/lib/qr.ts) · [Tiêu chí nghiệm thu QR](ACCEPTANCE-CRITERIA.md#2-chuyển-tiền-bằng-qr-trên-màn-hình)
