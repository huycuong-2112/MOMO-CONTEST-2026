# Gắn API AI

Trợ lý AI MoCare chạy được ngay với bộ luật trong `backend/src/ai/providers/rules.py`. Có thể bật **Groq** hoặc gắn API khác của nhóm.

## Dùng Groq

1. Tạo API key tại [Groq Console](https://console.groq.com/keys). Không gửi key qua chat và không đưa key lên Git.
2. Trong thư mục `backend`, cài thư viện: `python -m pip install -r requirements.txt` (dùng Python trong `.venv`).
3. Chạy `python -m src.ai.setup_groq` rồi dán key. Key không hiện ra màn hình và chỉ được lưu trong `backend/.env`. Trên Linux và macOS, chỉ chủ máy đọc được file này. Lệnh sẽ gọi thử Groq bằng 15 câu giả và một giây im lặng (để kiểm tra quyền dùng Whisper, chưa kiểm tra giọng thật). Muốn thử lại với key đã lưu, chạy lại lệnh rồi bấm Enter.
4. Khởi động lại backend và tải lại trang. App dùng Groq ngay, không hỏi lại.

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
| `parse_split` | `split.v5.md` | Tên bill, thành viên, khoản chi, hệ số và `without_me` | Kiểm tra tên, số tiền rồi tính phần từng người |
| Tool calling (chỉ Groq) | `tools.v1.md` | Tool cần gọi, rồi câu trả lời từ kết quả tool | Tài khoản, ngày, phép tính. Kiểm tra câu trả lời trước khi hiện |
| `parse_question` (dự phòng và khi chưa đồng ý gửi dữ liệu) | `chat.v7.md` | Loại câu hỏi, chủ đề và bộ lọc. **Không có trường nào để AI viết câu trả lời** | Lấy dữ liệu theo tài khoản của máy, kiểm tra bộ lọc và viết toàn bộ câu trả lời |

### Tạo bill trong chat

- Khi AI trả `create_bill`, frontend gọi `/agent/split` và hiện **bản nháp** trong khay. Bấm **Xác nhận tạo bill** thì bill mới được lưu. Có thể **Sửa chi tiết** hoặc **Hủy**. Mỗi bản nháp có một `Idempotency-Key`, nên xác nhận lại không tạo hai bill.
- AI chỉ điền `amount` cho người được nói rõ số tiền. Code tính phần còn lại theo hệ số. Các phần không khớp tổng thì app báo để kiểm tra lại.
- Khi câu có số tiền viết bằng chữ số, `check_split` từ chối phần tiền không có trong câu. Ngoại lệ là AI tính sẵn phần còn lại của đúng một người và code tính ra cùng kết quả. Tên kết thúc bằng số như "Cường 1" được che đi trước khi đọc số tiền.
- Nếu người khác có số tiền riêng mà câu không nói phần của chủ bill, app hỏi lại chứ không đoán.
- **Bill thu tiền một người:** chủ bill mặc định có phần chia. Nếu chỉ nêu một người trả, chủ bill không có phần. Khi câu có từ như "chia", "với" hoặc "còn lại" và không nói rõ ai chia, app hỏi lại.
- `without_me` là cách AI hiểu rằng người nói không chia. Khi có từ hai người trả, backend chỉ dùng kết quả này nếu câu có nhắc tới chủ bill. Nếu câu nói rõ "không có tôi" và chỉ có một khoản, code bỏ phần của chủ bill kể cả khi AI hiểu sai. Với nhiều khoản, câu đó có thể chỉ nói về một khoản nên cần cả AI và câu gốc khớp nhau.
- Thiếu thông tin thì app hỏi và ghép câu bổ sung ngay sau đó với yêu cầu trước. Câu nói rõ "tạo bill" được coi là yêu cầu mới. Tên người trả được giữ như AI đọc từ câu, không tìm trong database. Chỉ "tôi", "mình", "tớ" và tên của người dùng máy được đổi thành tên tài khoản của họ.
- Bộ luật chỉ tạo được bill chia đều hoặc bill thu tiền một người, không hiểu số tiền riêng và chưa hỗ trợ đầy đủ câu bổ sung.

### Tool calling với Groq

Dùng khi request có cả `X-AI-Consent: groq` và `X-AI-Data-Consent: groq`. Mã nguồn: `ai/tools.py` (tool và vòng lặp), `services/tool_answers.py` (lấy dữ liệu), `services/reply_check.py` (kiểm tra câu trả lời).

1. Lần gọi đầu bắt buộc chọn tool (`tool_choice: required`):
   - `get_data`: xem dữ liệu. `gpt-oss-120b` **không gọi được nhiều tool cùng lúc**, nên tool này nhận tối đa 6 truy vấn trong một lần.
   - `start_action`: mở luồng tạo bill, chuyển tiền, quét QR hoặc lấy link. App vẫn chờ người dùng chọn và xác nhận.
   - `show_help`: hiện câu viết sẵn trong `help_answers.py`.
2. Code chạy `get_data`, gửi kết quả cho Groq, rồi Groq viết câu trả lời hoặc xem thêm dữ liệu. Mỗi câu hỏi gọi Groq tối đa 3 lần trong luồng này, tổng thời gian tối đa 12 giây.
3. Câu trả lời không qua kiểm tra thì app hiện câu do code viết. Câu do Groq viết có nhãn và nút **Xem số liệu từ app** (`aiWritten`, `data`).

- **Tài khoản:** tool không có tham số tài khoản. Code luôn dùng tài khoản của token, nên Groq chọn sai cũng không đọc được dữ liệu riêng của người khác. Tên chưa xuất hiện trong cuộc trò chuyện hoặc dữ liệu vừa lấy không được dùng để lọc.
- **Thời gian:** Groq chép chữ như "tháng 12", `periods.py` đổi ra ngày. Nếu người dùng nói rõ một khoảng mà Groq bỏ sót, code tự thêm vào, trừ khi câu hỏi cả dữ liệu hiện tại. Chưa rõ thì hỏi lại, không hiện mọi thời gian.
- **Phép tính:** code tính sẵn tổng và chênh lệch trong `calculations`. Groq không được tự tính.
- **Kiểm tra câu trả lời:** số tiền, ngày, con số và tên người dùng phải có trong kết quả tool của lượt này. Số đếm, ngày và tên có thể lấy từ câu của người dùng, còn số tiền thì không. Câu có liên kết, nhận là đã làm thay hoặc tự chỉ chỗ bấm bị loại. Đây là kiểm tra theo mẫu, **không phát hiện được mọi lỗi ý nghĩa**, ví dụ hai số có thật bị gán nhầm cho nhau.
- **Lệnh giấu trong dữ liệu:** `start_action` chỉ được nhận ở lần gọi đầu, trước khi Groq đọc dữ liệu. Mọi chữ trong kết quả tool, như tin nhắn, đều là dữ liệu.
- **Khi lỗi:** chưa có dữ liệu thì dùng bộ luật. Nếu Groq báo lỗi 400 và còn đủ thời gian thì thử `parse_question` trước. Đã có dữ liệu thì code tự viết câu trả lời. Nhật ký chỉ ghi loại lỗi, không ghi dữ liệu.
- **Giới hạn của Groq** (xem ngày 01/12/2026, có thể thay đổi): tài liệu ghi 8.000 token và 30 lượt gọi mỗi phút cho `gpt-oss-120b`, tính chung cho cả tổ chức. Mỗi kết quả tool được cắt ở 4.000 ký tự. Xem [giới hạn](https://console.groq.com/docs/rate-limits) và [cách gọi tool](https://console.groq.com/docs/tool-use/local-tool-calling).

### Trò chuyện

Phần về `parse_question` và `has_period` bên dưới áp dụng khi người dùng chưa đồng ý gửi dữ liệu, với API AI của nhóm, và khi tool calling phải dùng cách dự phòng. Các phần khác áp dụng cho cả hai cách.


- Mọi khay MoCare đều trò chuyện được. Ở màn có QR, **AI hiểu yêu cầu trước** qua `/agent/messages`: `read_qr` thì app quét màn hình, `transfer` thì app kiểm tra câu từ chối, quét những gì đang hiện rồi **luôn chờ người dùng bấm chọn mã**, kể cả khi chỉ có một mã. Các loại khác thì trả lời. Không dùng mã đã khuất hoặc mã của lần quét trước khi có lệnh mới. Bấm vào mã thì app mới chuẩn bị giao dịch với câu lệnh đang chờ. Bước chuẩn bị vẫn gọi `parse_payment` và kiểm tra lại câu từ chối, số tiền. Khi không tạo được thẻ vì sai số tiền, người nhận không hợp lệ, tự trả cho mình hoặc phần đã trả, Agent giải thích ngay trong chat. Lỗi mạng và các lỗi khác vẫn báo đỏ để gửi lại.
- **AI chỉ hiểu câu quét, không nhìn màn hình.** Khi chưa đồng ý dùng AI hoặc AI lỗi, `_asks_to_scan` và `_asks_to_pay` trong `rules.py` nhận ra một số mẫu câu. Bấm nút **Quét mã QR trên màn hình** thì không cần AI vì yêu cầu đã rõ. `captureScreen` vẽ lại các ảnh đang hiện trong màn hình của máy, đúng vị trí và phần bị cắt, bỏ khay Agent ra. Trình duyệt đọc QR từ ảnh đó. Ảnh không được gửi đi hay lưu lại, backend chỉ nhận nội dung mã để kiểm tra. Đây là ảnh ghép từ các thẻ `<img>`, không phải ảnh chụp đầy đủ: không có chữ, và không thấy QR vẽ bằng canvas, SVG hay ảnh nền.
- Mã QR trong cuộc trò chuyện giữa hai người dùng không được gửi cho AI. Tin nhắn chỉ được gửi cho Groq khi người dùng đã đồng ý gửi dữ liệu và Groq cần xem tin nhắn để trả lời. Khi Agent đã hỏi số tiền, câu trả lời có chữ số được ghép với lệnh trước rồi mới kiểm tra, để vẫn nhận ra câu từ chối.
- Đoạn chat của từng người được lưu trong database và dùng chung cho mọi khay, tối đa 40 lượt. Lưu không có nghĩa là gửi cho AI: giới hạn ở dòng dưới vẫn áp dụng.
- Frontend gửi lại tối đa 4 lượt gần nhất trong `history`, chỉ gồm các lượt do đúng provider đang dùng xử lý. **Đã đồng ý gửi dữ liệu** thì gửi cả câu trả lời, tối đa 1.000 ký tự mỗi câu. Chưa đồng ý hoặc dùng API của nhóm thì câu trả lời được thay bằng một câu cố định. Với yêu cầu tạo bill còn thiếu thông tin, câu trả lời luôn được thay. Các lượt về link hoặc dùng bộ luật không được gửi lại.
- **Với `parse_question`, AI không viết chữ nào hiện trong câu trả lời.** AI chỉ chọn giá trị từ danh sách cố định, và chép tên người (`people`) hoặc tên bill (`titles`) trong câu. Backend bỏ tên mà người dùng chưa nói. Câu trả lời có dữ liệu do `wallet_answers.py` viết, phần hướng dẫn và từ chối nằm trong `help_answers.py`. Đổi tên nút hoặc màn hình thì phải sửa `help_answers.py`. AI vẫn có thể **hiểu sai loại câu hỏi**, khi đó câu trả lời không đúng ý nhưng nội dung vẫn lấy từ app.
- **Phạm vi dữ liệu:** tài khoản luôn lấy từ token của máy, không lấy từ câu chat hay kết quả của AI. Mọi truy vấn trong `wallet_answers.py` đều lọc theo tài khoản đó. Một người xem được hồ sơ, số dư, giao dịch, thông báo, tin nhắn mình gửi hoặc nhận, toàn bộ bill mình tạo và **riêng phần của mình** trong bill người khác tạo. Bill chỉ trùng tên mà chưa gắn với tài khoản thì không được tính. `asks_about_others` chỉ giúp từ chối rõ ràng thay vì trả lời nhầm, **không phải lớp phân quyền**. Dữ liệu chỉ được gửi cho Groq khi người dùng đã đồng ý.
- **Thời gian:** khoản cần thu có ngày tạo bill, khoản cần trả có ngày ghi nợ, giao dịch, tin nhắn và thông báo có giờ. **AI không tính ngày**, chỉ báo câu có khoảng thời gian hay không (`has_period`). `periods.py` tự đọc khoảng đó từ câu của người dùng, theo giờ Việt Nam và tuần bắt đầu từ thứ Hai. Ví dụ: "tháng 12", "11/2026", "hôm qua", "tuần trước", "7 ngày qua", "quý 4", "từ tháng 10 đến tháng 12". Không nói năm thì lấy lần gần nhất đã tới. Câu nối tiếp dùng khoảng ở câu gần nhất có nói tới. Nếu nhận ra thời gian nhưng chưa rõ, như "đầu tháng" hay "trừ tháng 11", Agent hỏi lại và **không hiện số liệu**. Câu trả lời ghi khoảng đã lọc và cách tính, như "ghi nợ trong tháng 12/2026". Thời gian nằm trong tên bill, như "Tiền nhà tháng 11", được coi là tên. App chỉ có số dư hiện tại. App **không lưu hạn trả**. Nếu nhận ra câu hỏi cần thông tin mà app không có, Agent sẽ nói rõ.
- Với "thống kê", nếu câu chỉ hỏi khoản cần thu hoặc khoản cần trả thì code chỉ trả lời phía đó, kể cả khi AI chọn `stats`.
- Khi lập bill, AI chỉ chọn mã cho thông tin còn thiếu (`total`, `payer`, `conflict`, `unclear`), câu hỏi lại do code viết. Nếu tên bill hoặc khoản chi có từ không nằm trong câu, code dùng tên mặc định.
- Bộ luật dùng chung các câu trả lời này nhưng hiểu được ít cách nói hơn.

Kiểu dữ liệu nằm trong `backend/src/ai/types.py`. JSON có trường lạ hoặc sai kiểu sẽ bị từ chối. Khi sửa cấu trúc, cập nhật cả kiểu dữ liệu, prompt và test. Với thay đổi lớn, tạo prompt phiên bản mới rồi đổi tên prompt trong `groq.py` và `external.py`. Với Groq, cập nhật cả JSON Schema trong `groq.py`.

## Khi API lỗi

API lỗi, quá thời gian, trả sai cấu trúc hoặc chưa được gắn thì Agent ghi cảnh báo và dùng bộ luật. Với câu chia tiền, kết quả có tên người không xuất hiện trong câu cũng bị từ chối. Riêng "tôi" được chấp nhận khi người nói nhắc tới mình hoặc câu có từ "với", ví dụ "chia đều với Lan". Nếu câu có số tiền viết bằng chữ số, tổng tiền hoặc tất cả các khoản phải khớp với các số đó.

Log chỉ ghi tên provider, tên hàm và loại lỗi (Groq có thêm mã HTTP, ví dụ `HTTP 401` là sai key). Không ghi thêm API key hoặc câu của người dùng.

`AGENT_TIMEOUT_SECONDS` tối đa là 12 giây vì frontend chờ 15 giây. Request tới API cũng cần có timeout, vì Agent không thể dừng một request đang chạy.

## An toàn và riêng tư

- **Bản demo luôn dùng AI mà backend đang bật, không hỏi từng người.** Đầu trang ghi rõ app dùng Groq và chỉ được nhập dữ liệu giả. API AI của nhóm (`external`) chỉ nhận prompt, câu của người dùng và các lượt trò chuyện nêu trên. Groq nhận thêm dữ liệu cần để trả lời: số dư, giao dịch, bill, khoản nợ, thông báo, hồ sơ và tin nhắn của người dùng máy, gồm cả tin người khác gửi cho họ. Backend không bao giờ gửi token, API key trong nội dung, mã nội bộ của tài khoản hay bill, ảnh màn hình hoặc dữ liệu QR. Đây là app demo nên **chỉ dùng dữ liệu giả**.
- Mỗi câu trả lời của `/agent/messages` và `/agent/split` có thêm `trace`: các bước đã chạy (`auth`, `understand`, `tool`, `data`, `check`, hoặc `extract`, `split`), mỗi bước một câu và `ok`. Bảng **Tiến trình kỹ thuật** hiện các câu này. `trace` chỉ có tên người dùng máy, nguồn dữ liệu và tổng tiền, không có token, khóa API hay mã nội bộ.
- Frontend luôn gửi các header đồng ý khi backend báo đang dùng Groq hoặc `external`. Backend vẫn kiểm tra: request phải có header `X-AI-Consent` đúng tên provider đang chạy (`groq` hoặc `external`), nếu không thì chỉ dùng bộ luật. Dữ liệu ví chỉ được gửi khi có thêm `X-AI-Data-Consent: groq`.
- Mặc định Groq không lưu câu được gửi. Groq có thể tạm ghi lại tối đa 30 ngày, hoặc lâu hơn nếu luật yêu cầu, để xử lý sự cố hay điều tra lạm dụng. Có thể bật Zero Data Retention trong phần quản lý dữ liệu của Groq. Xem [chính sách dữ liệu](https://console.groq.com/docs/your-data).
- Mic ưu tiên giọng nói có sẵn của Chrome và Edge (Web Speech API). Trình duyệt không hỗ trợ, là Brave, hoặc dịch vụ đó báo lỗi mạng thì mic dùng Groq `whisper-large-v3-turbo`. Frontend gửi header riêng cho giọng nói (`X-AI-Voice-Consent: groq`), và backend kiểm tra header này trước khi đọc đoạn ghi âm, không lưu và không ghi nội dung vào log. Backend không gửi kèm tên người dùng trong database. Đoạn Whisper cho là không có tiếng nói bị bỏ, để giảm câu tự nghĩ ra khi im lặng. Chữ nhận được chỉ điền vào ô nhập, không tự gửi. [Mỗi lần được tính ít nhất 10 giây](https://console.groq.com/docs/speech-to-text).
- Không bật Groq thì mic dùng tính năng của trình duyệt. Tùy trình duyệt, giọng nói có thể được gửi tới dịch vụ của hãng trình duyệt.
- AI không tính tiền từng người, không xác nhận giao dịch và không thay đổi dữ liệu. Câu từ chối và số tiền lệch với QR luôn được code kiểm tra lại.
- Code chỉ đọc số tiền viết bằng **chữ số**. Nếu người dùng nói "tám mươi lăm nghìn" và trình duyệt ghi lại bằng chữ, code chỉ đối chiếu được khi AI trả về `amount`. Người dùng luôn xem số tiền trên thẻ trước khi xác nhận.

## Đánh giá

`evals/datasets/agent.v1.json` là bộ câu mẫu nhỏ. `backend/tests/test_agent.py` dùng bộ này để kiểm tra **bộ luật**. `test_groq.py` dùng phản hồi giả. Không test nào gọi API thật, chỉ lệnh `setup_groq` gọi Groq thật. Trước khi dùng API, hãy thêm câu thực tế và đo riêng kết quả của mô hình.
