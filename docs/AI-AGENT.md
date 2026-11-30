# Gắn API AI

Pay Agent chạy được ngay với bộ luật trong `backend/src/ai/providers/rules.py`. Để dùng mô hình của nhóm, gắn API vào `backend/src/ai/providers/external.py`.

## Các bước

1. Nếu chưa có `backend/.env`, sao chép `backend/.env.example` thành file này. Đặt `AGENT_PROVIDER=external` rồi điền `AGENT_API_URL`, `AGENT_API_KEY` và `AGENT_MODEL`. Git đã bỏ qua `.env`.
2. Viết hàm `_complete(system_prompt, text)` trong `external.py`. Hàm gửi hai nội dung này tới API và trả về **dict** lấy từ JSON mà mô hình sinh ra. Cấu hình có sẵn trong `self.settings`:
   - `agent_api_url`, `agent_api_key`, `agent_model`
   - `agent_timeout`: dùng làm timeout cho request
3. Nếu cần thêm thư viện gọi API, ghi vào `backend/requirements.txt`. Hiện `httpx` chỉ nằm trong `requirements-dev.txt`.
4. Chạy test backend rồi khởi động lại server.
5. Thử một câu và xem trường `provider` trong phản hồi của `/agent/split`, `/agent/messages` hoặc `/payments/prepare`. `external` là API của nhóm, `rules` là bộ luật. `GET /api/v1/health` chỉ cho biết provider **được chọn**, không kiểm tra API có gọi được hay không.

## Ba việc AI làm

| Hàm | Prompt | AI trả về | Backend quyết định |
| --- | --- | --- | --- |
| `parse_payment` | `payment.v1.md` | Có muốn chuyển không, số tiền nghe được | Kiểm tra câu từ chối, QR, số tiền và số dư |
| `parse_split` | `split.v1.md` | Tên bill, thành viên, khoản chi và hệ số | Kiểm tra tên, số tiền rồi tính phần từng người |
| `parse_question` | `question.v1.md` | Loại câu hỏi | Lấy số liệu và soạn câu trả lời |

Kiểu dữ liệu nằm trong `backend/src/ai/types.py`. JSON có trường lạ hoặc sai kiểu sẽ bị từ chối. Khi sửa cấu trúc, cập nhật cả kiểu dữ liệu, prompt và test. Với thay đổi lớn, tạo prompt phiên bản mới như `split.v2.md` rồi đổi tên prompt trong `external.py`.

## Khi API lỗi

API lỗi, quá thời gian, trả sai cấu trúc hoặc chưa được gắn thì Agent ghi cảnh báo và dùng bộ luật. Với câu chia tiền, kết quả có tên người không xuất hiện trong câu cũng bị từ chối. Nếu câu có số tiền viết bằng chữ số, tổng tiền hoặc tất cả các khoản phải khớp với các số đó.

Log chỉ ghi tên provider, tên hàm và loại lỗi. Không ghi thêm API key hoặc câu của người dùng.

`AGENT_TIMEOUT_SECONDS` tối đa là 12 giây vì frontend chờ 15 giây. Request tới API cũng cần có timeout, vì Agent không thể dừng một request đang chạy.

## An toàn và riêng tư

- API AI chỉ nhận prompt và câu của người dùng. Backend không gửi kèm token, số dư, danh sách nợ hay dữ liệu QR. Câu của người dùng vẫn có thể chứa tên và số tiền.
- Giao diện **chưa hỏi người dùng đồng ý** gửi câu tới bên thứ ba. Cần thống nhất việc này trước khi dùng API ngoài với dữ liệu thật.
- AI không tính tiền từng người, không xác nhận giao dịch và không thay đổi dữ liệu. Câu từ chối và số tiền lệch với QR luôn được code kiểm tra lại.
- Code chỉ đọc số tiền viết bằng **chữ số**. Nếu người dùng nói "tám mươi lăm nghìn" và trình duyệt ghi lại bằng chữ, code chỉ đối chiếu được khi AI trả về `amount`. Người dùng luôn xem số tiền trên thẻ trước khi xác nhận.

## Đánh giá

`evals/datasets/agent.v1.json` là bộ câu mẫu nhỏ. `backend/tests/test_agent.py` dùng bộ này để kiểm tra **bộ luật**, không gọi API thật. Trước khi dùng API, hãy thêm câu thực tế và đo riêng kết quả của mô hình.
