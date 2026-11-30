# Kế hoạch tích hợp backend Pay Agent

Tài liệu này dùng để bàn giao bản frontend đang chạy và thống nhất hợp đồng API trước khi nối backend. Tên endpoint và dữ liệu trong phần hợp đồng v1 là đề xuất để frontend và backend review cùng nhau.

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
| Nghiệm thu | Sau khi chọn **Ghi nợ** cho **Cà phê · 85.000 ₫**, Payer thấy đúng một thẻ trong **Cần trả**. Tải lại danh sách vẫn thấy khoản. Cả ba cách sắp xếp đổi thứ tự đúng với dữ liệu mẫu. |

### Đọc QR và xác nhận chuyển khoản giả lập

Xem [luồng kỹ thuật chuyển khoản QR](QR-TRANSFER-FLOW.md) để đối chiếu cách hiểu lệnh, kiểm tra tài khoản, tạo draft và ghi giao dịch sau khi duyệt.

| Mục | Yêu cầu |
| --- | --- |
| Điểm bắt đầu | Payer mở QR trong **Tin nhắn** hoặc **Tiền điện nước**, rồi dùng mic hoặc nhập yêu cầu trong Pay Agent. |
| Dữ liệu gửi | Dữ liệu QR đã đọc, nguồn màn hình, lời yêu cầu đã chuyển thành chữ và mã khoản nếu xuất phát từ hóa đơn nhóm. |
| Xử lý và phản hồi | Trình duyệt đọc QR trên màn hình demo. Agent xác định yêu cầu, backend kiểm tra trường thanh toán và trả bản tóm tắt có người nhận, số tiền và nội dung. Xác nhận là một thao tác riêng và trả mã giao dịch giả lập cùng kết quả. |
| Trạng thái và lỗi | Nếu không tìm thấy QR hoặc thiếu thông tin, cho biết cần mở mã hoặc bổ sung gì. Khi mẫu QR và yêu cầu đã được kiểm tra, hiển thị thẻ để Payer duyệt. Nếu xác nhận được gửi lại, trả kết quả cũ cho cùng yêu cầu. |
| Nghiệm thu | Thử cả **Linh · 85.000 ₫** và **Điện nước An Bình · 428.000 ₫**. Hai nguồn hiện đúng người nhận, số tiền và nội dung. Kết quả chỉ xuất hiện sau khi xác nhận. |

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

## Các điểm cần hai bên chốt trước khi nối backend

- Framework, cơ sở dữ liệu, cách chạy local và nguồn dữ liệu demo. Chốt cách cấp phiên Owner/Payer và cách xác định phần Payer được lưu hoặc thanh toán.
- Tên endpoint, trường bắt buộc, mã lỗi và ví dụ phản hồi cho ba luồng ưu tiên 1. Chuẩn bị dữ liệu cố định để frontend tích hợp và backend nghiệm thu cùng một kịch bản.
- Cách lấy tiến trình giữa hai máy. Phản hồi trực tiếp có thể đủ cho thao tác do chính máy đó gửi. Các cập nhật phát sinh từ máy còn lại cần cách truy vấn hoặc nhận sự kiện đã thống nhất.
- Phạm vi nhà cung cấp AI và giao dịch demo. Chốt nơi nhận dạng giọng nói, nơi đọc QR, thời điểm mô phỏng ghi giao dịch và loại dữ liệu được đưa vào sự kiện tiến trình.

## Hợp đồng API Ghi nợ v1 · Đề xuất để hai bên review

Phần này mô tả API dự kiến. Frontend hiện vẫn dùng dịch vụ mẫu trong [demo.ts](../frontend/src/lib/demo.ts). Các tên endpoint, cách cấp phiên và ví dụ JSON dưới đây cần hai bên xác nhận trước khi nối HTTP.

### Điểm vào và quyền truy cập

