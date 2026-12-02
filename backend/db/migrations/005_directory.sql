-- Thông tin tùy chọn, dạng JSON: [{"label": "Lớp", "value": "A1"}]
ALTER TABLE accounts ADD COLUMN extra TEXT NOT NULL DEFAULT '[]';
-- Người nhận tìm thấy trong database demo. Không dùng khóa ngoại: nếu người này bị xóa trước khi
-- xác nhận thì phải báo lỗi, không được coi là chuyển ra ngoài.
ALTER TABLE payment_intents ADD COLUMN payee_account_id TEXT;
