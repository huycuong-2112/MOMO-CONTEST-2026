# Kế hoạch tích hợp backend MoCare

Tài liệu này ghi yêu cầu và hợp đồng API giữa frontend và backend. Backend v1 đã được nối vào frontend. Phần **Bản tích hợp v1** mô tả cách hệ thống đang chạy. Các phần sau giữ yêu cầu và tiêu chí nghiệm thu ban đầu.

## Bản tích hợp v1

### Các điểm đã chọn

| Chủ đề | Cách làm |
| --- | --- |
| Công nghệ | FastAPI, Python 3.12 và SQLite. Backend chạy ở cổng 8010. |
| Phiên demo | Backend cấp một **token của phiên**, dùng để quản lý người dùng và mở máy. Token này không thuộc tài khoản nào. Mỗi máy có token riêng, được cấp khi mở máy đó. Frontend gửi `Authorization: Bearer <token>`, backend xác định tài khoản từ token. Phiên mới có sẵn Mai và Lan, hai người có quyền như nhau. Bill không tự tạo tài khoản. Trình duyệt giữ token của phiên mở được mọi máy, nên đây là danh tính demo, không phải đăng nhập thật. Khi nâng cấp, token Owner cũ thành token của phiên, nên dữ liệu đang có vẫn dùng được. |
| Vai Owner/Payer | Tài khoản không có vai cố định, vai chỉ tính theo từng bill. Người tạo bill là Owner, người đã được gắn với một phần trong bill là Payer. Bill trả `myRole` là `owner` hoặc `payer` theo tài khoản đang xem. Người không tham gia thì không có trường này. |
| Người dùng | Mỗi tài khoản có hồ sơ và số dư riêng. Chỉ token của phiên xem và sửa được danh sách. Tên, số điện thoại và tài khoản ngân hàng không được trùng trong phiên. Nhật ký không ghi thông tin cá nhân. Người dùng đã nhập hoặc sửa được chép sang phiên mới khi **Bắt đầu lại**. Phiên có những người này không bị dọn sau 7 ngày. |
| Máy người dùng | Lúc đầu không bật máy nào. Danh sách lấy từ mọi người dùng trong phiên, và có thể bật nhiều máy cùng lúc. Tên giống nhau, không phân biệt hoa thường, dùng chung một tài khoản trong phiên. Tắt rồi bật lại vẫn giữ màn đang xem. Kịch bản QR và tạo bill dùng máy đang chọn, hoặc người đầu tiên nếu chưa bật máy nào. Kịch bản ghi nợ mở máy Lan, hoặc người còn nợ trong link bill. |
| Chủ bill | Phần mang tên chủ bill hoặc tên tài khoản tạo bill thuộc về người tạo bill. Các phần còn lại thuộc về người trả. Tên của một người dùng khác không được làm chủ bill, để tiền không vào nhầm tài khoản. Bill cần ít nhất một người trả. Khi soạn bill, form và `POST /agent/split` mặc định thêm chủ bill vào danh sách chia nếu còn thiếu, trừ khi họ chọn không chia hoặc Agent lập bill thu tiền một người. Với bill nhiều người, Agent chỉ tự thêm khi các khoản chung được chia đều, nếu không thì trả `INTENT_UNCLEAR`. `POST /bills` lưu đúng danh sách được gửi lên. |
| Gắn người trả | `POST /bills` chỉ ghi tên, trừ phần của người tạo bill. Tên trong bill không được so với database. Khi ghi nợ một phần chưa gắn và chưa trả, backend gắn phần đó với tài khoản, đổi tên trong bill thành tên tài khoản và ghi `share_linked` kèm `previous_name` vào nhật ký. `personId` và mã QR không đổi. Người ghi nợ trước được nhận, mỗi tài khoản nhận một phần trong một bill. Khi xác nhận trả thành công mà chưa ghi nợ, backend chỉ gắn nếu đúng tên (không phân biệt hoa thường). Phần đã gắn có `linked: true`. Xem bill, chuẩn bị thanh toán hoặc trả giúp người khác thì không gắn. Tạo hoặc đổi tên người dùng cũng không tự gắn bill cũ. Bill đã lưu trước khi đổi quy tắc giữ nguyên người đã gắn. |
| Thông báo | Người trả chỉ nhận thông báo khi được nhắc. Loại `bill` chỉ còn ở dữ liệu cũ. Frontend hiện thông báo trong app riêng, tách khỏi tin nhắn. Mở một thông báo sẽ đánh dấu đã đọc cả các thông báo cũ hơn của cùng phần tiền. Phần đã trả đủ không còn tính là thông báo mới. Mọi thông báo đều là mô phỏng. |
| Phạm vi dữ liệu | Dữ liệu tách riêng theo phiên. Link bill chỉ mở được trong cùng hồ sơ trình duyệt. Việc chia sẻ ra ngoài phiên chưa được hỗ trợ. |
| Quyền ghi nợ | Ai trừ chủ bill cũng ghi nợ được phần chưa gắn và chưa trả. Phần đã gắn với người khác, hoặc chủ bill ghi nợ phần chưa trả, trả `SHARE_NOT_ALLOWED`. Đã có một phần khác trong bill trả `SHARE_ALREADY_CLAIMED`. Chọn tên khác trong khi bill có phần chưa gắn ghi đúng tên mình trả `SHARE_NAME_EXISTS`. **Cần trả** chỉ hiện phần của chính tài khoản đó, nên khoản mẫu chỉ có trên máy Lan. Trả hộ người khác qua QR được phép. |
| Xác nhận chuyển | Không dùng PIN. Bước chuẩn bị chỉ kiểm tra. Tiền mô phỏng chỉ bị trừ khi người dùng bấm **Xác nhận chuyển**. |
| QR và giọng nói | Trình duyệt đọc QR và chuyển giọng nói thành chữ. Với QR của bill, backend đối chiếu người nhận, số tiền còn lại và nội dung. QR khác của app phải khớp hẳn một dòng trong bảng `demo_payees`, nếu không sẽ bị từ chối. |
| QR ngoài | Trình duyệt đọc ảnh và chỉ gửi nội dung QR. Backend kiểm tra CRC, cấu trúc, ngân hàng và loại dịch vụ theo VietQR. CRC phát hiện mã bị lỗi nhưng không chứng minh người nhận đáng tin. Số tiền và nội dung có sẵn bị khóa. Giao dịch này không dùng để đối soát bill. Số thẻ chỉ lưu 4 số cuối. Backend tìm người nhận trong phiên theo cả ngân hàng và số tài khoản. Nếu có đúng một người khớp, backend dùng tên trong database và cộng tiền demo cho người đó. Trước khi chuyển, backend kiểm tra lại thông tin người nhận. `recipientVerified` luôn là `false`, vì khớp database không phải là xác minh với ngân hàng. |
| AI | Mặc định dùng bộ luật. Có thể bật Groq. API AI chỉ được gọi khi request có `X-AI-Consent` đúng tên provider, nghĩa là người dùng đã đồng ý gửi câu chữ. Groq chỉ nhận dữ liệu ví khi request có thêm `X-AI-Data-Consent: groq`. Xem [cách gắn API AI](AI-AGENT.md). |
| Đồng bộ các máy | Màn đang mở tải lại ngay sau thay đổi trong cùng trang và mỗi 3 giây khi tab đang hiển thị. Bảng tiến trình vẫn dựa trên phản hồi của thao tác trên máy đó, chưa có luồng sự kiện riêng. |

