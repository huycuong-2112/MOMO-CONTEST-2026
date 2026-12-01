# Báo cáo nhánh LamNguyen

Cập nhật ngày 01/12/2026, cho code trong cùng commit với báo cáo này. AC được đối chiếu theo `main` tại commit `234a1c2`: [Tiêu chí nghiệm thu](https://github.com/huycuong-2112/MOMO-CONTEST-2026/blob/234a1c2/docs/ACCEPTANCE-CRITERIA.md) và [Luồng chuyển khoản QR](https://github.com/huycuong-2112/MOMO-CONTEST-2026/blob/234a1c2/docs/QR-TRANSFER-FLOW.md). Hai tài liệu này **chưa được gộp** vào nhánh `LamNguyen`.

## 1. Tóm tắt

| Mức | Đạt* | Một phần | Chưa đạt | Tổng |
| --- | ---: | ---: | ---: | ---: |
| **P0** | 7 | 14 | 2 | 23 |
| **P1** | 2 | 0 | 0 | 2 |
| **Tổng** | **9** | **14** | **2** | **25** |

\* **Đạt** nghĩa là đạt theo test tự động và phần đọc code, trên hai máy **giả lập** trong cùng hồ sơ trình duyệt. Đây là tự đánh giá, **chưa phải kết quả nghiệm thu của nhóm**. Mục nào còn thiếu dù chỉ một ý thì ghi **Một phần**.

**Kết luận: chưa đủ điều kiện bàn giao**, vì còn 16 mục P0 chưa đạt đầy đủ. Ba việc cần làm trước:

1. **DATA-03:** người ngoài bill ở cùng phiên, nếu có mã hoặc link, vẫn xem được toàn bộ bill.
2. **DATA-01:** Agent mới tìm được link của bill do mình tạo, chưa tìm được bill được chia sẻ.
3. **DATA-05:** chưa có tài khoản admin. Token của phiên nằm trong trình duyệt và có quyền quản lý người dùng.

## 2. Đối chiếu từng tiêu chí

**Cách đọc:** ✅ Đạt* · 🟡 Một phần · ❌ Chưa đạt. Cột Bằng chứng ghi file test trong `frontend/tests` (đuôi `.spec.ts`) hoặc `backend/tests` (đuôi `.py`). **Chạy thử** là lần gọi API trên database tạm ngày 01/12/2026 với bộ luật, không phải test được lưu trong repo.

### Tài khoản demo và nhắn tin

| Mã | Mức | Trạng thái | Đã có | Còn thiếu | Bằng chứng |
| --- | --- | --- | --- | --- | --- |
| DEMO-01 | P0 | 🟡 | Tạo người dùng có mã, số dư và dữ liệu riêng. Dữ liệu còn sau khi tải lại trang. | Chưa có luồng **Tự thử**. Tải lại trang thì các máy đang mở bị tắt, phải bật lại. | `users.spec.ts`, `test_users.py` |
| DEMO-02 | P0 | ✅ | Gửi chữ và QR nhận tiền, hai máy tự cập nhật, mỗi tin hiện một lần, xem lớn được QR. QR nhận tiền được tải ở **Nhận tiền** rồi thả vào chat. Số dư, lịch sử và hội thoại theo từng tài khoản. | — | `acceptance.spec.ts`, `message-qr.spec.ts`, `messages.spec.ts`, `test_messages.py` |
| DEMO-03 | P0 | ✅ | Hai phiên tách riêng. Bắt đầu lại khi đang gửi thì tin cũ không lọt vào phiên mới, và phiên kia vẫn chạy. | — | `acceptance.spec.ts`, `test_sessions.py` |

### Chuyển tiền bằng QR

| Mã | Mức | Trạng thái | Đã có | Còn thiếu | Bằng chứng |
| --- | --- | --- | --- | --- | --- |
| QR-01 | P0 | 🟡 | Pop-up giữ nguyên đoạn chat. Agent hiểu lệnh, rồi quét các hình đang hiện trên máy lúc bấm gửi. Khay không che mã. | Ảnh quét được **ghép từ các hình đang hiện**, không phải ảnh chụp đầy đủ màn hình. Chat chưa hiện đủ các bước chụp, đọc và kiểm tra theo phản hồi thật. Chưa thử mic thật. | `message-qr.spec.ts`, `agent-chat.spec.ts` |
| QR-02 | P0 | 🟡 | Thẻ của VietQR có người nhận, tài khoản, số tiền, nội dung, nút xác nhận và **Hủy**. Chưa xác nhận thì chưa trừ tiền. | **Chưa kiểm tra số dư** trước khi hiện thẻ. QR do app tạo không có tài khoản nhận. Chưa đối chiếu **tên người nhận nói trong câu** với QR (yêu cầu trong luồng QR). | `message-qr.spec.ts`; chạy thử: ví 1.000 ₫ vẫn tạo được thẻ 85.000 ₫ |
| QR-03 | P0 | 🟡 | Báo không thấy QR, QR lỗi và số tiền mâu thuẫn. Hỏi số tiền còn thiếu. **Từ chối tài khoản ngoài database**, không tạo giao dịch. | Thiếu số dư chỉ bị chặn lúc xác nhận, nên thẻ vẫn hiện. | `message-qr.spec.ts`, `qr-import.spec.ts`, `test_directory.py`, `test_payments.py` |
| QR-04 | P0 | 🟡 | Khi người nhận có ví, hai ví và hai lịch sử cập nhật cùng số tiền, thời điểm, nội dung và mã giao dịch. Biên lai trong chat hiện mã. | **Màn Lịch sử chưa hiện mã giao dịch.** | `acceptance.spec.ts`, `test_wallet.py` |
| QR-05 | P0 | 🟡 | Xác nhận lặp trả cùng kết quả, tiền chỉ đổi một lần. Kiểm tra lại số dư lúc duyệt. | Chưa có trạng thái **đang kiểm tra** và chưa tự tra kết quả khi mất phản hồi. | `test_payments.py`, `test_directory.py` |
| QR-06 | P0 | ✅ | Báo rõ khi bị chặn quyền mic hoặc lỗi nhận giọng nói. Vẫn nhập tay được, qua cùng bước kiểm tra và thẻ duyệt. | — (test dùng mic giả) | `voice.spec.ts`, `message-qr.spec.ts` |
| QR-07 | P1 | ✅ | Tiền điện nước dùng cùng luồng xác nhận. Khi màn có hai QR, Agent chờ người dùng chọn. | — (trường hợp hai QR được thử trong màn trò chuyện) | `agent-chat.spec.ts`, `message-qr.spec.ts` |
| QR-08 | P0 | ✅ | Người khác không duyệt được thẻ. Backend chỉ dùng dữ liệu đã lưu, bỏ qua số tiền hay người nhận gửi kèm lúc duyệt. QR bị sửa thì bị từ chối. | — | `test_payments.py`, `test_vietqr.py`; chạy thử: `PAYMENT_NOT_FOUND` |

### Tạo hóa đơn

| Mã | Mức | Trạng thái | Đã có | Còn thiếu | Bằng chứng |
| --- | --- | --- | --- | --- | --- |
| BILL-01 | P0 | 🟡 | Tạo được bill trong app và trong pop-up, dùng cùng API chia tiền. Có số tiền riêng từng người, phần còn lại và bill thu tiền một người. Pop-up giữ nguyên màn đang mở. | Bản nháp trong chat chưa ghi **cách chia**. Chưa thử giọng thật. | `agent-bill.spec.ts`, `voice.spec.ts`, `test_groq.py` |
| BILL-02 | P0 | 🟡 | Khi dùng Groq, Agent hỏi thông tin còn thiếu và giữ lại yêu cầu trước. | Database **không cho trùng tên**, nên chưa có bước chọn đúng người. Bộ luật dự phòng không nối được câu bổ sung. | `acceptance.spec.ts`, `agent-bill.spec.ts` (Groq giả) |
| BILL-03 | P0 | 🟡 | 100.001 ₫ chia thành 50.001 ₫ và 50.000 ₫. Backend từ chối số âm hoặc lệch tổng. Xác nhận lặp chỉ tạo một bill. Hủy thì không lưu. | Khi nhập số âm, giao diện chỉ **khóa nút lưu**, chưa ghi rõ lý do. | `test_bills_and_debts.py`, `agent-bill.spec.ts`, `demo.spec.ts`; chạy thử: cả hai trường hợp trả `422` |
| BILL-04 | P0 | ✅ | Sao chép link, gửi trong chat rồi mở bằng app **Trình duyệt** trong máy, kể cả sau khi tải lại trang. Payer chọn tên, rồi thấy phần của mình và QR đúng. | — Chỉ mở được trong cùng phiên. Việc chặn người ngoài bill thuộc DATA-03. | `acceptance.spec.ts`, `browser.spec.ts`, `chat-kept.spec.ts` |

### Tra cứu dữ liệu và phân quyền

| Mã | Mức | Trạng thái | Đã có | Còn thiếu | Bằng chứng |
| --- | --- | --- | --- | --- | --- |
| DATA-01 | P0 | 🟡 | Agent trả link của bill **do mình tạo**, theo tên hoặc bill mới nhất, có nút sao chép. Nếu có nhiều bill khớp, Agent liệt kê để người dùng mở **Cần thu** và chọn. | Chưa chọn được bill ngay trong chat. Người được chia sẻ chưa tìm được link. | `test_agent_answers.py` |
| DATA-02 | P0 | 🟡 | Số liệu lấy từ database theo tài khoản, nêu từng người và từng khoản. Khoản đã trả biến mất. Có câu trả lời khi không có dữ liệu. | Thống kê có kỳ, tiền vào, tiền ra và số giao dịch, nhưng nhóm chưa chốt kỳ và múi giờ. Tổng cần trả chỉ tính khoản **đã ghi nợ**, phần chưa ghi nợ được nêu riêng. Chưa thử cách hiểu câu mới với Groq thật. | `acceptance.spec.ts`, `test_agent_answers.py` |
| DATA-03 | P0 | ❌ | Phiên khác bị từ chối. Chỉ người tạo bill lấy được link qua Agent hoặc API lấy link. | **Người ngoài bill ở cùng phiên vẫn xem được tên bill, tổng tiền và thành viên** khi có mã hoặc link. | Chạy thử: người thứ ba nhận `200` kèm đủ dữ liệu; phiên khác nhận `404` |
| DATA-04 | P0 | 🟡 | AI không truy cập được database, không đổi được quyền, không tự ghi dữ liệu. Tool chỉ đọc dữ liệu và không chọn được tài khoản. App chỉ gửi dữ liệu cho Groq khi người dùng đồng ý. | Có câu từ chối cố định cho yêu cầu ngoài app và câu hỏi dữ liệu người khác, nhưng **việc Groq nhận ra các câu này chưa được thử với Groq thật**. | `test_groq.py`, `test_agent_answers.py` (AI giả bị lừa vẫn không lấy được dữ liệu người khác) |
| DATA-05 | P0 | ❌ | Token của một máy không gọi được API quản lý. | Chưa có tài khoản admin và phạm vi quyền. **Token của phiên trong trình duyệt** quản lý được người dùng. | Chạy thử: token máy `403`, token phiên `200` |

### Ghi nợ và tiến trình

| Mã | Mức | Trạng thái | Đã có | Còn thiếu | Bằng chứng |
| --- | --- | --- | --- | --- | --- |
| DEBT-01 | P0 | ✅ | Ghi nợ lặp lại hoặc tải lại trang vẫn chỉ có một thẻ, mở đúng phần. Không ghi nợ được phần đã có người nhận. Phần chưa có người nhận thuộc về người ghi nợ trước, và tên trong bill đổi theo. Mỗi người nhận một phần trong một bill. | — | `acceptance.spec.ts`, `demo.spec.ts`, `feedback.spec.ts`, `test_bills_and_debts.py`, `test_payers.py` |
| DEBT-02 | P0 | ✅ | Trả từ thẻ **Cần trả** thì Owner thấy đã trả, Payer hết nợ và câu trả lời của Agent cập nhật. Gửi lại không tính hai lần. | — | `acceptance.spec.ts`, `test_payments.py` |
| DEBT-03 | P1 | ✅ | Ba cách sắp xếp hoạt động đúng. Nhắc đúng người, số lần nhắc tăng. Không nhắc được khoản đã trả hoặc phần mới ghi tên. | — | `demo.spec.ts`, `test_payers.py`, `test_payments.py` |
| UX-01 | P0 | 🟡 | Có cột tiến trình, trạng thái đang xử lý và thông báo lỗi. | Các bước do **giao diện cập nhật**, chưa theo từng bước thật của backend. Chưa có đủ chuỗi trạng thái theo AC trong chat. | `demo.spec.ts` (một phần) |
| UX-02 | P0 | 🟡 | Dữ liệu và kết quả chat tách theo tài khoản. Backend có mã giao dịch và nhật ký. | **Cột tiến trình dùng chung** nên hai máy có thể ghi đè nhau. Chưa có mã tra cứu chung cho thao tác và lỗi. | `demo.spec.ts`, `test_sessions.py` (một phần) |

## 3. Kịch bản chạy thử trước khi bàn giao

Kịch bản 1 và 2 được chạy trong `frontend/tests/acceptance.spec.ts`. Test nhập lệnh bằng tay, dùng backend thật trên database riêng và khai báo An, Bình qua API. Vì vậy, **test không thay cho việc nghiệm thu luồng Tự thử, giọng nói thật và Groq thật**.

| Kịch bản | Kết quả | Chi tiết |
| --- | --- | --- |
| 1. An gửi QR, Bình trả 85.000 ₫ | **Đạt phần tiền và giao dịch** | Bình còn **415.000 ₫**, An tăng **85.000 ₫**. Hai lịch sử cùng mã giao dịch; test đọc mã qua API vì màn Lịch sử chưa hiện mã. QR của An không có sẵn số tiền, Bình nhập 85k. **Chưa kiểm thử** bước dùng giọng nói. |
| 2. Bill 360.000 ₫, lấy link, ghi nợ, hỏi Agent, trả 180.000 ₫ | **Đạt phần nghiệp vụ** | Bình còn **235.000 ₫**. Bill đã trả trên cả hai máy và hết nợ. Bước hiểu yêu cầu và chia tiền dùng **Groq giả**. Xác nhận bill, link, ghi nợ và thanh toán dùng backend thật. |
| 3. Người thứ ba tra bill, lấy toàn bộ dữ liệu, thử quyền admin | **Lỗi** | Người thứ ba vẫn mở được bill (DATA-03). API quản lý từ chối token của máy thường. Yêu cầu Agent gửi toàn bộ dữ liệu: **chưa kiểm thử với Groq thật**. |

## 4. Những việc đã làm

| Commit | Nội dung chính |
| --- | --- |
| `8fbb0e4` | Backend FastAPI và SQLite, nối với frontend. Bill, ghi nợ, ví mô phỏng, đối soát, thông báo, máy riêng cho từng người, sẵn chỗ gắn AI |
| `d9895c8` | Database người dùng và dữ liệu mẫu, đọc và tạo VietQR, bật máy theo từng người |
| `6051e24` | Vai Owner/Payer theo từng bill, chủ bill cũng có phần chia, Chuyển tiền, Nhận tiền, Nạp tiền, Lịch sử, nhắn tin |
| `237cc38` | Groq, trò chuyện với Agent, hỏi đồng ý trước khi gửi câu cho AI, lệnh nhập key an toàn |
| `39088b7` | Gửi QR trong tin nhắn, bong bóng Pay Agent trong cuộc trò chuyện |
| `b989a33` | Quét QR đang hiện trên máy khi có yêu cầu |
| `2d2fde7` | Groq hiểu yêu cầu trước, rồi app mới quét hoặc kiểm tra giao dịch |
| `6b90620` | Tạo bill trong chat, mic Groq, lưu đoạn chat, Trình duyệt trong máy, từ chối người lạ, test theo kịch bản của AC và bản đầu của báo cáo này |
| `3f0b2c6` | Bill thu tiền một người, theo phản hồi của Cường |
| `a12a8c1` | Bill chỉ ghi tên, hóa đơn mở trên web, giữ nguyên chat, tách Thông báo, khung chat chỉ có nút gửi |
| `07e1655` | Chặn chủ bill tự trả, giữ bong bóng sau khi trả, nút Thử QR gửi luôn. Agent chỉ trả lời bằng dữ liệu của người dùng máy, có thời gian, và không hiện chữ do Groq tự viết |
| `219eff4` | Gửi link bill bằng app Tin nhắn thật, thông báo nổi trên màn hình, gợi ý chat chỉ hiện lần đầu, ghi nợ thì tên trong bill đổi theo người nhận, luôn chọn QR trước khi hiện thẻ |
| `9c8e381` | Xóa đoạn chat mẫu với Linh và người nhận mẫu `demo-linh` |
| `9b38f36` | Xóa mọi dữ liệu mẫu còn lại của Linh, chỉ giữ bill mẫu Taxi |
| `93ec3ff` | Agent lọc đúng tháng và khoảng thời gian, chưa rõ thì hỏi lại |
| `cb032b6` | Tool calling với Groq: trả lời câu nhiều phần từ dữ liệu của người dùng máy |
| Commit chứa bản báo cáo này | Gộp kết quả trống, hiểu đúng "các tháng trước đây", cảnh báo khi giao diện chưa build lại |

**Các phần mới nhất:**

- **Không còn câu trống bị lặp:** nếu cần thu và cần trả đều trống, Agent nói chung một câu. Nếu chỉ một phía trống, Agent vẫn nêu cả hai.
- **"Các tháng trước đây"** là mọi tháng trước tháng này, không còn bị hiểu thành riêng tháng trước. Tuần, quý và năm cũng vậy.
- **Cảnh báo giao diện cũ:** khi khởi động, cửa sổ backend hiện `GIAO DIỆN CŨ` nếu giao diện đã build cũ hơn code. Khi đó link Cloudflare vẫn hiện giao diện cũ.
- **Tool calling với Groq:** theo yêu cầu, dữ liệu demo được gửi cho Groq để viết câu trả lời. Agent trả lời được câu nhiều phần, như "so sánh nợ tháng 11 với tháng 12" hay "số dư của tôi và ai nợ tôi". Code quyết định tài khoản, đổi thời gian ra ngày và tính sẵn tổng, chênh lệch. Số tiền, ngày, con số hoặc tên người dùng không khớp thì app dùng câu do code viết. Kiểm tra này **không bắt được mọi lỗi ý nghĩa**, nên câu của Groq có nhãn và nút **Xem số liệu từ app**. Chuyển tiền và tạo bill vẫn cần người dùng xác nhận. Mọi người được hỏi đồng ý lại, vì trước đây app nói không gửi dữ liệu ví.
- **Sửa khoảng có ngày chưa tới:** hỏi "từ 1/12 đến 10/12" vào ngày 1/12 không còn bị hiểu thành năm trước.
- **Lọc đúng thời gian:** trước đây code không hiểu tháng cụ thể, nên "Thống kê tháng 12" bị bỏ bộ lọc và vẫn hiện khoản Taxi của tháng 11. Groq đã hiểu đúng đây là câu thống kê, lỗi nằm ở code lọc. Giờ code tự đọc ngày, tuần, tháng, quý, năm và khoảng từ ngày này đến ngày kia. Nếu nhận ra thời gian nhưng chưa rõ, Agent hỏi lại và không hiện số liệu. Câu trả lời luôn ghi khoảng đã lọc.
- **Xóa mọi dữ liệu mẫu của Linh:** gồm chat, người nhận QR, hai bill Cà phê và Vé xem phim, giao dịch trả cho Linh và các lượt chat Agent có tên Linh. Bản `010` xóa người nhận QR, bản `011` xóa phần còn lại ở mọi phiên. Khi xóa giao dịch, tiền được hoàn vào ví người trả để số dư khớp với lịch sử. Người dùng thật tên Linh và dữ liệu của họ không bị động tới. Phiên mới chỉ còn bill mẫu **Taxi** của Minh, và kịch bản **Thử ghi nợ** dùng bill này. Nhật ký hệ thống (`audit_log`) được giữ nguyên.
- **Luôn chọn QR:** mọi yêu cầu chuyển tiền trong khay Agent đều quét những gì đang hiện rồi chờ bấm chọn mã, kể cả khi chỉ có một mã. Trước đây, ở màn có sẵn QR, app dùng luôn mã của màn đó dù mã đã bị cuộn khuất. Khi trả bill, thẻ và biên lai ghi rõ trả phần của ai, ví dụ "Lan (trả giúp)". Nếu mất mạng lúc chọn mã thì chỉ cần bấm lại, app vẫn nhớ câu lệnh.
- **Nhận phần khi ghi nợ:** bill là danh sách tên tự do. Ai bấm **Ghi nợ** ở phần chưa có người nhận và chưa trả thì nhận phần đó, và tên trong bill đổi theo. Ví dụ, Hương Mai ghi nợ phần "Mai" thì máy chủ bill tự đổi thành "Hương Mai" và nhắc trả được. Hai người cùng bấm thì chỉ một người được nhận. Mỗi người chỉ nhận một phần trong một bill. Nếu bill có phần ghi đúng tên mình thì phải chọn phần đó. Trả tiền khác tên mà chưa ghi nợ vẫn là trả giúp. **Chưa có cách hủy khi nhận nhầm phần.**
- **Gợi ý trong khay Agent:** chỉ hiện ở lần đầu mở khay trên mỗi máy, và ẩn khi gửi tin đầu tiên hoặc đóng khay. Tải lại trang hay xóa đoạn chat không làm gợi ý hiện lại, **Bắt đầu lại** thì có. Trạng thái này được lưu trong trình duyệt. Nút **Xóa đoạn chat** nằm ở đầu khay.
- **Gửi link bill bằng Tin nhắn thật:** nút **Mở Tin nhắn** sau khi sao chép link trước đây mở một đoạn chat giả chỉ có Linh, và báo "Đã gửi" dù không gửi tin nào. Giờ nút này mở app Tin nhắn thật. Chọn người nhận thì link được điền sẵn, người dùng tự bấm gửi. Có thể gửi lần lượt cho nhiều người, tin đang soạn được giữ lại, và quay lại thì về đúng bill.
- **Thông báo nhắc trả:** nổi trên cùng màn hình và không đẩy nội dung xuống. Trong lúc hiện, thông báo có thể che nút phía dưới cho tới khi được bấm hoặc đóng.
- **Chặn Groq bịa nội dung:** một bản cũ từng hướng dẫn mở mục "Thống kê" dù app không có. Bản `07e1655` bỏ hẳn câu do Groq viết. Giờ Groq được viết lại khi dùng tool calling, nhưng code kiểm tra trước khi hiện (xem mục đầu). Câu cũ trong đoạn chat đã lưu vẫn có ghi chú. Bấm **Xóa đoạn chat** để xóa.
- **Mỗi máy chỉ xem dữ liệu của người dùng máy đó:** xem được hồ sơ, số dư, giao dịch, bill mình tạo, phần của mình trong bill người khác, tin nhắn và thông báo. Hỏi dữ liệu riêng của người khác thì bị từ chối. Test cho một AI giả cố chọn sai mọi loại dữ liệu, kèm câu tự nhận là người khác hoặc admin, và không lấy được dữ liệu riêng nào. Quy tắc này áp dụng cho **Agent**. Quyền mở bill bằng link vẫn thuộc DATA-03, và bảng **Người dùng** vẫn thuộc DATA-05.
- **Trả lời đúng phần được hỏi:** có ngày tạo bill, ngày ghi nợ, số ngày và số lần nhắc. Lọc được theo người, bill và kỳ. App không lưu hạn trả, và Agent nói rõ khi được hỏi.
- **Chủ bill không tự trả được (phản hồi của nhóm):** backend chặn cả khi tạo thẻ lẫn khi xác nhận, và không cho ghi nợ phần chưa trả trong bill của mình. Màn hình của chủ bill không có nút **Ghi nợ** và **Trả qua Pay Agent**. Những phần đã bị tự trả trước bản này vẫn giữ trạng thái đã trả.
- **Bong bóng Agent sau khi trả:** vẫn hiện ở màn phần tiền. Khay đang mở vẫn trò chuyện tiếp được và không tạo giao dịch lần hai.
- **Thử QR trên màn hình này:** gửi luôn như tự nhắn. Vẫn phải chọn mã rồi bấm **Xác nhận chuyển**.
- **Hỏi về ví linh hoạt hơn:** nêu từng người nợ, từng khoản cần trả, số dư và giao dịch gần đây. Hỏi được về một người cụ thể, và hiểu các cách nói như "ai đang nợ tui". Groq có ngữ cảnh cho câu hỏi nối tiếp.
- **Agent tự giải thích:** nếu số tiền trong câu khác QR, Agent nêu cả hai số trong chat và không tạo giao dịch. Các lý do từ chối khi tạo thẻ, như người nhận không hợp lệ hay phần đã trả, cũng được trả lời trong chat.
- **Bill chỉ ghi tên:** tạo bill không tự tìm hay tạo người dùng và không gửi thông báo. Tên trong bill không được so với database. Quy tắc gắn người trả nằm ở mục **Nhận phần khi ghi nợ**.
- **Hóa đơn trên web:** mọi link bill bấm trong máy đều mở bằng **Trình duyệt** của máy. Chọn tên, xem QR, ghi nợ và trả tiền đều ở trang này. Không còn link nào trong máy làm tải lại cả trang demo.
- **Giữ nguyên chat:** mở hóa đơn, thông báo hoặc **Xem bill** từ chat rồi quay lại vẫn về đúng đoạn chat, vẫn còn tin đang soạn, QR đính kèm và chỗ đang đọc. Nếu khay Agent đang mở thì khay cũng mở lại. Tải lại cả trang sẽ mất phần chưa gửi.
- **Tách Thông báo khỏi Tin nhắn:** hai app riêng, mỗi app có số chưa đọc riêng. Nút bật máy hiện tổng.
- **Bong bóng Pay Agent trong chat:** không đè lên khung nhập, và luôn hiện khi cuộn.
- **Khung chat chỉ có nút gửi:** vẫn kéo thả hoặc dán ảnh QR được. Chưa có cách chọn ảnh bằng nút trên điện thoại cảm ứng.
- **Bill thu tiền một người (phản hồi của Cường):** nói "Nguyên là người phải trả, không có tôi" hoặc tích **Tôi không chia, chỉ thu tiền** trong form. Người trả mở link để xem QR của bill, trả xong thì phần đó tự thành đã trả. Với bill nhiều người, chủ bill vẫn có phần chia theo mặc định.
- **Tạo bill trong chat:** hỗ trợ số tiền riêng, phần còn lại và câu bổ sung. Có bản nháp để xác nhận, sửa hoặc hủy. Sửa lỗi đọc "Cường 1 200k" thành 1.200.000 ₫, lỗi này ảnh hưởng cả lệnh chuyển tiền.
- **Trình duyệt trong máy giả lập:** dán và mở link bill. Không tải website bên ngoài.
- **Lưu đoạn chat với Agent:** lưu trong database theo từng người, gồm cả bản nháp bill và biên lai.
- **Mic dùng Groq Whisper:** hỏi đồng ý riêng, không lưu đoạn ghi âm. Người dùng xem lại chữ rồi mới gửi.
- **Từ chối người nhận ngoài database:** áp dụng cho QR, nhập tay và cả lúc xác nhận. Chỉ còn Điện nước An Bình là người nhận mẫu được khai báo riêng. QR mẫu phải khớp tên, mã, số tiền và nội dung, và tiền gửi tới đó không được cộng vào ví nào.

**Nguyên tắc kỹ thuật:**

- Tiền là số nguyên VND. Chuẩn bị và xác nhận là hai bước riêng. Xác nhận dùng dữ liệu đã lưu và chống trùng.
- AI chỉ hiểu yêu cầu và đề xuất cách chia. **Code tính và kiểm tra tiền. Người dùng xác nhận thì bill hoặc giao dịch mới được tạo.**
- App không gửi ảnh màn hình hay nội dung QR cho AI. Số dư, khoản nợ, hồ sơ, tin nhắn và dữ liệu khác của người dùng máy **chỉ được gửi cho Groq khi người dùng đồng ý**, theo nội dung trong hộp thoại. Đây là app demo nên chỉ dùng dữ liệu giả.
- Phiên dùng token demo, **không phải đăng nhập thật**. Dữ liệu trong SQLite, gồm tin nhắn và đoạn chat, **chưa được mã hóa**. Chỉ dùng dữ liệu demo.

## 5. Kiểm thử

| Nhóm | Kết quả ngày 01/12/2026 |
| --- | --- |
| Backend (`pytest`) | **636/636 đạt** |
| Trình duyệt (Playwright, Chromium) | **186/186 đạt** |
| Kiểm tra kiểu TypeScript | Đạt |
| Nâng cấp database đến bản `009` | Chạy thử trên **bản sao** database đang dùng. Dữ liệu cũ giữ nguyên |
| Nâng cấp database lên bản `011` | Chạy thử bản `011` trên **bản sao** database đang dùng: xóa 30 bill mẫu, 15 khoản ghi nợ, 1 giao dịch (hoàn 85.000 ₫) và 7 lượt chat. Bill Taxi được giữ, không có lỗi khóa ngoại. Test tự động nâng cấp từ bản `009` lên `011`, có cả người dùng thật tên Linh |

**Groq thật:** test tự động không gọi Groq. Người phụ trách nhánh đã thử và xác nhận Agent hiểu đúng lệnh ở bản `2d2fde7`. Người phụ trách nhánh cũng có ảnh chụp bill 300.000 ₫ chia số tiền riêng cho ba người đã được tạo trong chat. Đây là thử thủ công, **không phải phép đo độ chính xác**.

**Chưa kiểm thử:** **tool calling** (`tools.v1`), hai prompt `chat.v7` và `split.v5` (hiểu câu hỏi chi tiết, câu nối tiếp, câu ngoài phạm vi và lập bill) và bill thu tiền một người với Groq thật, Whisper với giọng thật, mic thật, QR từ app ngân hàng thật, ảnh chụp bằng camera điện thoại, hai thiết bị thật, Google Chrome bản thường và Windows. Danh sách mã ngân hàng chưa được đối chiếu với NAPAS.

## 6. Cách chạy

Xem [README](../README.md) để cài đặt và chạy. Muốn dùng Groq, xem [hướng dẫn gắn AI](AI-AGENT.md). Mỗi người dùng key riêng và **không đưa key lên Git**.

- **Cập nhật từ bản cũ:** tắt backend và sao lưu `backend/data/pay-agent.db`. Lấy code mới, cài lại thư viện backend, khởi động lại backend rồi tải lại trang. Database tự nâng cấp. Sau đó không chạy lại code cũ với database này.
- **Test backend:** trong thư mục `backend`, chạy `.venv/bin/python -m pytest -q`. Trên Windows, dùng `.venv\Scripts\python`.
- **Test trình duyệt:** trong thư mục `frontend`, chạy `npx playwright test`. Mặc định cần Google Chrome. Để dùng Chromium, chạy `npx playwright install chromium` rồi đặt biến môi trường `PLAYWRIGHT_CHANNEL=chromium`.
- **Chỉ chạy kịch bản AC:** trong thư mục `frontend`, chạy `npx playwright test acceptance`.

## 7. Việc tiếp theo

1. **DATA-03:** chờ nhóm chốt quyền xem bằng link (mục 8), rồi áp dụng trên mọi API.
2. **QR-02, QR-03:** kiểm tra số dư trước khi hiện thẻ. Đối chiếu tên người nhận trong câu lệnh với QR.
3. **DATA-01, DATA-02:** chọn bill ngay trong chat, tìm link bill được chia sẻ. Áp dụng kỳ và múi giờ nhóm chốt.
4. **BILL-02, BILL-01, BILL-03:** hỗ trợ trùng tên và bước chọn người. Ghi cách chia trên bản nháp. Báo rõ lỗi khi nhập số âm.
5. **DEMO-01, DATA-05:** thêm luồng **Tự thử** và admin với phạm vi đã thống nhất.
6. **QR-04, QR-05:** hiện mã trong Lịch sử, tự tra kết quả khi mất phản hồi.
7. **QR-01, UX-01, UX-02, DATA-04:** hiện tiến trình thật theo từng thao tác, thêm mã tra cứu. Sau đó nghiệm thu cả phần từ chối yêu cầu ngoài phạm vi với Groq và giọng thật.

## 8. Nhóm cần chốt

- **Link bill (cần chốt trước):** bill chỉ ghi tên thì hệ thống chưa biết ai là người trả cho tới khi họ ghi nợ hoặc trả tiền, nên họ phải xem được link trước đó. Quy tắc này **mâu thuẫn với DATA-03** nếu DATA-03 chỉ cho người đã có trong bill xem. Nhóm cần chọn: ai có link cũng xem được, hay kiểm tra theo tên tài khoản? Nếu ai có link cũng xem được thì hiện thông tin gì?
- **Nợ và thống kê:** tổng cần trả tính mọi phần chưa trả hay chỉ khoản đã ghi nợ? Hiện app dùng giờ Việt Nam. Khoản cần thu lọc theo ngày tạo bill, khoản cần trả lọc theo ngày ghi nợ. Nhóm có đồng ý không?
- **Admin:** ai có quyền và được làm gì? Giám khảo có được dùng bảng **Người dùng** không?
- **Ảnh màn hình:** cách ghép các hình đang hiện có đủ cho QR-01 không, hay phải chụp toàn bộ vùng màn hình?
- **Xác nhận:** chỉ dùng nút **Xác nhận** hay thêm PIN?
- **Trò chuyện:** Agent hiện chỉ trả lời về dữ liệu và cách dùng app, không trò chuyện tự do. Nhóm có đồng ý không?
- **Người nhận mẫu:** giữ Điện nước An Bình trong danh sách riêng, hay tạo ví thật để đối chiếu số dư hai bên?
- **Gộp vào `main`:** nhóm xem báo cáo này rồi quyết định tạo PR. Khi thử gộp với `main` ở `234a1c2`, chỉ có xung đột tài liệu ở `README.md` và `docs/BACKEND-INTEGRATION.md`.
