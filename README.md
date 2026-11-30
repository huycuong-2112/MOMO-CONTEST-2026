# Pay Agent

Pay Agent là demo gồm máy Owner và máy riêng của từng người trả cho ba luồng chuyển tiền từ QR trên màn hình, chia hóa đơn nhóm và quản lý khoản cần trả. Cột hướng dẫn của demo theo dõi từng bước để ban giám khảo nhìn được thao tác của người dùng và phản hồi của hệ thống.

- [Cấu trúc dự án](docs/PROJECT-STRUCTURE.md) ghi nơi đặt mã frontend, backend, AI và bộ đánh giá Agent.
- [Kế hoạch tích hợp backend](docs/BACKEND-INTEGRATION.md) ghi thứ tự làm, dữ liệu cần thống nhất và tiêu chí nghiệm thu.
- [Gắn API AI](docs/AI-AGENT.md) hướng dẫn thay bộ luật có sẵn bằng mô hình của nhóm.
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

Backend chạy được ngay với bộ luật có sẵn, chưa cần API AI. Xem [cách gắn API AI](docs/AI-AGENT.md).

## Chạy frontend

Dùng Node.js 24 và npm. Giữ backend đang chạy, mở cửa sổ dòng lệnh khác tại thư mục gốc của repo rồi chạy các lệnh sau.

```powershell
cd frontend
npm ci
npm run dev
```

Mở http://localhost:5173. Lúc đầu chỉ có máy Owner. Nhập tên trong **Người chia** rồi tạo bill, mỗi người trả sẽ có một tab. Ví dụ, nhập `Nguyên, Cường, Quỳnh` thì Nguyên là chủ bill, còn Cường và Quỳnh có tab riêng. Nếu chỉ nhập `Cường` thì Mai là chủ bill. Nếu danh sách có tên chủ bill hiện tại hoặc Mai, người đó là chủ bill. Form luôn hiện chủ bill và người trả để kiểm tra trước. Chọn một tab để mở máy của người đó. Khi Owner nhắc trả, thông báo hiện trên đúng máy của người được nhắc và trong **Tin nhắn**.

Bản demo có ba kịch bản **Chuyển tiền từ QR**, **Quản lý hóa đơn nhóm** và **Quản lý hóa đơn nợ**. Khi dùng thử qua URL ngoài máy local, tính năng mic cần HTTPS và quyền truy cập mic của trình duyệt. Hai nguồn QR có nút **Dùng câu mẫu** để thử bằng ô nhập.

Sau khi cài Google Chrome, dùng `npm test` để chạy kiểm thử trình duyệt và `npm run build` để tạo bản build trong `frontend/dist/`. Test tự bật backend bằng `backend/.venv` với cơ sở dữ liệu riêng, dùng cổng 4173 và 8011. Nếu muốn dùng Chromium của Playwright thay cho Chrome, chạy `npx playwright install chromium` và đặt biến môi trường `PLAYWRIGHT_CHANNEL=chromium`.

Frontend gọi `/api` qua proxy tới `http://127.0.0.1:8010`. Đặt biến `PAY_AGENT_API` nếu backend dùng địa chỉ khác. Sau khi chạy `npm run build` và khởi động lại backend, có thể mở cả web và API tại http://127.0.0.1:8010.

Backend lưu hóa đơn, khoản nợ và giao dịch mô phỏng. Trình duyệt chỉ giữ token của phiên demo, nên link bill dùng được trong cùng hồ sơ trình duyệt. Mỗi lần chuyển mô phỏng sẽ trừ vào số dư demo. **Bắt đầu lại** tạo phiên mới với các mẫu mặc định. Phiên quá 7 ngày được dọn khi backend khởi động.