### API

Mọi đường dẫn bắt đầu bằng `/api/v1`. Trừ `POST /demo/sessions` và `GET /health`, các API đều cần token. Nhóm `/users`, `/demo/accounts` và `DELETE /demo/session` dùng token của phiên. Các API còn lại dùng token của máy. Xem kiểu dữ liệu đầy đủ tại `http://127.0.0.1:8010/docs`.

| Endpoint | Việc làm |
| --- | --- |
| `POST /demo/sessions` · `DELETE /demo/session` | Tạo hoặc xóa phiên demo. Khi tạo, có thể gửi token của phiên cũ để chép người dùng. Chỉ xóa phiên cũ sau khi đã lưu phiên mới |
| `GET /demo/me` | Tên của tài khoản hiện tại |
| `GET /users` · `POST /users` | Xem danh sách hoặc thêm người dùng |
| `GET /users/{userId}` | Hồ sơ, tổng phải thu, chưa trả và 10 giao dịch gần nhất. `payable` gồm cả phần chưa bấm **Ghi nợ** |
| `PUT /users/{userId}` · `DELETE /users/{userId}` | Sửa hoặc xóa người dùng. Gửi toàn bộ hồ sơ khi sửa, gồm cả `extra` dạng `[{"label", "value"}]`. Nếu đổi `balance`, phải gửi `expectedBalance` là số dư lúc mở form |
| `GET /users/banks` | Các ngân hàng được hỗ trợ |
| `POST /users/{userId}/qr` | Tạo nội dung VietQR, có thể kèm `amount` và `memo`. Không lưu dữ liệu |
| `POST /users/qr/inspect` | Giống `POST /payments/qr/inspect` nhưng dùng token của phiên, để điền form người dùng |
| `POST /users/samples` | Thêm người mẫu, điền ô trống của người trùng tên và của người chưa từng được sửa. Gọi lại không tạo người trùng tên |
| `GET /bills/{billId}` | Mở bill |
| `POST /bills/split` | Chia đều tổng tiền |
| `POST /bills` | Tạo bill, bắt buộc có header `Idempotency-Key`. Trả `bill`, `link` và `payments` của các phần chưa trả. `201` khi tạo mới, `200` khi gửi lại |
| `GET /bills/{billId}/link` | Lấy lại link, chỉ dành cho người tạo bill |
| `POST /bills/{billId}/shares/{personId}/reminders` | Nhắc trả mô phỏng, chỉ dành cho người tạo bill. Phần chưa gắn với ai trả `SHARE_NOT_LINKED` |
| `GET /me/bills` | Danh sách Cần thu |
| `PUT /me/debts/{billId}/{personId}` · `GET /me/debts?sort=recent` | Ghi nợ và xem Cần trả |
| `GET /me/wallet` | Số dư, tổng cần thu và cần trả |
| `GET /demo/accounts` | Mọi người dùng có thể bật máy, gồm `id`, `name`, `inBills` và `unread` (thông báo và tin nhắn chưa đọc). Cần token của phiên |
| `POST /me/qr` | QR nhận tiền của chính tài khoản, có thể kèm `amount` và `memo` |
| `POST /me/top-ups` | Nạp `amount` vào số dư, bắt buộc có header `Idempotency-Key`. Gửi lại cùng mã chỉ cộng một lần. Cũng tăng số dư dùng khi **Bắt đầu lại** |
| `GET /me/transactions` | 100 giao dịch mới nhất gồm `direction` (`in` hoặc `out`), `amount`, `title` và `createdAt`, có thể có `counterparty` và `bank`. Frontend tự lọc theo lúc mở web |
| `GET /me/profile` | Hồ sơ và số dư của chính tài khoản hiện tại |
| `POST /demo/accounts/{accountId}/tokens` | Cấp token để mở máy của một người. Cần token của phiên |
| `GET /me/notifications` | 50 thông báo mới nhất. `kind` là `bill` hoặc `reminder`, `amount` là số tiền còn phải trả |
| `POST /me/notifications/{id}/read` | Đánh dấu đã đọc, trả `204` |
| `GET /me/contacts` | `id` và `name` của những người khác trong phiên |
| `GET /me/conversations` | Các cuộc trò chuyện đã có tin, mới nhất đứng trước, gồm `id`, `name`, `text`, `mine`, `unread` và `createdAt` |
| `GET /me/conversations/{userId}/messages` | 200 tin mới nhất với một người, xếp từ cũ đến mới. Tin có mã QR có thêm `qr` và `qrLabel` |
| `POST /me/conversations/{userId}/messages` | Gửi `text` (tối đa 1.000 ký tự), `qr` hoặc cả hai. `qr` là nội dung mã, không phải ảnh. Backend kiểm tra lại và trả `QR_UNSUPPORTED` nếu không phải VietQR số tài khoản hoặc QR do app tạo. Bắt buộc có header `Idempotency-Key`. `201` khi tạo mới, `200` khi gửi lại |
| `POST /me/conversations/{userId}/read` | Đánh dấu đã đọc các tin nhận được tới `lastId`, trả `204` |
| `POST /payments/prepare` | Gửi `qr`, `request` và `source` (`messages`, `utilities`, `bill` hoặc `upload`), nhận thẻ xác nhận có `paymentId`. Khi trả bill, thẻ có thêm `shareOf` (tên của phần đang trả) và `helping: true` nếu đó là trả giúp |
| `POST /payments/qr/inspect` | Gửi `payload` đọc từ ảnh. Trả `kind` là `transfer` hoặc `unsupported`, kèm thông tin ngân hàng hoặc lý do chưa hỗ trợ. Có thể có `matchedName`, `isSelf` và `nameDiffers`. Không lưu dữ liệu |
| `POST /payments/external/prepare` | Gửi lại `payload`, có thể kèm `amount` và `memo`. Khi gửi kèm `request` (câu nói với Agent), backend kiểm tra ý định và số tiền trong câu. Nếu QR thiếu số tiền, backend lấy từ câu này và bỏ qua `amount`. Backend đọc lại QR rồi trả thẻ có `paymentId`, `bankName`, `accountNumber` và `recipientVerified: false`. `recipientMatched` luôn là `true`, vì người nhận ngoài database bị từ chối |
| `POST /payments/request/check` | Trả `204` nếu `request` là lệnh chuyển tiền, nếu không trả `INTENT_UNCLEAR`. Dùng trước khi hỏi chọn mã QR. Không lưu dữ liệu |
| `POST /payments/manual/prepare` | Gửi `bankName`, `accountNumber`, `amount` và `memo`. Trả thẻ xác nhận giống QR ngoài và tìm người nhận theo cùng cách. Chưa trừ tiền |
| `POST /payments/{paymentId}/confirm` | Nhận biên lai có `transactionId` và `simulated: true`. Gửi lại sẽ nhận biên lai cũ |
| `POST /agent/split` · `POST /agent/messages` | Tạo bản nháp từ câu nói; trò chuyện và trả lời câu hỏi về ví. `/agent/messages` nhận thêm `history` (tối đa 8 câu, gồm `role` và `text`), trả `kind` (gồm `receivables`, `debts`, `stats`, `balance`, `history`, `cashflow`, `bills`, `joined`, `messages`, `notices`, `profile`, `bill_link`, `create_bill`, `read_qr`, `transfer` và `other`), `topic` khi `kind` là `other`, `reply`, `provider` và có thể có `link`. Khi Groq viết câu trả lời từ dữ liệu, phản hồi có `aiWritten: true` và `data` (số liệu do code viết). `create_bill` và `transfer` chỉ là cách hiểu câu, không lưu bill hay giao dịch |
| `POST /simulator/incoming` | Giả lập tiền về với `txnId`, `amount` và `content`. Chưa có màn hình dùng API này |
| `GET /agent/chat` · `PUT /agent/chat` | Đọc hoặc thay toàn bộ đoạn chat với Agent (`turns`, tối đa 40 lượt). Backend chỉ giữ hộ, không dùng để quyết định giao dịch |
| `POST /agent/transcriptions` | Gửi đoạn ghi âm trong thân request (WebM, OGG, MP4 hoặc WAV, tối đa 2 MB), nhận `text`. Bắt buộc có `X-AI-Voice-Consent` đúng tên provider. Không lưu đoạn ghi âm |
| `GET /health` | Kiểm tra backend và xem provider AI được chọn |

