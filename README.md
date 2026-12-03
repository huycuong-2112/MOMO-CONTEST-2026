<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/assets/mocare-symbol-white.svg" width="96">
    <img src="docs/brand/assets/mocare-horizontal.svg" alt="MoCare" width="300">
  </picture>
</p>

<p align="center">
  <img src="docs/images/showcase-hero.png" alt="MoCare: trợ lý AI cho thanh toán nhóm" width="100%">
</p>

<h1 align="center">
  MoCare
</h1>

<p align="center">
  <b>Trợ lý AI cho thanh toán nhóm</b>: đọc mã QR đang hiện trên màn hình, chia bill bằng một câu nói<br>
  và trả lời về tiền nong từ chính dữ liệu ví, <b>nhưng không bao giờ tự chuyển tiền khi bạn chưa bấm xác nhận</b>.
</p>

<p align="center">
  <img alt="MoMo Tech Contest 2026" src="https://img.shields.io/badge/MoMo%20Tech%20Contest-2026-a50064?style=flat-square">
  <img alt="Chủ đề: Imagine the Future Workspace" src="https://img.shields.io/badge/ch%E1%BB%A7%20%C4%91%E1%BB%81-Imagine%20the%20Future%20Workspace-1d1d1f?style=flat-square">
  <img alt="Human Centered, AI Powered" src="https://img.shields.io/badge/Human%20Centered-AI%20Powered-1d1d1f?style=flat-square">
  <br>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009485?style=flat-square&logo=fastapi&logoColor=white">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-003b57?style=flat-square&logo=sqlite&logoColor=white">
  <img alt="Groq gpt-oss-120b" src="https://img.shields.io/badge/Groq-gpt--oss--120b-f55036?style=flat-square">
  <img alt="Tests" src="https://img.shields.io/badge/tests-642%20backend%20%C2%B7%20189%20browser-2e7d32?style=flat-square">
</p>

<p align="center">
  <b>Đề bài</b> <i>Imagine the Future Workspace (Human Centered. AI Powered)</i>
</p>

