# Gắn API AI

Pay Agent chạy được ngay với bộ luật trong `backend/src/ai/providers/rules.py`. Có thể bật **Groq** hoặc gắn API khác của nhóm.

## Dùng Groq

1. Tạo API key tại [Groq Console](https://console.groq.com/keys). Không gửi key qua chat và không đưa key lên Git.
2. Trong thư mục `backend`, cài thư viện: `python -m pip install -r requirements.txt` (dùng Python trong `.venv`).
3. Chạy `python -m src.ai.setup_groq` rồi dán key. Key không hiện ra màn hình và chỉ được lưu trong `backend/.env`. Trên Linux và macOS, chỉ chủ máy đọc được file này. Lệnh sẽ gọi thử Groq bằng sáu câu giả. Muốn thử lại với key đã lưu, chạy lại lệnh rồi bấm Enter.
4. Khởi động lại backend và tải lại trang. Khi gửi câu đầu tiên, chọn **Đồng ý dùng Groq**.

Mặc định dùng `openai/gpt-oss-120b`. Có thể đặt `AGENT_MODEL=openai/gpt-oss-20b` để chạy nhanh và rẻ hơn. Code dùng [Structured Outputs](https://console.groq.com/docs/structured-outputs) ở chế độ strict, hiện chỉ hai model này hỗ trợ. Xem [lịch ngừng model](https://console.groq.com/docs/deprecations) trước khi đổi. Địa chỉ Groq được cố định trong code để key không bị gửi nhầm sang nơi khác, nên `AGENT_API_URL` không có tác dụng với Groq.

Để tắt Groq, đặt `AGENT_PROVIDER=rules` rồi khởi động lại backend. Nếu key bị lộ, xóa key trong Groq Console rồi chạy lại lệnh ở bước 3 với key mới.

## Gắn API khác

1. Nếu chưa có `backend/.env`, sao chép `backend/.env.example` thành file này. Đặt `AGENT_PROVIDER=external` rồi điền `AGENT_API_URL`, `AGENT_API_KEY` và `AGENT_MODEL`. Git đã bỏ qua `.env`.
2. Viết hàm `_complete(system_prompt, text, history)` trong `external.py`. Hàm gửi các nội dung này tới API (`history` chỉ có khi trò chuyện) và trả về **dict** lấy từ JSON mà mô hình sinh ra. Cấu hình có sẵn trong `self.settings`:
   - `agent_api_url`, `agent_api_key`, `agent_model`
   - `agent_timeout`: dùng làm timeout cho request
3. Có thể dùng `httpx` đã có sẵn. Nếu cần thêm thư viện, ghi vào `backend/requirements.txt`.
4. Chạy test backend rồi khởi động lại server.
5. Thử một câu và xem trường `provider` trong phản hồi của `/agent/split`, `/agent/messages` hoặc `/payments/prepare`. `groq` là Groq, `external` là API của nhóm, `rules` là bộ luật. `GET /api/v1/health` chỉ cho biết provider **được chọn**, không kiểm tra API có gọi được hay không.

## Ba việc AI làm

| Hàm | Prompt | AI trả về | Backend quyết định |
| --- | --- | --- | --- |
| `parse_payment` | `payment.v1.md` | Có muốn chuyển không, số tiền nghe được | Kiểm tra câu từ chối, QR, số tiền và số dư |
| `parse_split` | `split.v2.md` | Tên bill, thành viên, khoản chi và hệ số | Kiểm tra tên, số tiền rồi tính phần từng người |
| `parse_question` | `chat.v2.md` | Loại câu hỏi, và câu trả lời nếu chỉ là trò chuyện | Câu về ví hoặc link do code trả lời. Câu trò chuyện phải qua kiểm tra |

### Trò chuyện

- Mọi khay Pay Agent đều trò chuyện được. Ở màn có QR, **AI hiểu yêu cầu trước** qua `/agent/messages`: `read_qr` thì app quét màn hình, `transfer` thì app sang bước kiểm tra giao dịch, các loại khác thì trả lời. `transfer` không tạo thẻ. Bước chuẩn bị vẫn gọi `parse_payment` và kiểm tra lại câu từ chối, số tiền. Lỗi khác như sai số tiền vẫn hiện bình thường.
- **AI chỉ hiểu câu quét, không nhìn màn hình.** Khi chưa đồng ý dùng AI hoặc AI lỗi, `_asks_to_scan` và `_asks_to_pay` trong `rules.py` nhận ra một số mẫu câu. Bấm nút **Quét mã QR trên màn hình** thì không cần AI vì yêu cầu đã rõ. `captureScreen` vẽ lại các ảnh đang hiện trong màn hình của máy, đúng vị trí và phần bị cắt, bỏ khay Agent ra. Trình duyệt đọc QR từ ảnh đó. Ảnh không được gửi đi hay lưu lại, backend chỉ nhận nội dung mã để kiểm tra. Đây là ảnh ghép từ các thẻ `<img>`, không phải ảnh chụp đầy đủ: không có chữ, và không thấy QR vẽ bằng canvas, SVG hay ảnh nền.
- Trong cuộc trò chuyện giữa hai người dùng, nội dung mã QR và tin nhắn không được gửi cho AI. AI chỉ nhận câu nhập trong khay Pay Agent. Khi Agent đã hỏi số tiền, câu trả lời có chữ số được ghép với lệnh trước rồi mới kiểm tra, để vẫn nhận ra câu từ chối.
- Cuộc trò chuyện chỉ nằm trong trình duyệt. Rời màn hình hoặc tải lại trang sẽ xóa cuộc trò chuyện. Khay ngoài màn có QR cũng xóa khi đóng.
- Frontend gửi lại tối đa 4 lượt trò chuyện gần nhất trong `history`. Chỉ gồm các lượt `kind: other` do đúng provider đang dùng trả lời. Các lượt về ví, link, hoặc dùng bộ luật không được gửi lại.
- `check_reply` từ chối câu trả lời có số tiền viết bằng chữ số mà người dùng chưa nói, câu khớp mẫu "đã làm thay", hoặc liên kết. Khi đó app dùng bộ luật. Đây là kiểm tra theo mẫu, không chặn được mọi thông tin sai (ví dụ số tiền viết bằng chữ), nên giao diện luôn ghi câu trả lời có thể chưa chính xác.
- Bộ luật không trò chuyện tự do được, chỉ gợi ý các câu hỏi về ví hoặc cách chuyển tiền.

Kiểu dữ liệu nằm trong `backend/src/ai/types.py`. JSON có trường lạ hoặc sai kiểu sẽ bị từ chối. Khi sửa cấu trúc, cập nhật cả kiểu dữ liệu, prompt và test. Với thay đổi lớn, tạo prompt phiên bản mới rồi đổi tên prompt trong `groq.py` và `external.py`. Với Groq, cập nhật cả JSON Schema trong `groq.py`.

## Khi API lỗi

API lỗi, quá thời gian, trả sai cấu trúc hoặc chưa được gắn thì Agent ghi cảnh báo và dùng bộ luật. Với câu chia tiền, kết quả có tên người không xuất hiện trong câu cũng bị từ chối. Riêng "tôi" được chấp nhận khi người nói nhắc tới mình hoặc câu có từ "với", ví dụ "chia đều với Lan". Nếu câu có số tiền viết bằng chữ số, tổng tiền hoặc tất cả các khoản phải khớp với các số đó.

Log chỉ ghi tên provider, tên hàm và loại lỗi (Groq có thêm mã HTTP, ví dụ `HTTP 401` là sai key). Không ghi thêm API key hoặc câu của người dùng.

`AGENT_TIMEOUT_SECONDS` tối đa là 12 giây vì frontend chờ 15 giây. Request tới API cũng cần có timeout, vì Agent không thể dừng một request đang chạy.

## An toàn và riêng tư

- API AI chỉ nhận prompt, câu của người dùng và các lượt trò chuyện nêu trên. Backend không gửi kèm token, số dư, danh sách nợ hay dữ liệu QR. Câu của người dùng vẫn có thể chứa tên và số tiền.
- Giao diện hỏi trước khi gửi câu đầu tiên. Lựa chọn áp dụng cho mọi máy demo trong cùng hồ sơ trình duyệt và đổi được ở nút **AI** đầu trang. Đổi provider thì app hỏi lại.
- Backend cũng kiểm tra. Request phải có header `X-AI-Consent` đúng tên provider đang chạy (`groq` hoặc `external`), nếu không thì chỉ dùng bộ luật.
- Mặc định Groq không lưu câu được gửi. Groq có thể tạm ghi lại tối đa 30 ngày, hoặc lâu hơn nếu luật yêu cầu, để xử lý sự cố hay điều tra lạm dụng. Có thể bật Zero Data Retention trong phần quản lý dữ liệu của Groq. Xem [chính sách dữ liệu](https://console.groq.com/docs/your-data).
- Mic dùng tính năng nhận giọng nói của trình duyệt, không phải Groq. Tùy trình duyệt, giọng nói có thể được gửi tới dịch vụ của hãng trình duyệt. Chỉ phần chữ do bạn gửi mới tới Groq.
- AI không tính tiền từng người, không xác nhận giao dịch và không thay đổi dữ liệu. Câu từ chối và số tiền lệch với QR luôn được code kiểm tra lại.
- Code chỉ đọc số tiền viết bằng **chữ số**. Nếu người dùng nói "tám mươi lăm nghìn" và trình duyệt ghi lại bằng chữ, code chỉ đối chiếu được khi AI trả về `amount`. Người dùng luôn xem số tiền trên thẻ trước khi xác nhận.

## Đánh giá

`evals/datasets/agent.v1.json` là bộ câu mẫu nhỏ. `backend/tests/test_agent.py` dùng bộ này để kiểm tra **bộ luật**. `test_groq.py` dùng phản hồi giả. Không test nào gọi API thật, chỉ lệnh `setup_groq` gọi Groq thật. Trước khi dùng API, hãy thêm câu thực tế và đo riêng kết quả của mô hình.