### Trạng thái phần tiền và đối soát

- Phần bình thường có JSON như ví dụ bên dưới. Phần trả thiếu hoặc dư có thêm `status` (`partial` hoặc `overpaid`) và `paidAmount`.
- Thẻ **Cần trả** và QR dùng số tiền còn lại. Khoản đã trả đủ sẽ biến mất khỏi **Cần trả** trên cả hai máy.
- API giả lập tiền về tìm mã `billId:personId` trong nội dung và chỉ nhận bill do tài khoản hiện tại tạo. `outcome` là `matched`, `partial`, `overpaid`, `surplus` (phần đã trả từ trước) hoặc `unmatched` (cần đối soát tay).
- Gửi lại cùng `txnId` và nội dung sẽ trả kết quả cũ. Cùng mã nhưng khác nội dung trả `IDEMPOTENCY_CONFLICT`.

### Mã lỗi bổ sung

Lỗi có dạng `{"code", "message"}` và có thể có thêm `field`. Ngoài các mã ở phần Ghi nợ v1, API dùng:

| HTTP | `code` | Ý nghĩa |
| --- | --- | --- |
| `403` | `BILL_NOT_ALLOWED` | Không phải người tạo bill |
| `403` | `SESSION_TOKEN_REQUIRED` | Cần token của phiên, token của một máy không dùng được |
| `404` | `NOTIFICATION_NOT_FOUND` | Không có thông báo này trong tài khoản hiện tại |
| `409` | `SHARE_ALREADY_CLAIMED` | Tài khoản đã nhận một phần khác trong bill này |
| `409` | `SHARE_NAME_EXISTS` | Bill có phần chưa gắn ghi đúng tên tài khoản, hãy chọn phần đó |
| `409` | `SHARE_NOT_LINKED` | Bill mới ghi tên người này, chưa biết tài khoản nào để nhắc |
| `404` | `USER_NOT_FOUND` | Không có người dùng này trong phiên |
| `409` | `USER_DUPLICATE` | Trùng tên, số điện thoại hoặc tài khoản ngân hàng |
| `409` | `USER_IN_USE` | Không được đổi tên hoặc xóa người dùng này |
| `422` | `BANK_REQUIRED` · `BANK_UNSUPPORTED` | Thiếu ngân hàng và STK, hoặc chưa tạo được QR cho ngân hàng này |
| `422` | `RECIPIENT_NOT_FOUND` | Từ chối chuyển tiền vì người nhận chưa được khai báo trong database |
| `403` · `409` | `VOICE_CONSENT_REQUIRED` · `VOICE_UNAVAILABLE` | Chưa đồng ý gửi giọng nói, hoặc backend chưa bật Groq |
| `413` · `415` | `AUDIO_TOO_LARGE` · `AUDIO_UNSUPPORTED` | Đoạn ghi âm quá lớn hoặc sai định dạng |
| `422` · `503` | `NO_SPEECH` · `VOICE_FAILED` | Không nghe rõ, hoặc Groq gặp lỗi |
| `413` | `CHAT_TOO_LARGE` | Đoạn chat quá dài để lưu |
| `422` | `SELF_MESSAGE` | Không thể nhắn tin cho chính mình |
| `409` | `SELF_TRANSFER` | Tài khoản nhận là của chính người chuyển, hoặc chủ bill tự trả một phần trong bill của mình. Kiểm tra cả khi tạo thẻ và khi xác nhận |
| `422` | `BALANCE_LIMIT` | Số dư sau khi nạp vượt quá 1.000 tỷ đồng |
| `409` | `RECIPIENT_CHANGED` | Thông tin người nhận đã đổi sau khi tạo thẻ xác nhận |
| `409` | `BALANCE_CHANGED` | Số dư đã thay đổi sau khi mở form |
| `404` | `PAYMENT_NOT_FOUND` | Không có yêu cầu chuyển tiền này |
| `422` | `OWNER_MISMATCH` | Chủ bill là một người dùng khác |
| `409` | `IDEMPOTENCY_CONFLICT` | Mã đã dùng cho nội dung khác |
| `409` | `QR_MISMATCH` | QR không khớp phần phải trả, hoặc người dùng đổi thông tin có sẵn trong QR ngoài |
| `422` | `QR_UNSUPPORTED` | QR bị lỗi hoặc chưa được hỗ trợ |
| `422` | `AMOUNT_REQUIRED` | QR không có số tiền và người dùng chưa nhập |
| `409` | `INSUFFICIENT_BALANCE` | Số dư không đủ |
| `409` hoặc `422` | `AMOUNT_MISMATCH` | Số còn phải trả đã đổi, hoặc câu nói lệch số tiền trên QR |
| `422` | `INTENT_UNCLEAR` | Câu chưa đủ ý, hoặc là câu từ chối chuyển tiền |
| `422` | `VALIDATION_ERROR` | Dữ liệu chưa hợp lệ |

