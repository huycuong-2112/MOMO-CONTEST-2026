-- Hồ sơ người dùng demo. managed = 1: người dùng được nhập hoặc sửa tay, nên được giữ lại khi Bắt đầu lại.
ALTER TABLE accounts ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN email TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN bank_name TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN bank_account TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN note TEXT NOT NULL DEFAULT '';
-- Số dư dùng khi Bắt đầu lại. balance là số dư hiện tại.
ALTER TABLE accounts ADD COLUMN initial_balance INTEGER NOT NULL DEFAULT 1250000 CHECK (initial_balance >= 0);
ALTER TABLE accounts ADD COLUMN managed INTEGER NOT NULL DEFAULT 0 CHECK (managed IN (0, 1));
