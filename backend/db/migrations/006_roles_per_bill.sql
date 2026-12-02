-- Tài khoản không còn vai cố định. Ai tạo bill là Owner của bill đó, ai có phần trong bill là Payer.
-- Quyền quản lý người dùng và mở máy thuộc về token của phiên, không thuộc tài khoản nào.
CREATE TABLE session_tokens (
  token_hash TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
-- Trình duyệt đang giữ token của tài khoản Owner cũ. Token đó thành token của phiên nên không mất dữ liệu.
INSERT INTO session_tokens (token_hash, session_id, created_at)
SELECT account_tokens.token_hash, accounts.session_id, account_tokens.created_at
FROM account_tokens JOIN accounts ON accounts.id = account_tokens.account_id WHERE accounts.role = 'owner';
DELETE FROM account_tokens WHERE account_id IN (SELECT id FROM accounts WHERE role = 'owner');

DROP INDEX accounts_one_owner;
ALTER TABLE accounts DROP COLUMN role;

-- Ghi chú của dữ liệu mẫu cũ còn ghi vai cố định.
UPDATE accounts SET note = 'Dữ liệu mẫu' WHERE note IN ('Owner mẫu', 'Người trả mẫu');
