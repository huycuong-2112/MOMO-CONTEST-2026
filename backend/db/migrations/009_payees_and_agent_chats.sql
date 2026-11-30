-- Người nhận của hai QR mẫu. Ngoài bill và người dùng trong phiên, chỉ chuyển được tới các dòng khớp hẳn ở đây.
CREATE TABLE demo_payees (
  ref TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  memo TEXT NOT NULL
);
INSERT INTO demo_payees (ref, name, amount, memo) VALUES
  ('demo-linh', 'Linh', 85000, 'Tiền cà phê'),
  ('demo-an-binh', 'Điện nước An Bình', 428000, 'Hóa đơn tháng 11');

-- Đoạn chat với Pay Agent của từng người, dạng JSON do giao diện tạo. Backend không dùng để quyết định giao dịch.
CREATE TABLE agent_chats (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  turns TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