| | |
| --- | --- |
| 🔗 **Dùng thử** | **[https://movie-fifty-purposes-specifies.trycloudflare.com](https://movie-fifty-purposes-specifies.trycloudflare.com)** · không cần đăng nhập, mỗi trình duyệt có một phiên dữ liệu riêng |
| 📄 Hướng dẫn sử dụng sản phẩm | [docs/HUONG-DAN-SU-DUNG.pdf](docs/HUONG-DAN-SU-DUNG.pdf) · nguồn ở [docs/guide/](docs/guide/HUONG-DAN-SU-DUNG.html), tạo lại bằng `node docs/guide/make-pdf.mjs` |
| 📚 Hướng dẫn chi tiết | [docs/HUONG-DAN-CHI-TIET.md](docs/HUONG-DAN-CHI-TIET.md) |
| 🎨 Thiết kế | [Bộ nhận diện MoCare](docs/brand/README.md) · [Prototype Figma](https://www.figma.com/proto/60FhU9wo9tetg0vLQuo0x6/Pay-Agent?page-id=0%3A1&node-id=2-374&starting-point-node-id=2%3A374&scaling=contain) |

## Mục lục

1. [Vấn đề](#1-vấn-đề)
2. [Giải pháp và người dùng](#2-giải-pháp-và-người-dùng)
3. [Giao diện chức năng](#3-giao-diện-chức-năng)
4. [Luồng sản phẩm](#4-luồng-sản-phẩm)
5. [Kiến trúc hệ thống](#5-kiến-trúc-hệ-thống)
6. [AI trong sản phẩm](#6-ai-trong-sản-phẩm)
7. [Công nghệ](#7-công-nghệ)
8. [Cách chạy](#8-cách-chạy)
9. [Tài sản có sẵn, thư viện mã nguồn mở và công cụ AI](#9-tài-sản-có-sẵn-thư-viện-mã-nguồn-mở-và-công-cụ-ai)
10. [Dữ liệu](#10-dữ-liệu)
11. [Giới hạn hiện tại](#11-giới-hạn-hiện-tại)
12. [Thành viên](#12-thành-viên)

## 1. Vấn đề

Khi chuyển tiền theo mã QR trong tin nhắn hoặc trên hóa đơn, người dùng có thể phải lưu ảnh rồi tìm lại ảnh trong ứng dụng thanh toán. Ảnh QR có thể còn nằm trong thư viện sau khi giao dịch kết thúc. Nếu mã độc truy cập và quét thư viện ảnh, những bản sao chứa thông tin thanh toán này có thể bị thu thập. [Nghiên cứu của Kaspersky](https://securelist.com/sparkcat-stealer-in-app-store-and-google-play/115385/)

Với các khoản chi chung, người ứng tiền còn phải tự chia hóa đơn, đối chiếu tin nhắn với lịch sử giao dịch và nhắc từng người. Người cần trả cũng dễ bỏ sót nếu các khoản nằm rải rác trong nhiều cuộc trò chuyện. Việc đó khiến người ứng khó biết mình còn cần thu bao nhiêu và nên nhắc ai.

### Ví dụ · Lan ứng tiền sau bữa ăn

Sau bữa ăn với bạn bè, Lan trả toàn bộ hóa đơn và cần thu lại tiền từng người. Việc yêu cầu và theo dõi hoàn tiền vẫn phải làm thủ công:

| Lúc | Lan phải | Bạn bè của Lan phải |
| --- | --- | --- |
| **Sau bữa ăn** | Tự tính phần tiền của từng người, soạn tin nhắn chi tiết và gửi kèm mã QR | Vào tin nhắn tải mã QR về, lưu vào album, chuyển sang app ngân hàng, mở trình quét QR, tìm và chọn ảnh rồi mới thanh toán |
| **Vài ngày sau** | Tự đối soát tin nhắn và lịch sử giao dịch để biết ai chưa trả, rồi nhắn nhắc từng người | Kiểm tra lại khoản chưa trả, tìm lại mã QR hoặc nhờ Lan gửi lại |

**Hạn chế**

- **Với Lan:** nhiều thao tác thủ công, tốn thời gian; thông tin rời rạc nên khó theo dõi ai đã hoàn tiền; ngại nhắc nợ nên khó thu hồi tiền đã ứng.
- **Với bạn bè:** nhiều bước trung gian làm đứt đoạn việc thanh toán; ảnh QR dùng xong vẫn tích tụ trong máy (zombie files) và thư viện ảnh có nguy cơ rò rỉ thông tin cá nhân [^sparkcat] [^maswe]; không có nơi theo dõi tập trung các khoản cần trả nên dễ quên hoặc trả chậm.

[^sparkcat]: Kaspersky (2025), SparkCat.
[^maswe]: OWASP, MASWE-0038.

## 2. Giải pháp và người dùng

**Người dùng mục tiêu:** người dùng ví điện tử cá nhân, nhất là sinh viên và nhóm bạn, đồng nghiệp hay chia tiền với nhau.

- **Quét QR ngay trên màn hình.** MoCare đọc mã đang mở trong tin nhắn hoặc trên hóa đơn. Người dùng kiểm tra người nhận và số tiền rồi xác nhận. Bỏ bước lưu ảnh vừa giảm thao tác, vừa hạn chế để lại bản sao chứa thông tin thanh toán trong thư viện.
- **Tạo hóa đơn nhóm từ lời nói hoặc tin nhắn.** MoCare tính phần của từng người và tạo bản nháp để người ứng kiểm tra trước khi gửi một link cho cả nhóm.
- **Hỏi AI về khoản cần thu, cần trả.** Người dùng có thể hỏi *“Ai còn nợ tôi?”*, *“Tôi còn nợ ai?”* hoặc *“Tháng này tôi còn phải trả bao nhiêu?”*. MoCare trả lời từ dữ liệu ví và hóa đơn của chính người dùng. Người ứng biết khoản nào còn thiếu để nhắc đúng người ngay trên hóa đơn, giúp việc thu lại tiền đã ứng dễ hơn.

### Ví dụ · Lan dùng MoCare

| Lúc | Lan chỉ cần | Bạn bè của Lan chỉ cần |
| --- | --- | --- |
| **Sau bữa ăn** | Nói "Ăn tối 360.000 đồng, chia đều Mai, Lan và Minh". AI đọc yêu cầu, ứng dụng chia tiền, Lan kiểm tra rồi gửi link hóa đơn | Mở link, chọn phần của mình và gọi MoCare quét QR để duyệt số tiền |
| **Vài ngày sau** | Mở hóa đơn, bấm "Nhắc trả" cạnh tên người chưa trả | Bấm "Ghi nợ" để lưu phần của mình; lời nhắc hiện cùng khoản cần trả |

**Lợi ích**

- **Với Lan:** tiết kiệm thời gian, chia tiền chính xác hơn; theo dõi rõ ai đã hoàn tiền; giảm áp lực khi nhắc nợ.
- **Với bạn bè:** thanh toán liền mạch, không cần lưu ảnh QR trong máy nên giảm nguy cơ lộ dữ liệu; chủ động quản lý các khoản cần trả, hạn chế bỏ sót và trả chậm.

MoCare là trợ lý AI luôn có sẵn trong ví, hiểu tiếng Việt kể cả viết tắt, không dấu và giọng nói:

| Người dùng nói | MoCare làm |
| --- | --- |
| "Trả tiền QR trên màn hình" | Quét những gì **đang hiện trên màn hình**, cho người dùng chọn mã, kiểm tra người nhận và số tiền rồi hiện thẻ xác nhận |
| "Tạo bill ăn tối 360k chia đều tôi, Lan và Hùng" | Lập **bản nháp** bill với phần của từng người, tạo link và mã QR cho từng phần sau khi người dùng xác nhận |
| "Tháng 11 với tháng 12 tôi phải trả bao nhiêu?" | Đọc dữ liệu **của đúng người đang dùng máy**, để code tính tổng và chênh lệch, rồi trả lời kèm bảng số liệu gốc |
| "Chuyển 200k theo QR" khi mã ghi 428k | Báo **số tiền không khớp** và không tạo giao dịch |

**Nguyên tắc lấy con người làm trung tâm:** AI hiểu ý và đề xuất. Code kiểm tra số tiền, quyền và người nhận. **Người dùng luôn là người bấm xác nhận cuối cùng.**

## 3. Giao diện chức năng

Trang demo đặt nhiều điện thoại cạnh nhau, mỗi máy là một người dùng trong database. Nhờ vậy giám khảo xem được **cả hai phía của một giao dịch**, ví dụ Mai tạo bill và Lan trả tiền, trên cùng một màn hình.

<p align="center"><img src="docs/images/overview.png" alt="Hai máy của Mai và Lan chạy cạnh nhau" width="100%"></p>

| | Tính năng | Bạn nói | MoCare làm |
| :---: | --- | --- | --- |
| ① | **[Trợ lý thanh toán](#qr)**<br>Trả tiền theo mã QR trên màn hình | "Trả tiền QR trên màn hình" | Quét mã đang hiện, đối chiếu người nhận và số tiền, chờ bạn bấm xác nhận |
| ② | **[Tự động tạo hóa đơn nhóm](#bill)**<br>Nói một câu, AI chia tiền | "Ăn tối 360 nghìn, chia đều Mai, Lan và Hùng" | Lập bản nháp, chia phần từng người, tạo link và mã QR riêng sau khi bạn xác nhận |
| ③ | **[Trợ lý quản lý thu chi](#money)**<br>Hỏi ai còn nợ mình, mình còn nợ ai | "Tôi còn nợ ai?" | Đọc đúng dữ liệu ví của bạn, để code tính tổng, kiểm chứng rồi mới trả lời |

<a id="qr"></a>

### ① Trợ lý thanh toán: trả tiền theo mã QR trên màn hình

Bạn đang xem hóa đơn điện nước hay link bill bạn gửi, mã QR nằm ngay trên màn hình. Thay vì chụp ảnh rồi mở app ngân hàng, bạn chỉ cần nhắn **"Trả tiền QR trên màn hình"**.

<p align="center"><img src="docs/images/story-qr.png" alt="Ba bước: quét màn hình, kiểm tra rồi xác nhận, nhận biên lai" width="100%"></p>

**Cách hoạt động** (bảng Tiến trình kỹ thuật hiện đúng các bước này):

1. **Quét màn hình:** trình duyệt đọc ảnh màn hình và tìm mã QR. Ảnh không rời máy bạn.
2. **AI hiểu câu:** Groq xác định đây là lệnh chuyển tiền và nghe ra số tiền nếu có.
3. **Code kiểm tra:** đối chiếu số tiền trong QR với câu nói, người nhận với database, phần còn phải trả với bill.
4. **Bạn xác nhận:** thẻ ghi rõ người nhận, phần đang trả và số tiền. Chưa bấm thì chưa có tiền nào đi.
5. **Chuyển tiền:** trừ ví, cộng cho người nhận, cập nhật bill. Gửi lại vì lỗi mạng **không bị trừ hai lần**.

Sơ đồ chi tiết: Hình 1 ở [mục 4](#4-luồng-sản-phẩm).

<a id="bill"></a>

### ② Tự động tạo hóa đơn nhóm

Ăn xong, chủ bill bấm mic và nói một câu. MoCare lập bill, chia tiền, tạo link và mã QR riêng cho từng người.

<p align="center"><img src="docs/images/story-bill.png" alt="Bốn bước: tạo bản nháp, gửi link, mở phần của mình, hỏi ai còn nợ" width="100%"></p>

**Cách hoạt động:**

1. **Nhận câu nói:** bằng giọng nói (Whisper) hoặc gõ. Chữ nghe được điền vào ô để bạn xem lại, không tự gửi.
2. **AI trích xuất:** Groq tách tên bill, tổng tiền và người trả thành JSON có cấu trúc. Hiểu được cả "Lan 120k, Hùng 180k, còn lại của tôi" hay "Nguyên trả, không có tôi".
3. **Code chia tiền:** phần từng người do code tính nên **không lệch một đồng**. Kết quả ghi vào bản nháp.
4. **Bạn xác nhận:** sửa tên, số tiền nếu cần rồi bấm **Xác nhận tạo bill**.
5. **Lưu bill:** mỗi người có một phần và một mã VietQR riêng.
6. **Gửi link:** nhờ MoCare lấy link, gửi qua Tin nhắn. Người nhận bấm **Mở hóa đơn**, chọn phần mình để trả ngay (dùng tính năng ①) hoặc ghi nợ.

Sơ đồ chi tiết: Hình 2 ở [mục 4](#4-luồng-sản-phẩm).

<a id="money"></a>

### ③ Trợ lý quản lý thu chi

Hỏi bằng tiếng Việt tự nhiên, kể cả viết tắt hay không dấu: **"Tôi còn nợ ai?"**, **"Ai còn nợ tôi?"**, **"So sánh khoản cần trả tháng 11 với tháng 12"**, **"Những người nợ tôi nhắn gì?"**.

<table>
  <tr>
    <td width="34%" align="center"><img src="docs/images/agent-wallet-answer.png" alt="MoCare trả lời câu hỏi về khoản cần thu" width="260"></td>
    <td>

**Cách hoạt động:**

1. **Xét quyền:** tài khoản lấy từ token của máy đang dùng. Tool **không có tham số chọn tài khoản**, nên AI không thể đọc dữ liệu người khác.
2. **AI hiểu câu hỏi:** Groq chọn tool cần gọi qua **tool calling** (`get_data` chỉ đọc).
3. **Gọi tool:** code đọc database. Mốc thời gian như "tháng trước", "từ 1/12 đến 10/12" do code đổi thành ngày cụ thể.
4. **Nhận dữ liệu:** tổng và chênh lệch **do code tính**, AI chỉ diễn đạt.
5. **Kiểm chứng:** câu trả lời có số tiền, tên hay ngày không có trong dữ liệu sẽ bị thay bằng câu do code viết.

Hỏi số dư của người khác thì MoCare **dừng ngay ở bước xét quyền**. Bấm **Xem số liệu từ app** dưới câu trả lời để đối chiếu với dữ liệu gốc.

  </td>
  </tr>
</table>

Sơ đồ chi tiết: Hình 3 ở [mục 4](#4-luồng-sản-phẩm).

### Bộ nhận diện MoCare

<p align="center"><img src="docs/brand/assets/mocare-preview.png" alt="Logo ngang và icon ứng dụng MoCare" width="100%"></p>

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/brand/assets/mocare-scan.gif" alt="Nhịp quét MoCare" width="120"><br><sub>Nhịp quét (GIF)</sub></td>
    <td align="center" width="25%"><img src="docs/brand/assets/mocare-app-icon.png" alt="Icon ứng dụng MoCare" width="120"><br><sub>Icon ứng dụng</sub></td>
    <td align="center" width="25%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/brand/assets/mocare-symbol-white.svg"><img src="docs/brand/assets/mocare-stacked.svg" alt="Logo dọc MoCare" width="120"></picture><br><sub>Logo dọc</sub></td>
    <td align="center" width="25%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/brand/assets/mocare-symbol-white.svg"><img src="docs/brand/assets/mocare-symbol-small.svg" alt="Biểu tượng giản lược MoCare" width="64"></picture><br><sub>Biểu tượng nhỏ</sub></td>
  </tr>
</table>

| Màu | HEX | Dùng cho |
| --- | --- | --- |
| Tím mận | `#562143` | Hai mảng chính |
| Hồng mận | `#B83979` | Góc quét và cụm chấm |
| Than | `#201C25` | Chữ MoCare |
| Hồng nhạt | `#F8EBF3` | Nền icon ứng dụng |

Đủ các bản logo, favicon và hướng dẫn dùng nằm ở [docs/brand](docs/brand/README.md).

### Bảng người dùng

Thêm, sửa người dùng demo, nạp tiền, hoặc kéo ảnh QR vào để lấy ngân hàng và số tài khoản.

<p align="center"><img src="docs/images/users.png" alt="Bảng quản lý người dùng" width="100%"></p>

<sub>Mọi ảnh được chụp tự động từ app đang chạy, dùng dữ liệu giả và bộ luật có sẵn (không bật Groq). Tạo lại bằng các script trong <code>docs/figures/</code>.</sub>

## 4. Luồng sản phẩm

Mỗi luồng là một pipeline các bước, tô màu theo **ai quyết định ở bước đó**: người dùng (cam), mô hình AI (hồng) hay code xác định (xám). Nhánh nét đứt màu đỏ là chỗ pipeline dừng mà không thực hiện hành động nào.

<p align="center"><img src="docs/images/fig-qr-transfer.png" alt="Pipeline chuyển tiền từ QR trên màn hình" width="100%"></p>
<p align="center"><b>Hình 1.</b> Pipeline chuyển tiền từ QR trên màn hình. AI chỉ hiểu ý định (bước 2). Người dùng quyết định ở bước 4 và 6, code kiểm tra chính sách ở bước 5.</p>

<p align="center"><img src="docs/images/fig-bill-split.png" alt="Pipeline chia bill nhóm" width="100%"></p>
<p align="center"><b>Hình 2.</b> Pipeline chia bill nhóm. AI tách câu nói thành dữ liệu có cấu trúc, code chia tiền, bill chỉ được tạo sau khi chủ bill xác nhận bản nháp. Bước 8 dùng lại pipeline ở Hình 1.</p>

<p align="center"><img src="docs/images/fig-grounded-qa.png" alt="Pipeline trả lời câu hỏi về tiền nong" width="100%"></p>
<p align="center"><b>Hình 3.</b> Pipeline trả lời câu hỏi về tiền nong bằng tool calling. Thời gian và phép tính do code xử lý, câu trả lời của AI phải qua bước kiểm chứng (7) mới được hiển thị.</p>

## 5. Kiến trúc hệ thống

<p align="center"><img src="docs/images/fig-system-architecture.png" alt="Kiến trúc hệ thống MoCare" width="100%"></p>
<p align="center"><b>Hình 4.</b> Kiến trúc hệ thống. Chỉ Agent gửi dữ liệu ra ngoài (Groq), và mọi câu trả lời của AI đi qua bước kiểm tra trước khi hiện.</p>

- **Backend là nơi quyết định.** AI chỉ trả về ý định và tham số có cấu trúc (JSON strict). Mọi số tiền, quyền truy cập và trạng thái giao dịch đều do code kiểm tra.
- **Luôn có đường dự phòng.** Nếu Groq lỗi, hết lượt hoặc quá 12 giây, Agent chuyển sang bộ luật tiếng Việt có sẵn nên app vẫn dùng được.
- **Ảnh không rời trình duyệt.** QR được đọc ngay trên máy người dùng. Backend chỉ nhận nội dung mã để kiểm tra, và không gửi nội dung này cho AI.
- Mã nguồn: `frontend/` (React), `backend/` (FastAPI, 11 migration SQL), `evals/` (bộ câu mẫu đánh giá Agent). Xem thêm [cấu trúc dự án](docs/PROJECT-STRUCTURE.md).

## 6. AI trong sản phẩm

AI là thành phần tạo ra giá trị chính: nó biến một câu nói tự nhiên thành hành động thanh toán an toàn.

| Việc | Cách làm | Model |
| --- | --- | --- |
| Hiểu ý định | Phân loại câu thành chuyển tiền, tạo bill, đọc QR, hỏi dữ liệu hoặc câu khác | `openai/gpt-oss-120b` qua Groq |
| Tách bill | Tách tên bill, tổng tiền, người trả, phần cố định, "còn lại của tôi", "không có tôi" | `openai/gpt-oss-120b` |
| Trả lời về dữ liệu | **Tool calling:** `get_data` (chỉ đọc), `start_action`, `show_help` | `openai/gpt-oss-120b` |
| Giọng nói | Chuyển giọng nói thành chữ, điền vào ô nhập để người dùng xem lại | `whisper-large-v3-turbo` |
| Dự phòng | Bộ luật tiếng Việt viết tay, chạy không cần mạng | Không dùng model |

**Các lớp bảo vệ quanh AI:**

1. **Minh bạch:** đầu trang ghi rõ MoCare dùng Groq và chỉ được nhập dữ liệu giả. Backend chỉ gửi ra ngoài khi request có header đồng ý, frontend gửi header này khi backend đang bật Groq.
2. **Phạm vi dữ liệu:** tool không có tham số tài khoản. Tài khoản luôn lấy từ token của máy đang dùng, nên AI không đọc được dữ liệu người khác.
3. **Thời gian do code hiểu:** "tháng trước", "quý này", "từ 1/12 đến 10/12" được đổi thành ngày cụ thể bằng code. Mốc không rõ thì hỏi lại.
4. **Code tính toán:** tổng và chênh lệch do code tính, AI chỉ diễn đạt.
5. **Kiểm tra đầu ra:** câu trả lời có số tiền, ngày, tên hoặc link không có trong dữ liệu sẽ bị thay bằng câu do code viết.
6. **Hành động cần xác nhận:** AI chỉ mở được bước xác nhận. Không có đường nào để AI tự chuyển tiền hay tự tạo bill.

Prompt có phiên bản trong `backend/src/ai/prompts/`. Chi tiết xem [hướng dẫn AI Agent](docs/AI-AGENT.md).

## 7. Công nghệ

| Lớp | Công nghệ |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, jsQR (đọc QR), qrcode (tạo VietQR), font Inter |
| Backend | Python, FastAPI, Pydantic, Uvicorn, httpx |
| Cơ sở dữ liệu | SQLite (chế độ WAL, migration SQL có phiên bản) |
| AI | Groq API: `openai/gpt-oss-120b` (Structured Outputs strict, tool calling), `whisper-large-v3-turbo` |
| Chuẩn thanh toán | VietQR (EMVCo) cho QR nhận và chuyển tiền mô phỏng |
| Kiểm thử | pytest (backend), Playwright (giao diện, chạy trên Chromium) |
| Đưa ra Internet khi demo | Cloudflare Tunnel |

**Kiểm thử:** 642 test backend và 189 test trình duyệt, đều qua ở lần chạy gần nhất. Test dùng Groq giả lập, không gọi API thật.

## 8. Cách chạy

**Yêu cầu:** Python 3.12 trở lên và Node.js 24 trở lên.

### Chạy nhanh: một cổng cho cả web và API

```bash
git clone https://github.com/huycuong-2112/MOMO-CONTEST-2026.git
cd MOMO-CONTEST-2026/frontend
npm ci
npm run build
cd ../backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn --factory src.main:create_app --host 127.0.0.1 --port 8010
```

Mở http://127.0.0.1:8010. Tài liệu API ở http://127.0.0.1:8010/docs. Trên Windows, thay `python3` bằng `py -3.12` và `.venv/bin/python` bằng `.venv\Scripts\python`.

### Bật Groq (không bắt buộc)

App chạy được ngay bằng bộ luật có sẵn. Để dùng Groq, lấy API key ở [console.groq.com](https://console.groq.com) rồi chạy:

```bash
cd backend
.venv/bin/python -m src.ai.setup_groq
```

Lệnh này hỏi key ở chế độ ẩn, lưu vào `backend/.env` (không đưa lên Git), rồi chạy thử 15 câu mẫu và một đoạn im lặng. Các biến cấu hình xem trong `backend/.env.example`.

### Chạy khi phát triển giao diện

Giữ backend ở cổng 8010, mở terminal khác:

```bash
cd frontend
npm run dev
```

Mở http://localhost:5173. Giao diện tự cập nhật khi sửa code và gọi API qua proxy tới cổng 8010.

### Chạy test

```bash
cd backend
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q
```

```bash
cd frontend
npx playwright install chromium
PLAYWRIGHT_CHANNEL=chromium npm test
```

Test trình duyệt tự bật backend riêng ở cổng 8011 với database tạm, không đụng dữ liệu demo.

### Đưa lên Internet

Backend phục vụ cả web đã build, nên chỉ cần mở **một cổng**. Khi demo nhanh có thể dùng Cloudflare Tunnel:

```bash
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8010
```

Link `trycloudflare.com` chỉ tồn tại khi máy chạy và đổi sau mỗi lần khởi động. **Bản nộp cho BTC cần chạy trên máy chủ luôn bật** (VPS hoặc dịch vụ cloud) để giám khảo dùng được đến hết ngày Techday.

## 9. Tài sản có sẵn, thư viện mã nguồn mở và công cụ AI

### Tài sản có sẵn

Nhóm **không dùng sản phẩm hay mã nguồn phát triển trước cuộc thi**. Toàn bộ mã trong repo được viết trong thời gian thi, commit đầu tiên ngày 30/11/2026. Thiết kế giao diện trên Figma, bộ biểu tượng SVG trong `frontend/public/icons/` và bộ nhận diện MoCare trong `docs/brand/` do nhóm tự làm.

Bố cục thư mục tham khảo [FastAPI Full Stack Template](https://github.com/fastapi/full-stack-fastapi-template) (MIT). Nhóm chỉ tham khảo cách đặt thư mục, không sao chép mã.

### Thư viện mã nguồn mở

| Thư viện | Dùng để | Giấy phép |
| --- | --- | --- |
| [React](https://react.dev), React DOM | Giao diện | MIT |
| [Vite](https://vite.dev), @vitejs/plugin-react | Chạy và build frontend | MIT |
| [TypeScript](https://www.typescriptlang.org) | Kiểu dữ liệu cho frontend | Apache-2.0 |
| [jsQR](https://github.com/cozmo/jsQR) | Đọc mã QR trong trình duyệt | Apache-2.0 |
| [node-qrcode](https://github.com/soldair/node-qrcode) | Tạo ảnh mã QR | MIT |
| [Inter](https://rsms.me/inter/) qua @fontsource-variable/inter | Font chữ | SIL OFL 1.1 (font), MIT (gói) |
| [FastAPI](https://fastapi.tiangolo.com) | Web API | MIT |
| [Pydantic](https://docs.pydantic.dev) | Kiểm tra dữ liệu, schema cho AI | MIT |
| [Uvicorn](https://www.uvicorn.org) | Máy chủ ASGI | BSD-3-Clause |
| [HTTPX](https://www.python-httpx.org) | Gọi Groq API | BSD-3-Clause |
| [SQLite](https://sqlite.org) | Cơ sở dữ liệu | Public domain |
| [pytest](https://pytest.org) | Test backend | MIT |
| [Playwright](https://playwright.dev) | Test trình duyệt, chụp ảnh giao diện | Apache-2.0 |
| [cloudflared](https://github.com/cloudflare/cloudflared) | Mở link công khai khi demo | Apache-2.0 |

Phiên bản chính xác nằm trong `frontend/package.json`, `frontend/package-lock.json` và `backend/requirements*.txt`.

### Mô hình và dịch vụ AI trong sản phẩm

| Mô hình | Nhà cung cấp | Giấy phép mô hình |
| --- | --- | --- |
| `openai/gpt-oss-120b` | Chạy qua [Groq](https://groq.com) | Apache-2.0 |
| `whisper-large-v3-turbo` | Chạy qua Groq | MIT |

Dùng theo điều khoản dịch vụ của Groq. Nhóm không huấn luyện hay tinh chỉnh mô hình.

### Công cụ AI hỗ trợ phát triển

| Công cụ | Dùng để |
| --- | --- |
| [Claude Code](https://claude.com/claude-code) (Anthropic) | Viết và sửa mã backend, frontend, test và tài liệu, chụp ảnh giao diện. Các commit có dòng `Co-Authored-By: Claude` |
| `<<Công cụ AI khác nếu có, ví dụ ChatGPT, Codex, Gemini — nhóm điền>>` | `<<Mục đích>>` |

Mọi mã do AI hỗ trợ đều được thành viên đọc lại, chạy test và chịu trách nhiệm.

## 10. Dữ liệu

| Mục | Nội dung |
| --- | --- |
| Nguồn | **Toàn bộ là dữ liệu giả** do nhóm tạo: người dùng mẫu (Mai, Lan, Minh…), bill mẫu Taxi, người nhận mẫu "Điện nước An Bình". Số tài khoản mẫu bắt đầu bằng `DEMO` |
| Dữ liệu cá nhân thật | **Không thu thập.** App nhắc người dùng chỉ nhập dữ liệu giả, và cảnh báo khi số tài khoản trông như thật |
| Lưu ở đâu | SQLite trên máy chủ chạy backend, tách theo từng phiên trình duyệt. Phiên cũ hơn 7 ngày tự được dọn, trừ phiên có người dùng được nhập hoặc sửa |
| Gửi cho bên thứ ba | Khi backend bật Groq: câu nhắn và dữ liệu ví liên quan tới câu hỏi, của đúng người đang dùng máy. Đầu trang ghi rõ điều này. Không gửi token, khóa API, mã nội bộ, ảnh màn hình hay nội dung QR |
| Giọng nói | Chỉ gửi khi bấm mic. Không lưu đoạn ghi âm |
| Tiền | **Mô phỏng.** App không kết nối ngân hàng hay ví thật |

## 11. Giới hạn hiện tại

- Đây là bản demo: không có đăng nhập. Ai có link bill trong cùng phiên trình duyệt đều xem được bill đó.
- Link công khai chưa giới hạn số lần gọi, nên nhiều người dùng cùng lúc có thể làm hết lượt Groq miễn phí. Khi đó app tự chuyển sang bộ luật.
- Chưa hỗ trợ QR cửa hàng và QR riêng của MoMo. Mã ngân hàng chưa đối chiếu với danh sách NAPAS.
- Chưa thử với camera điện thoại thật và hai thiết bị thật cùng lúc.

Trạng thái từng tiêu chí nghiệm thu xem [báo cáo nhánh LamNguyen](docs/BAO-CAO-LAMNGUYEN.md).

## 12. Thành viên

| | Họ tên | Vai trò | Phụ trách chính |
| :---: | --- | --- | --- |
| 👤 | **Đỗ Huy Cường** | **PM** (Product Manager) | Ý tưởng và định hướng sản phẩm, điều phối nhóm, thiết kế Figma, frontend ban đầu, tiêu chí nghiệm thu |
| 👤 | **Trần Lâm Nguyên** | **Dev** (Developer) | Backend FastAPI, AI Agent và Groq, database, kết nối frontend, kiểm thử tự động |
| 👤 | **Nguyễn Ngọc Quỳnh** | **BA** (Business Analyst) | Phân tích nghiệp vụ, luồng người dùng, yêu cầu và kịch bản kiểm thử |

## Tài liệu khác

- [Hướng dẫn chi tiết](docs/HUONG-DAN-CHI-TIET.md): mọi tính năng và cách dùng từng màn hình
- [AI Agent](docs/AI-AGENT.md): prompt, tool calling, đồng ý dữ liệu, giới hạn Groq
- [Tích hợp backend](docs/BACKEND-INTEGRATION.md): API, dữ liệu và tiêu chí nghiệm thu
- [Cấu trúc dự án](docs/PROJECT-STRUCTURE.md)
- [Báo cáo nhánh LamNguyen](docs/BAO-CAO-LAMNGUYEN.md)
