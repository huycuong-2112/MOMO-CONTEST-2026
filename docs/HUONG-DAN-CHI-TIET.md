# Hướng dẫn chi tiết MoCare

MoCare là trợ lý AI cho thanh toán nhóm. Demo có máy riêng cho từng người dùng, gồm ba luồng chuyển tiền từ QR trên màn hình, chia hóa đơn nhóm và quản lý khoản cần trả. Cột hướng dẫn của demo theo dõi từng bước để ban giám khảo nhìn được thao tác của người dùng và phản hồi của hệ thống.

- [Cấu trúc dự án](PROJECT-STRUCTURE.md) ghi nơi đặt mã frontend, backend, AI và bộ đánh giá Agent.
- [Kế hoạch tích hợp backend](BACKEND-INTEGRATION.md) ghi thứ tự làm, dữ liệu cần thống nhất và tiêu chí nghiệm thu.
- [Báo cáo nhánh LamNguyen](BAO-CAO-LAMNGUYEN.md) ghi những việc đã làm, trạng thái từng tiêu chí AC, kết quả kiểm thử và phần còn thiếu.
- [Gắn API AI](AI-AGENT.md) hướng dẫn thay bộ luật có sẵn bằng mô hình của nhóm.
- [Prototype Figma](https://www.figma.com/proto/60FhU9wo9tetg0vLQuo0x6/Pay-Agent?page-id=0%3A1&node-id=2-374&starting-point-node-id=2%3A374&scaling=contain) là tham chiếu cho màn hình và kịch bản bấm thử.

## Chạy backend

Dùng Python 3.12. Từ thư mục gốc của repo, chạy các lệnh sau.

Windows (PowerShell):

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m uvicorn --factory src.main:create_app --port 8010
```

Linux hoặc macOS:

```bash
cd backend
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m uvicorn --factory src.main:create_app --port 8010
```

Xem tài liệu API tại http://127.0.0.1:8010/docs. Dữ liệu nằm trong `backend/data/pay-agent.db` và không đưa lên Git. Để chạy test backend, vào thư mục `backend` rồi dùng Python trong `.venv` để chạy `python -m pytest`.

Backend chạy được ngay với bộ luật có sẵn, chưa cần API AI. Muốn dùng Groq, chạy `python -m src.ai.setup_groq` trong thư mục `backend` bằng Python của `.venv`. Xem [cách gắn API AI](AI-AGENT.md).

## Chạy frontend

Dùng Node.js 24 và npm. Giữ backend đang chạy, mở cửa sổ dòng lệnh khác tại thư mục gốc của repo rồi chạy các lệnh sau.

```powershell
cd frontend
npm ci
npm run dev
```

Mở http://localhost:5173. Lúc đầu không có máy nào bật. Danh sách **Người dùng** phía trên lấy từ database. Bấm một tên để bật hoặc tắt máy của người đó, và có thể bật nhiều máy cùng lúc. Tắt rồi bật lại vẫn giữ màn đang xem, nhưng tải lại trang sẽ tắt hết các máy. Màn hình chính của mỗi máy hiện tên, ngân hàng, STK và số dư. Mở **MoCare** rồi kéo xuống **Thông tin của tôi** để xem toàn bộ hồ sơ.

Không ai cố định là Owner hay Payer. **Vai chỉ tính theo từng bill:** người tạo bill là Owner, những người còn lại có phần trong bill là Payer. Một người có thể là Owner của bill này và Payer của bill khác. Khi mở bill, app ghi rõ vai của bạn trong bill đó.

Mọi máy đều tạo được bill. Chủ bill mặc định là người đang dùng máy và **mặc định có phần chia**. Nếu **Người chia** chưa có chủ bill, app tự thêm họ vào đầu danh sách. Ví dụ, trên máy Mai nhập `Lan, Cường` thì bill chia cho Mai, Lan và Cường. Ghi "tôi", "mình" hoặc "tớ" cũng được hiểu là người dùng máy. Giọng nói cũng làm như vậy. Để thu tiền một người hoặc không chia phần cho chủ bill, tích **Tôi không chia, chỉ thu tiền**, hoặc nói với Agent như `Tạo bill ăn trưa 100k. Nguyên là người phải trả, không có tôi`. Nếu câu nói chia không đều và không nêu phần của chủ bill, app sẽ hỏi lại. Form luôn hiện chủ bill và người trả để kiểm tra trước. **Bill chỉ ghi tên**, chưa gắn với tài khoản và chưa gửi thông báo, kể cả khi tên đó có trong database. Người trả mở link, chọn phần của mình rồi bấm **Ghi nợ**. Phần đó được gắn với họ và **tên trong bill đổi thành tên tài khoản**, kể cả khi bill ghi tên khác. Ví dụ, Hương Mai ghi nợ phần "Mai" thì tên đổi thành "Hương Mai". Ai ghi nợ trước thì nhận phần đó, và mỗi người chỉ nhận một phần trong một bill. Nếu bill có phần ghi đúng tên mình, hãy chọn phần đó. Trả tiền mà chưa ghi nợ thì chỉ được gắn khi đúng tên, khác tên là trả giúp và không đổi tên. Chỉ nhắc được người đã ghi nợ, và lời nhắc hiện trong app **Thông báo**. Bill cũ giữ nguyên người đã gắn.

Bảng hướng dẫn và **Tiến trình kỹ thuật** mặc định ẩn. Bấm **Cách dùng** ở đầu trang để bật hoặc tắt, trình duyệt sẽ nhớ lựa chọn này. Nút **Bắt đầu lại** cũng nằm ở đầu trang.

### Quản lý người dùng

Bấm **Dữ liệu người dùng** ở đầu trang để thêm, sửa hoặc xóa người dùng demo. Mỗi người có tên, số dư, số điện thoại, email, ngân hàng, số tài khoản và ghi chú. Bấm **+ Thêm thông tin** để tự đặt thêm ô, ví dụ Lớp hoặc Địa chỉ (tối đa 10 ô). Chọn một người để xem khoản phải thu, khoản chưa trả, số bill và 10 giao dịch gần nhất. Bấm **Mở máy** để dùng máy của người đó. Bill không tự tạo thêm người dùng.

- **Lấy thông tin từ QR:** kéo thả ảnh vào bất cứ đâu trong bảng, dán ảnh hoặc bấm ô QR để chọn. App điền ngân hàng, STK và điền tên nếu QR có tên mà ô Tên đang trống. Dữ liệu chỉ được lưu khi bạn bấm lưu. Nếu tài khoản đã thuộc về người khác, app có nút mở người đó. App không lấy số tiền, nội dung hay số thẻ.
- **Điền dữ liệu mẫu** tạo đủ 7 người mẫu, điền ô trống của người trùng tên và của những người chưa từng được sửa. Nút này không đổi số dư của người đã có. Toàn bộ thông tin mẫu là giả, STK bắt đầu bằng `DEMO`.
- **QR nhận tiền** tạo VietQR từ ngân hàng và STK đã lưu, có thể kèm số tiền và nội dung. Nếu STK không bắt đầu bằng `DEMO`, app sẽ cảnh báo trước, vì QR chứa STK thật có thể dùng để chuyển tiền thật trong app ngân hàng.
- Số dư bạn sửa cũng là số dư khi **Bắt đầu lại**. Nếu số dư thay đổi sau khi mở form, số dư bạn sửa sẽ không được lưu đè lên.
- **Bắt đầu lại** giữ người dùng đã nhập, đã sửa hoặc đã điền mẫu, nhưng xóa bill và giao dịch. Người chỉ xuất hiện trong bill và chưa được sửa sẽ bị xóa.
- Không đổi được tên người đã có trong bill. Không xóa được người đã có bill hay giao dịch. Không đổi tên hoặc xóa được Lan vì dữ liệu mẫu cần người này.
- Dữ liệu thuộc riêng từng hồ sơ trình duyệt. Nếu xóa dữ liệu trang web của trình duyệt, bạn sẽ không mở lại được danh sách qua app. Dữ liệu vẫn nằm trong `backend/data/pay-agent.db` và không được mã hóa, nên chỉ nhập dữ liệu demo.

### Tiện ích trong ví

Mở ví **MoCare** trên một máy để dùng bốn nút này. Mọi giao dịch đều là mô phỏng nhưng cập nhật số dư trong database.

- **Chuyển tiền:** có hai chế độ. **Nhập tay** gồm ngân hàng, STK, số tiền và nội dung. Bước xác nhận hiện tên người nhận nếu khớp cả ngân hàng và STK trong database. Nếu không khớp ai, app **từ chối chuyển**. **Quét QR** đọc ảnh như phần dưới. Khi máy khác đang mở **Nhận tiền**, bấm **Quét QR trên máy khác** để quét thẳng.
- **Nhận tiền:** hiện QR từ ngân hàng và STK của chính người đó. Có thể thêm số tiền và nội dung rồi bấm **Tạo QR**. Người chưa có STK cần thêm trong bảng **Dữ liệu người dùng**. Nếu STK không bắt đầu bằng `DEMO`, app hỏi trước khi tạo QR.
- **Nạp tiền:** cộng thẳng vào số dư, cũng được giữ khi **Bắt đầu lại** như khi sửa số dư trong bảng **Dữ liệu người dùng**. Gửi lại vì lỗi mạng không bị cộng hai lần.
- **Lịch sử:** mặc định chỉ hiện giao dịch **từ lúc mở web**, nên tải lại trang thì danh sách trống. **Tất cả** hiện 100 giao dịch mới nhất đã lưu. Chỉ **Bắt đầu lại** mới xóa giao dịch. Sửa số dư trong bảng **Dữ liệu người dùng** không tạo giao dịch.

### Tạo bill bằng MoCare

Mở MoCare rồi nhắn yêu cầu, ví dụ: *"Tạo bill 300k cho tôi, Cường 1 và Nguyên 2, Cường 1 200k, Nguyên 2 50k, còn lại của tôi"*. App hiện **bản nháp** để kiểm tra, có nút **Sửa chi tiết** và **Hủy**. Bấm **Xác nhận tạo bill** thì bill mới được lưu. Hãy gửi link cho người trả. Không nói tên thì bill tên là "Bill nhóm". Thiếu thông tin thì Agent hỏi thêm. Số tiền riêng từng người và câu bổ sung cần Groq. Bộ luật chỉ hiểu câu chia đều.

### Đoạn chat với MoCare

Mỗi người có một đoạn chat riêng, dùng chung cho mọi khay MoCare trên máy của họ. Đoạn chat được lưu trong database nên **tải lại trang vẫn còn**, gồm cả bản nháp bill và biên lai kèm mã giao dịch. App giữ 40 lượt gần nhất. Bấm **Xóa đoạn chat** để xóa. **Bắt đầu lại** hoặc xóa người dùng cũng xóa đoạn chat. Thẻ chuyển tiền chưa xác nhận không được giữ khi tải lại trang. Nội dung không được mã hóa trong database.

### Mic

Bấm mic rồi nói. Trên **Chrome và Edge**, app dùng giọng nói có sẵn của trình duyệt: chữ hiện ngay trong lúc nói, không cần key, âm thanh được gửi tới dịch vụ của hãng trình duyệt (Google hoặc Microsoft). Trên Brave, Firefox, trình duyệt không hỗ trợ, hoặc khi dịch vụ đó lỗi mạng, app tự chuyển sang ghi âm tối đa 30 giây rồi nhờ Groq `whisper-large-v3-turbo` chuyển thành chữ. Chữ chỉ được điền vào ô nhập để bạn **xem lại trước khi gửi**. App không lưu đoạn ghi âm.

### Trình duyệt trong máy demo

Sao chép link bill ở một máy. Trên máy khác, mở **Trình duyệt** rồi bấm **Dán link và mở**, hoặc dán vào ô địa chỉ. Nút **Mở hóa đơn** trong tin nhắn cũng mở link ở đây. Chọn phần của bạn để xem QR, ghi nợ hoặc trả tiền ngay trên trang. Owner mở được trang quản lý. Bấm **Quay lại** thì về đúng đoạn chat vừa mở link, vẫn còn tin đang soạn, QR đính kèm và chỗ đang đọc. Tải lại cả trang thì tin đang soạn sẽ mất, còn tin đã gửi vẫn được lưu. Trình duyệt này chỉ mở link bill của app trong cùng phiên, không tải website bên ngoài.

### Chỉ chuyển cho người đã khai báo

App chỉ chuyển tiền tới: người dùng có **đúng ngân hàng và STK** trong database, người nhận của bill có trong database, và một người nhận mẫu là **Điện nước An Bình**. QR mẫu phải khớp cả tên, số tiền, nội dung và mã. Người khác bị từ chối ở bước chuẩn bị và cả lúc xác nhận.

### Nhắn tin giữa người dùng

Trên một máy, mở **Tin nhắn**, bấm **+** rồi chọn một người trong database. Cuộc trò chuyện hiện trong danh sách sau khi có tin đầu tiên. Máy người nhận tự cập nhật và hiện số tin chưa đọc ở nút tên, biểu tượng **Tin nhắn** và danh sách. Lời nhắc của app nằm riêng trong **Thông báo**, có số chưa đọc riêng. Mở cuộc trò chuyện sẽ đánh dấu tin đã đọc.

- Sau khi sao chép link bill, bấm **Mở Tin nhắn**, chọn người nhận rồi bấm gửi. Link được điền sẵn trong khung nhập. Cũng có thể tự dán link bill vào tin nhắn. Người nhận có nút **Mở hóa đơn**. Link khác chỉ hiện thành chữ.
- **Gửi mã QR:** khung chat chỉ có nút gửi. Hãy kéo thả ảnh vào màn trò chuyện hoặc dán ảnh. Có thể kéo thẳng QR đang hiện trên máy khác trong cùng trang. Để gửi QR của mình, mở **Nhận tiền**, bấm **Tải ảnh QR** rồi thả ảnh vào chat. App cho xem trước, bấm gửi thì QR mới được gửi. Người nhận bấm vào mã để xem lớn, hoặc bấm **Chuyển tiền** để kiểm tra rồi xác nhận.
- **Bong bóng MoCare** luôn có trong cuộc trò chuyện. Nhắn hoặc nói yêu cầu, ví dụ **"Quét mã QR trên màn hình"** hay "xem giúp mình cái mã bên kia vừa gửi". Groq hiểu yêu cầu nếu bạn đã đồng ý, nếu không thì bộ luật nhận ra một số mẫu câu. Cũng có thể bấm nút quét. Sau đó app lấy các ảnh **đang hiện trên máy đó lúc bạn gửi**, đọc mã rồi hiện kết quả trong khay. Khay được bỏ ra khỏi ảnh quét nên không che mã. Mã bị cuộn khuất, hoặc chỉ hiện một phần đến mức không đọc được, thì không tính. Nhắn "Chuyển tiền" hay "Trả tiền QR" cũng quét lại những gì đang hiện. **Bạn luôn phải bấm chọn mã, kể cả khi chỉ có một mã**, rồi app mới kiểm tra và hiện thẻ, có nút **Hủy**. Khi trả bill, thẻ và biên lai ghi rõ đang trả phần của ai và có phải trả giúp không. Nếu mã chưa có số tiền, Agent sẽ hỏi. Muốn cập nhật danh sách mã, hãy quét lại.
- Ảnh chỉ được đọc trong trình duyệt. Database chỉ lưu nội dung mã QR, và máy nhận vẽ lại mã từ nội dung đó. Chỉ gửi được VietQR số tài khoản và QR do app tạo. App từ chối QR Wi-Fi, liên kết và số thẻ. Nếu STK không bắt đầu bằng `DEMO`, app cảnh báo vì mã có thể dùng để chuyển tiền thật.
- Tin nhắn được lưu trong database và còn nguyên khi tải lại trang. **Bắt đầu lại** xóa mọi tin nhắn. Xóa một người dùng cũng xóa tin nhắn của họ với người khác.
- Nội dung tin nhắn không ghi vào nhật ký và không mã hóa trong database. Khi bật Groq và câu hỏi cần tới tin nhắn, app có thể gửi các tin bạn gửi hoặc nhận cho Groq. **Chỉ dùng dữ liệu giả.**
- Tab Tin nhắn chỉ có cuộc trò chuyện giữa người dùng trong database, không có đoạn chat mẫu.

### Đưa QR bên ngoài vào

Bấm **Quét QR** trong ví hoặc **Đưa ảnh QR vào** trong khay MoCare. Sau đó chọn, kéo thả hoặc dán ảnh PNG, JPG hay WebP, tối đa 10 MB. App đọc được VietQR chuyển tới tài khoản hoặc thẻ và QR do chính app tạo. Nếu ảnh có nhiều mã, hãy chọn mã cần dùng (app đọc tối đa 5 mã).

- Ảnh chỉ được đọc trong trình duyệt. Backend nhận nội dung QR để kiểm tra, và không gửi nội dung này cho AI.
- Khi bấm **Tiếp tục**, DB trên máy chạy backend lưu tên người nhận, ngân hàng, số tài khoản, số tiền và nội dung. Với thẻ, DB chỉ lưu 4 số cuối.
- Không sửa được số tiền và nội dung có sẵn trong QR. Nếu QR không có số tiền, bạn cần nhập.
- App tìm tên theo **cả ngân hàng và số tài khoản** trong database của phiên. Nếu tìm thấy, app hiện tên, và khi xác nhận sẽ cộng tiền demo cho người đó. Nếu không tìm thấy, app **từ chối chuyển**, kể cả khi QR có ghi tên. QR số thẻ luôn bị từ chối vì app không lưu số thẻ để đối chiếu.
- App không tra cứu ở ngân hàng, nên tên người nhận luôn là **chưa xác minh với ngân hàng**. Nếu tên trong QR khác tên trong database, app sẽ cảnh báo. QR không bị lỗi không có nghĩa là người nhận đáng tin.
- Chuyển tiền là mô phỏng và chỉ thay đổi số dư demo. App chưa hỗ trợ QR cửa hàng và QR riêng của MoMo, và không tự mở liên kết trong QR.

Bấm **Cách dùng** để mở ba kịch bản: **Chuyển tiền QR ngay trên màn hình**, **Tự động tạo bill** và **AI quản lý các khoản thu chi**. Bấm vào một tính năng sẽ làm mới tiến trình và đưa máy đang chọn về màn hình chính. **Thử tạo bill** mở form trống ở chế độ giọng nói. Ở kịch bản thu chi, bấm **Tôi còn nợ ai?** hoặc **Ai còn nợ tôi?**. Phần **Tiến trình kỹ thuật** hiện đúng các bước backend đã chạy: xét quyền, AI hiểu câu hỏi, tool được gọi, dữ liệu nhận được và kết quả kiểm chứng. Với bill, phần này hiện những gì AI trích xuất và cách code chia tiền. Khi dùng thử qua URL ngoài máy local, tính năng mic cần HTTPS và quyền truy cập mic của trình duyệt. Các nút gợi ý trong khay Agent chỉ hiện ở lần đầu mở khay trên mỗi máy, và hiện lại sau khi bấm **Bắt đầu lại**. Ở lần đầu đó, màn Tiền điện nước và phần tiền chưa trả của bill có nút **Thử QR trên màn hình này**, trừ khi bạn là chủ bill. Bấm nút sẽ gửi luôn câu mẫu cho Agent, rồi bạn chọn mã và xác nhận thì tiền mới được chuyển.

Sau khi cài Google Chrome, dùng `npm test` để chạy kiểm thử trình duyệt và `npm run build` để tạo bản build trong `frontend/dist/`. Test tự bật backend bằng `backend/.venv` với cơ sở dữ liệu riêng, dùng cổng 4173 và 8011. Nếu muốn dùng Chromium của Playwright thay cho Chrome, chạy `npx playwright install chromium` và đặt biến môi trường `PLAYWRIGHT_CHANNEL=chromium`.

Frontend gọi `/api` qua proxy tới `http://127.0.0.1:8010`. Đặt biến `PAY_AGENT_API` nếu backend dùng địa chỉ khác. Sau khi chạy `npm run build` và khởi động lại backend, có thể mở cả web và API tại http://127.0.0.1:8010.

Backend lưu hóa đơn, khoản nợ và giao dịch mô phỏng. Trình duyệt chỉ giữ token của phiên demo, nên link bill dùng được trong cùng hồ sơ trình duyệt. Mỗi lần chuyển mô phỏng sẽ trừ vào số dư demo. **Bắt đầu lại** tạo phiên mới với bill mẫu Taxi và giữ người dùng đã nhập. Khi khởi động, backend dọn phiên quá 7 ngày, trừ phiên có người dùng được nhập hoặc sửa.
