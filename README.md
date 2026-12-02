# Pay Agent

Pay Agent là demo hai máy Owner và Payer cho ba luồng chuyển tiền từ QR trên màn hình, chia hóa đơn nhóm và quản lý khoản cần trả. Cột hướng dẫn của demo theo dõi từng bước để ban giám khảo nhìn được thao tác của người dùng và phản hồi của hệ thống.

- [Cấu trúc dự án](docs/PROJECT-STRUCTURE.md) ghi nơi đặt mã frontend, backend, AI và bộ đánh giá Agent.
- [Bộ nhận diện MoCare](docs/brand/README.md) có logo, icon ứng dụng, chuyển động và hướng dẫn sử dụng.
- [Kế hoạch tích hợp backend](docs/BACKEND-INTEGRATION.md) ghi thứ tự làm, dữ liệu cần thống nhất và tiêu chí nghiệm thu.
- [Tiêu chí nghiệm thu bản demo](docs/ACCEPTANCE-CRITERIA.md) có các tình huống kiểm thử cho backend và ban giám khảo.
- [Prototype Figma](https://www.figma.com/proto/60FhU9wo9tetg0vLQuo0x6/Pay-Agent?page-id=0%3A1&node-id=2-374&starting-point-node-id=2%3A374&scaling=contain) là tham chiếu cho màn hình và kịch bản bấm thử.

## Chạy frontend

Dùng Node.js 24 và npm. Từ thư mục gốc của repo, chạy các lệnh sau.

```powershell
cd frontend
npm ci
npm run dev
```

Mở http://localhost:5173. Bản demo có ba kịch bản **Chuyển tiền từ QR**, **Quản lý hóa đơn nhóm** và **Quản lý hóa đơn nợ**. Khi dùng thử qua URL ngoài máy local, tính năng mic cần HTTPS và quyền truy cập mic của trình duyệt. Hai nguồn QR có nút **Dùng câu mẫu** để thử bằng ô nhập.

Sau khi cài Google Chrome, dùng `npm test` để chạy kiểm thử trình duyệt và `npm run build` để tạo bản build trong `frontend/dist/`. Test dùng cổng 4173.

Dịch vụ mô phỏng lưu hóa đơn và khoản nợ trong trình duyệt. Link bill dùng được trong cùng hồ sơ trình duyệt. **Bắt đầu lại** dọn dữ liệu Pay Agent và khôi phục các mẫu mặc định.