| Thao tác | Endpoint đề xuất | Phản hồi |
| --- | --- | --- |
| Mở bill theo mã từ link | `GET /api/v1/bills/{billId}` | `200` với thông tin bill và các phần đã chia. |
| Ghi nợ một phần | `PUT /api/v1/me/debts/{billId}/{personId}` | `201` khi lưu mới, `200` nếu phần này đã được lưu vào tài khoản hiện tại. Cả hai trả cùng cấu trúc thẻ nợ. |
| Xem danh sách Cần trả | `GET /api/v1/me/debts?sort=recent` | `200` với mảng thẻ của tài khoản hiện tại. Danh sách trống trả `[]`. |

- Các request dùng phiên demo. Backend xác định tài khoản từ phiên và xác minh phần đã chọn thuộc về tài khoản đó trước khi cho ghi nợ. Frontend gửi mã bill và mã phần qua URL. Backend lấy số tiền và người nhận từ bill đã lưu.
- Giá trị `personId` là mã phần trong phạm vi một bill, dùng để khớp với frontend hiện tại. Cặp `billId` và `personId` cùng tài khoản xác định một thẻ. Lặp thao tác lưu phải trả đúng mã thẻ và thời điểm lưu đã có, kể cả khi request đầu đã ghi thành công nhưng trình duyệt mất kết nối.
- `sort` mặc định là `recent`. `oldest` xếp theo khoản được lưu lâu nhất trong bản demo, `amount` xếp số tiền giảm dần và `reminders` xếp số lần nhắc giảm dần. Khi bằng nhau, ưu tiên khoản lưu mới hơn, sau đó dùng mã khoản để ổn định thứ tự.
- Phạm vi đề xuất là phiên demo đã xác thực. Việc cho người ngoài phiên mở link bill cần một quyết định riêng về dữ liệu được phép hiển thị.

### Ví dụ phản hồi

`GET /api/v1/bills/ca-phe` trả bill bên dưới. Tên trường và kiểu dữ liệu bám frontend, tiền là số nguyên VND.

```json
{
  "id": "ca-phe",
  "title": "Cà phê",
  "owner": "Linh",
  "note": "Chia đều cho ba người",
  "total": 255000,
  "people": [
    { "id": "lan", "name": "Lan", "amount": 85000, "paid": false, "reminders": 3 },
    { "id": "linh", "name": "Linh", "amount": 85000, "paid": true, "reminders": 0 },
    { "id": "minh", "name": "Minh", "amount": 85000, "paid": false, "reminders": 0 }
  ]
}
```

`PUT /api/v1/me/debts/ca-phe/lan` dùng URL và phiên để xử lý, với body rỗng. Phản hồi của thao tác lưu là một thẻ như sau. API danh sách trả mảng chứa các thẻ cùng cấu trúc. `savedAt` là Unix timestamp tính bằng mili giây.

```json
{
  "id": "ca-phe:lan",
  "billId": "ca-phe",
  "personId": "lan",
  "title": "Cà phê",
  "recipient": "Linh",
  "amount": 85000,
  "savedAt": 1795996800000,
  "reminders": 3
}
```

### Mã lỗi và cách frontend hiển thị

| HTTP | `code` đề xuất | Hành vi |
| --- | --- | --- |
| `401` | `SESSION_REQUIRED` | Yêu cầu mở lại phiên demo. |
| `403` | `SHARE_NOT_ALLOWED` | Báo phần này không thuộc tài khoản đang thử. |
| `404` | `BILL_NOT_FOUND` hoặc `SHARE_NOT_FOUND` | Báo bill hoặc phần tiền không còn truy cập được. |
| `409` | `SHARE_CLOSED` | Báo phần này đã thanh toán hoặc không còn mở. |
| `400` | `INVALID_SORT` | Giữ danh sách đang thấy và báo cách sắp xếp không hợp lệ. |
| `503` | `SERVICE_UNAVAILABLE` | Giữ nguyên màn hình và cho thử lại. |

