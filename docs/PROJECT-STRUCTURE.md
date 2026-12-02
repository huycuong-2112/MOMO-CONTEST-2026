# Cấu trúc dự án Pay Agent

Pay Agent là một repo chứa frontend và backend. Agent chạy trong backend cùng với nghiệp vụ hóa đơn, khoản cần trả và giao dịch giả lập. Cấu trúc bên dưới lấy bố cục full-stack làm nền rồi bổ sung chỗ cho prompt, kết nối mô hình và đánh giá Agent.

## Cây thư mục

```text
MOMO-CONTEST-2026/
├── README.md
├── .gitignore
├── frontend/
│   ├── public/               Tài nguyên tĩnh
│   ├── src/
│   │   ├── routes/           Điểm vào các màn hình
│   │   ├── components/       UI dùng lại
│   │   ├── features/         Logic màn hình theo tính năng
│   │   └── lib/              API client, đọc QR, định dạng tiền
│   └── tests/                Kiểm thử frontend
├── backend/
│   ├── src/
│   │   ├── main.py           Khởi tạo ứng dụng
│   │   ├── config.py, db.py, errors.py, textutil.py
│   │   ├── api/              Điểm vào HTTP
│   │   ├── schemas/          Kiểu dữ liệu gửi và nhận của API
│   │   ├── services/         Quy tắc nghiệp vụ
│   │   ├── repositories/     Đọc và ghi dữ liệu
│   │   └── ai/
│   │       ├── prompts/      Prompt có phiên bản trong Git
│   │       └── providers/    Bộ kết nối nhà cung cấp mô hình
│   ├── db/
│   │   └── migrations/       Thay đổi lược đồ theo phiên bản
│   └── tests/                Kiểm thử API và nghiệp vụ
├── evals/
│   └── datasets/             Ca đánh giá Agent bằng dữ liệu mẫu
└── docs/
    ├── brand/                Bộ nhận diện và tài nguyên MoCare
    ├── PROJECT-STRUCTURE.md
    ├── BACKEND-INTEGRATION.md
    └── AI-AGENT.md
```

`frontend/src/routes/` là chỗ dự kiến cho các điểm vào màn hình. Tên và vị trí thư mục định tuyến sẽ theo framework khi nhóm khởi tạo frontend. Mỗi bên đặt tệp phụ thuộc và cấu hình ở gốc `frontend/` hoặc `backend/`. Những thư mục trống dùng `.gitkeep`.

## Cách bố trí code Pay Agent

| Phần | Đặt nội dung gì ở đây |
| --- | --- |
| `frontend/src/features/` | Luồng chuyển QR, tạo và chia hóa đơn, lưu khoản nợ. Mỗi tính năng giữ màn hình và trạng thái giao diện của mình. Dùng các thành phần chung từ `components/` và gọi backend qua `lib/`. |
| `backend/src/api/` và `backend/src/schemas/` | Đường dẫn HTTP, kiểm tra dữ liệu đầu vào và định dạng phản hồi. Ví dụ, thao tác **Ghi nợ** gửi mã phần phải trả và nhận lại thẻ khoản nợ. |
| `backend/src/services/` và `backend/src/repositories/` | Service quyết định cách tính phần chia, lưu khoản, chống trùng và đối soát. Repository thực hiện truy vấn và lưu dữ liệu. Ví dụ, yêu cầu **Ghi nợ** lặp lại cần trả về khoản đã lưu. |
| `backend/src/ai/` | Mã điều phối Agent và kiểu kết quả riêng của mô hình đặt tại gốc thư mục AI. `prompts/` chứa hướng dẫn hiểu câu tiếng Việt. `providers/` giữ phần gọi mô hình và chuyển phản hồi về cùng định dạng cho Agent. |
| `backend/db/migrations/` | Lịch sử thay đổi bảng và lược đồ cho hóa đơn, phần chia, khoản phải trả và các dữ liệu backend. |
| `evals/datasets/` | Các câu và tình huống giả lập có kết quả mong đợi. Khi có công cụ chạy đánh giá, mã chạy nằm tại `evals/` và đọc các bộ mẫu này. |

Ví dụ cho **Chuyển tiền theo QR**, frontend đọc QR mẫu rồi gửi dữ liệu QR và câu người dùng qua API. AI trả ý định và thông tin mà nó hiểu được. Service đối chiếu với QR và trả thẻ xác nhận. Giao diện hiển thị **Xong** cho bước xác nhận khi backend trả kết quả giao dịch giả lập.

Bộ đánh giá AI kiểm tra các tình huống như câu có đủ người nhận và số tiền, câu thiếu thông tin, hoặc yêu cầu chia bill mơ hồ. Kiểm thử trong `backend/tests/` kiểm tra các quy tắc cố định như tổng tiền chia, phản hồi API và chống lưu khoản trùng. **AI hiểu yêu cầu. Backend quyết định số tiền và trạng thái giao dịch.**

## Tài liệu tham chiếu

- Dùng [kế hoạch tích hợp backend](BACKEND-INTEGRATION.md) để xem thứ tự triển khai, hợp đồng dữ liệu và tiêu chí nghiệm thu.
- Dùng [hướng dẫn AI Agent](AI-AGENT.md) để gắn API của mô hình.
- Dùng `flow.html` của nhóm để đối chiếu luồng hệ thống và [prototype Figma](https://www.figma.com/proto/60FhU9wo9tetg0vLQuo0x6/Pay-Agent?page-id=0%3A1&node-id=2-374&starting-point-node-id=2%3A374&scaling=contain) để đối chiếu màn hình.
- Bố cục frontend và backend tham khảo một mẫu full-stack chính thức có mã ứng dụng, tài nguyên tĩnh, bộ kiểm thử và migration. [FastAPI Full Stack Template · Frontend](https://github.com/fastapi/full-stack-fastapi-template/blob/master/frontend/README.md) · [FastAPI Full Stack Template · Backend](https://github.com/fastapi/full-stack-fastapi-template/blob/master/backend/README.md)
- Phần AI tham khảo việc đặt cấu hình mô hình trong module AI của một ứng dụng thật. [Vercel Chatbot](https://github.com/vercel/chatbot)
- Việc bố trí `evals/datasets/` là lựa chọn cho Pay Agent dựa trên cách xây bộ mẫu và tiêu chí đánh giá theo tác vụ. [OpenAI Evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices)

## Làm việc cùng nhau qua Git

- Sau khi repo có commit đầu tiên, cập nhật `main` bằng `git pull --ff-only` trước khi tạo nhánh cho phần việc mới. Mỗi nhánh nên có tên mô tả được việc đang làm, ví dụ `codex/save-debt` hoặc `feat/group-bill-api`.
- Mở PR vào `main` với mô tả ngắn về thay đổi và cách kiểm tra. Nếu thay đổi ảnh hưởng đến màn hình của người khác, bên frontend và backend cùng xem lại PR trước khi merge.
- Cập nhật [kế hoạch tích hợp](BACKEND-INTEGRATION.md) trong cùng PR với thay đổi về dữ liệu gửi, dữ liệu trả về, mã lỗi hoặc thời điểm hiển thị trạng thái. Khi đó người làm màn hình có thể đối chiếu đúng phiên bản của backend.
- Để xác minh trước khi bàn giao, chạy thử theo kịch bản liên quan, ghi rõ kết quả thật từ backend và kết quả giả lập trong mô tả PR.
- Giữ khóa API, token, tệp `.env` thực và dữ liệu cá nhân bên ngoài Git. Dùng dữ liệu mẫu khi cần minh họa các khoản hoặc giao dịch.
