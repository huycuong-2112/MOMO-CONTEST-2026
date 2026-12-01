-- Đã bỏ đoạn chat mẫu với Linh, nên không còn chuyển tiền theo mã QR của đoạn chat đó. Giao dịch cũ vẫn giữ nguyên.
DELETE FROM demo_payees WHERE ref = 'demo-linh';