Ví dụ lỗi trả JSON `{"code":"SHARE_CLOSED","message":"Phần này đã được thanh toán."}`. Bấm **Ghi nợ** chỉ chuyển tiến trình sang **Đang làm**. Frontend mở **Cần trả** và làm nổi thẻ sau khi nhận kết quả lưu. Nếu lưu thành công nhưng lần tải danh sách sau đó lỗi, thử tải danh sách lại hoặc gửi lại thao tác lưu theo cùng mã phần.

**Kịch bản nghiệm thu chung:** Đăng nhập phiên Payer của Lan, mở bill Cà phê và lưu phần **85.000 ₫**. Tải lại rồi kiểm tra có đúng một khoản. Gửi lại cùng thao tác và kiểm tra mã khoản cùng `savedAt` giữ nguyên. Thử lưu phần Minh bằng phiên Lan để kiểm tra quyền. Dùng thêm các khoản **Vé xem phim** và **Taxi** để kiểm tra ba cách sắp xếp trên cùng bộ dữ liệu.

## Bản frontend đang chạy

Frontend gọi các phương thức bất đồng bộ trong `frontend/src/lib/demo.ts`. Đây là hợp đồng dữ liệu của bản thử, dùng để đối chiếu trước khi chọn đường dẫn HTTP với backend.

| Luồng | Dữ liệu vào | Kết quả frontend sử dụng |
| --- | --- | --- |
| Mở bill và ghi nợ | Mã bill, mã phần trả, lựa chọn sắp xếp | Bill và các phần trả, thẻ nợ gồm mã khoản, tên, người nhận, số tiền, thời điểm lưu và số lần nhắc. |
| Chuyển tiền từ QR | Dữ liệu QR đã đọc trong trình duyệt, nội dung yêu cầu, thông tin đã duyệt | Thẻ xác nhận gồm người nhận, số tiền, nội dung và mã tham chiếu. Sau xác nhận, frontend nhận biên lai mô phỏng. |
| Hóa đơn nhóm | Bản nháp, mã bill, mã thành viên | Bill đã lưu, link của bill, trạng thái thành viên và số lần nhắc. |

Dữ liệu mẫu gồm bill **Cà phê · 255.000 ₫** với phần của Lan **85.000 ₫**, QR **Điện nước An Bình · 428.000 ₫** và bản nháp **Ăn tối · 360.000 ₫**. API thật cần xác định danh tính Payer theo phiên. Demo hiện chuyển mã phần đã chọn để minh họa.

Nếu yêu cầu lỗi, hàm trả lỗi để UI hiển thị lý do tại màn hình hiện tại. Frontend chuyển bước dịch vụ sang hoàn thành sau khi nhận kết quả. Khi bắt đầu lại hoặc đổi luồng đang chờ, frontend hủy yêu cầu cũ qua `AbortSignal`. Backend cần duy trì tính lặp an toàn cho lưu nợ và xác nhận chuyển khoản khi nhận lại yêu cầu đã hoàn tất.

### Các điểm vào bổ sung khi đối chiếu Figma

- Hai máy dùng chung màn hình chính điện thoại, trang ví và khay hỏi Agent. Cần thu lấy bill do máy hiện tại tạo. Cần trả lấy danh sách lưu riêng theo vai trò demo. Các số dư và trả lời thống kê hiện lấy từ dữ liệu mẫu trong trình duyệt.
- Màn số dư, thống kê và danh sách hóa đơn cần được nối theo tài khoản khi backend có phiên người dùng. Bốn tiện ích ví trên trang chủ được minh họa như trong Figma.
- Luồng chia sẻ tạo và sao chép link rồi mô phỏng bấm Dán và Gửi trong Tin nhắn của Linh. Luồng nhắc trả có màn xác nhận trước khi gọi dịch vụ. Việc gửi tin và nhắc trả đang nằm trong demo.
- Các trạng thái Figma dùng chung thành phần, ví dụ khay Agent đổi phản hồi tùy màn hiện tại và danh sách Cần trả đổi cách sắp xếp. Mỗi biến thể thiết kế có thể dùng chung một màn React.
