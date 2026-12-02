-- Chỉ có khi chuyển theo QR đưa từ bên ngoài vào. Số thẻ chỉ lưu 4 số cuối.
ALTER TABLE payment_intents ADD COLUMN bank_name TEXT;
ALTER TABLE payment_intents ADD COLUMN account_number TEXT;