### Phần chưa làm

PIN, tạo VietQR cho bill, tra cứu chủ tài khoản ở ngân hàng, QR cửa hàng, đăng ký bằng OTP, đọc ảnh hóa đơn, chống giả giọng, nhắc tự động, hạn trả, tranh chấp, hủy khoản, màn giả lập tiền về và màn đối soát tay.

## Hiện trạng demo trước khi nối backend

Dùng [Tiêu chí nghiệm thu bản demo](ACCEPTANCE-CRITERIA.md) để đối chiếu kết quả tích hợp và chạy thử hai máy với dữ liệu do ban giám khảo nhập.

## Hiện trạng demo



Prototype Figma mô phỏng tương tác giữa hai máy và cập nhật bảng **Tiến trình kỹ thuật** theo thao tác. Bản web hiện giữ trạng thái màn hình riêng cho hai máy, lưu hóa đơn và khoản nợ bằng localStorage. Trình duyệt đọc QR từ ảnh mẫu bằng jsQR, xử lý câu lệnh bằng quy tắc cục bộ và nhận giọng nói khi trình duyệt hỗ trợ. Kết quả chuyển khoản là giả lập. Việc lưu lâu dài, đối soát và đồng bộ kết quả giữa hai tài khoản cần backend.

Luồng đề xuất tham chiếu tài liệu `flow.html` nội bộ của nhóm và [prototype Figma](https://www.figma.com/proto/60FhU9wo9tetg0vLQuo0x6/Pay-Agent?page-id=0%3A1&node-id=2-374&starting-point-node-id=2%3A374&scaling=contain). Demo tích hợp dùng danh tính Owner và Payer đã có sẵn. Hai nguồn QR là **Tin nhắn** và **Tiền điện nước**.

## Ưu tiên 1 · Luồng demo chính

### Hóa đơn nhóm

| Mục | Yêu cầu |
| --- | --- |
| Điểm bắt đầu | Trên máy Owner, nhập tổng tiền và danh sách người chia hoặc đưa yêu cầu bằng giọng nói. Xem cách chia, sửa nếu cần, rồi xác nhận tạo hóa đơn. |
| Dữ liệu gửi | Tên hóa đơn, tổng tiền theo số nguyên VND, thành viên, cách chia đã duyệt và thông tin người nhận do tài khoản Owner cung cấp. Nhánh giọng nói gửi nội dung đã chuyển thành chữ cho Agent xử lý. |
| Xử lý và phản hồi | Agent trả quy tắc chia hoặc thông tin cần làm rõ. Backend kiểm tra tổng và tính phần từng người, sau đó lưu hóa đơn khi Owner xác nhận. Kết quả tạo có mã hóa đơn, link chung, phần tiền và dữ liệu thanh toán của từng thành viên. |
| Trạng thái và lỗi | Giao diện hiển thị bản xem trước khi Owner duyệt. Nếu tổng phần chia lệch hoặc dữ liệu thiếu, chỉ rõ trường cần sửa và giữ bản nháp. Khi xác nhận lại một yêu cầu tạo đã thành công, trả về hóa đơn đã tạo. |
| Nghiệm thu | Owner tạo bill **Ăn tối · 360.000 ₫** và kiểm tra tổng các phần bằng tổng bill. Link chung mở được danh sách thành viên. Khi chọn một phần, số tiền và QR khớp với phần đó. Owner lấy lại được đúng link qua Agent. |

### Lưu và xem khoản cần trả

| Mục | Yêu cầu |
| --- | --- |
| Điểm bắt đầu | Payer mở link chung, chọn phần của mình rồi bấm **Ghi nợ**. |
| Dữ liệu gửi | Mã hóa đơn và mã phần phải trả. Backend xác định tài khoản Payer từ phiên demo, kiểm tra khoản còn mở và quyền lưu theo quy tắc nhận phần đã thống nhất. |
| Xử lý và phản hồi | Gắn khoản cần trả vào tài khoản Payer. Trả mã khoản, tên hóa đơn, số tiền còn phải trả, người nhận, thời điểm và số lần nhắc. Danh sách nhận lựa chọn sắp xếp theo thời gian chưa trả, số tiền hoặc số lần nhắc. |
| Trạng thái và lỗi | Khi lưu thành công, mở **Cần trả** và làm nổi thẻ vừa lưu. Bấm lại cùng phần mở đúng thẻ cũ. Nếu link sai, khoản đã đóng hoặc phiên hết hiệu lực, hiển thị nguyên nhân và cho người dùng quay lại. |
| Nghiệm thu | Sau khi chọn **Ghi nợ** cho **Taxi · 60.000 ₫**, Payer thấy đúng một thẻ trong **Cần trả**. Tải lại danh sách vẫn thấy khoản. Khoản này đã được ghi nợ sẵn cho Lan, nên lưu lại không tạo thẻ thứ hai. Để thử sắp xếp, hãy tạo thêm bill cho Lan rồi ghi nợ. |

### Đọc QR và xác nhận chuyển khoản giả lập

Xem [luồng kỹ thuật chuyển khoản QR](QR-TRANSFER-FLOW.md) để đối chiếu cách hiểu lệnh, kiểm tra tài khoản, tạo draft và ghi giao dịch sau khi duyệt.

| Mục | Yêu cầu |
| --- | --- |
| Điểm bắt đầu | Payer mở QR trong **Tin nhắn** hoặc **Tiền điện nước**, rồi dùng mic hoặc nhập yêu cầu trong MoCare. |
| Dữ liệu gửi | Dữ liệu QR đã đọc, nguồn màn hình, lời yêu cầu đã chuyển thành chữ và mã khoản nếu xuất phát từ hóa đơn nhóm. |
| Xử lý và phản hồi | Trình duyệt đọc QR trên màn hình demo. Agent xác định yêu cầu, backend kiểm tra trường thanh toán và trả bản tóm tắt có người nhận, số tiền và nội dung. Xác nhận là một thao tác riêng và trả mã giao dịch giả lập cùng kết quả. |
| Trạng thái và lỗi | Nếu không tìm thấy QR hoặc thiếu thông tin, cho biết cần mở mã hoặc bổ sung gì. Khi mẫu QR và yêu cầu đã được kiểm tra, hiển thị thẻ để Payer duyệt. Nếu xác nhận được gửi lại, trả kết quả cũ cho cùng yêu cầu. |
| Nghiệm thu | Thử **Điện nước An Bình · 428.000 ₫** và một mã QR gửi giữa hai người dùng. Người dùng chọn mã, rồi thẻ hiện đúng người nhận, số tiền và nội dung. Kết quả chỉ xuất hiện sau khi xác nhận. |

## Ưu tiên 2 · Đối soát, nhắc trả và tiến trình kỹ thuật

### Đối soát và nhắc trả

- Khi giao dịch giả lập có mã phần phải trả, đối chiếu mã giao dịch, mã thanh toán và số tiền trước khi cập nhật khoản. Giao dịch QR thường kết thúc tại biên lai giả lập.
- Giao dịch khớp đủ tiền cập nhật cả trạng thái phía Owner và Payer. Giao dịch trùng giữ nguyên kết quả cũ. Khoản thiếu hoặc dư cần trạng thái riêng để người xử lý biết số tiền còn chênh lệch.
- Owner chọn người cần nhắc. Backend xác nhận khoản còn nợ, ghi nhận lời nhắc và trả số lần nhắc mới. Kênh nhắc trong demo là giả lập.
- Nghiệm thu bằng cách gửi cùng mã giao dịch hai lần và kiểm tra khoản chỉ được cập nhật một lần. Gửi lời nhắc cho khoản còn mở rồi kiểm tra số lần nhắc và trường hợp khoản đã thanh toán.

### Tiến trình kỹ thuật

| Sự kiện | Ai phát | Bảng tiến trình thể hiện |
| --- | --- | --- |
| Mở QR, bấm mic, chọn phần phải trả, bấm Ghi nợ | Giao diện | Ghi nhận thao tác ngay. **Ghi nợ** chuyển bước lưu sang **Đang làm**. |
| Tạo hóa đơn, lưu khoản, gửi nhắc hoặc đối soát thành công | Backend | Chỉ chuyển bước tương ứng sang **Xong** sau khi có phản hồi thành công. |
| Xử lý lỗi hoặc hết thời gian chờ | Nơi đang xử lý | Hiện bước lỗi và cách thử lại. Nếu kết quả chưa rõ, kiểm tra lại trạng thái qua backend trước khi báo thành công. |
| Ngân hàng hoặc kênh nhắc giả lập trả kết quả | Bộ giả lập | Hiện rõ nhãn **Mô phỏng** cùng kết quả. |

Mỗi sự kiện cần đủ thông tin để gắn đúng lượt thử, máy và bước. Nghiệm thu bằng cách tạo độ trễ và lỗi cho thao tác lưu khoản, rồi kiểm tra các trạng thái **Đang làm**, **Xong** và lỗi. Bắt đầu lại phiên thử đưa bảng về trạng thái chờ. Hai lượt thử song song phải hiện sự kiện đúng máy.

## Các điểm đã nêu trước khi nối backend

Xem lựa chọn hiện tại ở phần **Bản tích hợp v1**.

- Framework, cơ sở dữ liệu, cách chạy local và nguồn dữ liệu demo. Chốt cách cấp phiên Owner/Payer và cách xác định phần Payer được lưu hoặc thanh toán.
- Tên endpoint, trường bắt buộc, mã lỗi và ví dụ phản hồi cho ba luồng ưu tiên 1. Chuẩn bị dữ liệu cố định để frontend tích hợp và backend nghiệm thu cùng một kịch bản.
- Cách lấy tiến trình giữa hai máy. Phản hồi trực tiếp có thể đủ cho thao tác do chính máy đó gửi. Các cập nhật phát sinh từ máy còn lại cần cách truy vấn hoặc nhận sự kiện đã thống nhất.
- Phạm vi nhà cung cấp AI và giao dịch demo. Chốt nơi nhận dạng giọng nói, nơi đọc QR, thời điểm mô phỏng ghi giao dịch và loại dữ liệu được đưa vào sự kiện tiến trình.

## Hợp đồng API Ghi nợ v1

Backend đã làm theo các endpoint, JSON và mã lỗi dưới đây. Frontend gọi chúng qua [demo.ts](../frontend/src/lib/demo.ts) và [api.ts](../frontend/src/lib/api.ts).

### Điểm vào và quyền truy cập

| Thao tác | Endpoint | Phản hồi |
| --- | --- | --- |
| Mở bill theo mã từ link | `GET /api/v1/bills/{billId}` | `200` với thông tin bill và các phần đã chia. |
| Ghi nợ một phần | `PUT /api/v1/me/debts/{billId}/{personId}` | `201` khi lưu mới, `200` nếu phần này đã được lưu vào tài khoản hiện tại. Cả hai trả cùng cấu trúc thẻ nợ. |
| Xem danh sách Cần trả | `GET /api/v1/me/debts?sort=recent` | `200` với mảng thẻ của tài khoản hiện tại. Danh sách trống trả `[]`. |

- Các request dùng phiên demo. Backend xác định tài khoản từ phiên và xác minh phần đã chọn thuộc về tài khoản đó trước khi cho ghi nợ. Frontend gửi mã bill và mã phần qua URL. Backend lấy số tiền và người nhận từ bill đã lưu.
- Giá trị `personId` là mã phần trong phạm vi một bill, dùng để khớp với frontend hiện tại. Cặp `billId` và `personId` cùng tài khoản xác định một thẻ. Lặp thao tác lưu phải trả đúng mã thẻ và thời điểm lưu đã có, kể cả khi request đầu đã ghi thành công nhưng trình duyệt mất kết nối.
- `sort` mặc định là `recent`. `oldest` xếp theo khoản được lưu lâu nhất trong bản demo, `amount` xếp số tiền giảm dần và `reminders` xếp số lần nhắc giảm dần. Khi bằng nhau, ưu tiên khoản lưu mới hơn, sau đó dùng mã khoản để ổn định thứ tự.
- Phạm vi đề xuất là phiên demo đã xác thực. Việc cho người ngoài phiên mở link bill cần một quyết định riêng về dữ liệu được phép hiển thị.

### Ví dụ phản hồi

`GET /api/v1/bills/taxi` trên máy Lan trả bill bên dưới. Tên trường và kiểu dữ liệu bám frontend, tiền là số nguyên VND.

```json
{
  "id": "taxi",
  "title": "Taxi",
  "owner": "Minh",
  "note": "Tiền xe về nhà",
  "total": 60000,
  "people": [
    { "id": "lan", "name": "Lan", "amount": 60000, "paid": false, "reminders": 0, "linked": true }
  ],
  "myRole": "payer"
}
```

`PUT /api/v1/me/debts/taxi/lan` dùng URL và phiên để xử lý, với body rỗng. Phản hồi của thao tác lưu là một thẻ như sau. API danh sách trả mảng chứa các thẻ cùng cấu trúc. `savedAt` là Unix timestamp tính bằng mili giây.

```json
{
  "id": "taxi:lan",
  "billId": "taxi",
  "personId": "lan",
  "title": "Taxi",
  "recipient": "Minh",
  "amount": 60000,
  "savedAt": 1795996800000,
  "reminders": 0
}
```

### Mã lỗi và cách frontend hiển thị

| HTTP | `code` | Hành vi |
| --- | --- | --- |
| `401` | `SESSION_REQUIRED` | Yêu cầu mở lại phiên demo. |
| `403` | `SHARE_NOT_ALLOWED` | Báo phần này đã thuộc về ai, hoặc chủ bill không thể ghi nợ cho mình. |
| `404` | `BILL_NOT_FOUND` hoặc `SHARE_NOT_FOUND` | Báo bill hoặc phần tiền không còn truy cập được. |
| `409` | `SHARE_CLOSED` | Báo phần này đã thanh toán hoặc không còn mở. |
| `400` | `INVALID_SORT` | Giữ danh sách đang thấy và báo cách sắp xếp không hợp lệ. |
| `503` | `SERVICE_UNAVAILABLE` | Giữ nguyên màn hình và cho thử lại. |

Ví dụ lỗi trả JSON `{"code":"SHARE_CLOSED","message":"Phần này đã được thanh toán."}`. Bấm **Ghi nợ** chỉ chuyển tiến trình sang **Đang làm**. Frontend mở **Cần trả** và làm nổi thẻ sau khi nhận kết quả lưu. Nếu lưu thành công nhưng lần tải danh sách sau đó lỗi, thử tải danh sách lại hoặc gửi lại thao tác lưu theo cùng mã phần.

**Kịch bản nghiệm thu chung:** Đăng nhập phiên Payer của Lan, mở bill Taxi và lưu phần **60.000 ₫**. Tải lại rồi kiểm tra có đúng một khoản. Gửi lại cùng thao tác và kiểm tra mã khoản cùng `savedAt` giữ nguyên. Dùng máy Mai để thử lưu phần của Lan và kiểm tra quyền. Tạo thêm hai bill cho Lan rồi ghi nợ để kiểm tra các cách sắp xếp.

## Dữ liệu frontend sử dụng

Frontend gọi các phương thức bất đồng bộ trong `frontend/src/lib/demo.ts`. Các phương thức này gọi API ở phần **Bản tích hợp v1**.

| Luồng | Dữ liệu vào | Kết quả frontend sử dụng |
| --- | --- | --- |
| Mở bill và ghi nợ | Mã bill, mã phần trả, lựa chọn sắp xếp | Bill và các phần trả, thẻ nợ gồm mã khoản, tên, người nhận, số tiền, thời điểm lưu và số lần nhắc. |
| Chuyển tiền từ QR | Dữ liệu QR đã đọc trong trình duyệt, nội dung yêu cầu, thông tin đã duyệt | Thẻ xác nhận gồm người nhận, số tiền, nội dung và mã tham chiếu. Sau xác nhận, frontend nhận biên lai mô phỏng. |
| Hóa đơn nhóm | Bản nháp, mã bill, mã thành viên | Bill đã lưu, link của bill, trạng thái thành viên và số lần nhắc. |

Dữ liệu mẫu gồm bill **Taxi · 60.000 ₫** của Minh với phần của Lan đã ghi nợ sẵn, QR **Điện nước An Bình · 428.000 ₫** và bản nháp **Ăn tối · 360.000 ₫**. Backend xác định danh tính Payer theo phiên và kiểm tra quyền với phần đã chọn.

Nếu yêu cầu lỗi, hàm trả lỗi để UI hiển thị lý do tại màn hình hiện tại. Frontend chuyển bước dịch vụ sang hoàn thành sau khi nhận kết quả. Khi bắt đầu lại hoặc đổi luồng đang chờ, frontend hủy yêu cầu cũ qua `AbortSignal`. Backend trả kết quả cũ khi nhận lại yêu cầu lưu nợ, tạo bill hoặc xác nhận chuyển khoản đã hoàn tất.

### Các điểm vào bổ sung khi đối chiếu Figma

- Hai máy dùng chung màn hình chính điện thoại, trang ví và khay hỏi Agent. Cần thu lấy bill do máy hiện tại tạo. Cần trả lấy danh sách lưu riêng theo tài khoản demo. Số dư, thống kê và danh sách hóa đơn lấy từ backend.
- Bốn tiện ích ví trên trang chủ được minh họa như trong Figma.
- Sau khi sao chép link bill, **Mở Tin nhắn** mở app Tin nhắn thật. Chọn người nhận thì link được điền sẵn, và tin chỉ được gửi qua API tin nhắn khi người dùng bấm gửi. Luồng nhắc trả có màn xác nhận trước khi gọi API. Backend lưu số lần nhắc và thông báo trong phiên demo, không gửi ra ngoài app.
- Các trạng thái Figma dùng chung thành phần, ví dụ khay Agent đổi phản hồi tùy màn hiện tại và danh sách Cần trả đổi cách sắp xếp. Mỗi biến thể thiết kế có thể dùng chung một màn React.
