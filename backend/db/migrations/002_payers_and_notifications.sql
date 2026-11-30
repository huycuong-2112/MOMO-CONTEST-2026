-- Mỗi người trả có một tài khoản riêng, và mỗi tài khoản có thể có nhiều token.
-- name_key() là hàm Python đăng ký trong src/db.py, dùng để so tên không phân biệt hoa thường.
CREATE TABLE account_tokens (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
INSERT INTO account_tokens (token_hash, account_id, created_at)
SELECT accounts.token_hash, accounts.id, sessions.created_at
FROM accounts JOIN sessions ON sessions.id = accounts.session_id;

CREATE TABLE accounts_new (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'payer')),
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  balance INTEGER NOT NULL CHECK (balance >= 0),
  UNIQUE (session_id, name_key)
);
INSERT INTO accounts_new (id, session_id, role, name, name_key, balance)
SELECT id, session_id, role, name, name_key(name), balance FROM accounts ORDER BY rowid;
DROP TABLE accounts;
ALTER TABLE accounts_new RENAME TO accounts;
CREATE UNIQUE INDEX accounts_one_owner ON accounts(session_id) WHERE role = 'owner';

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  bill_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bill', 'reminder')),
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  FOREIGN KEY (session_id, bill_id, person_id)
    REFERENCES shares(session_id, bill_id, person_id) ON DELETE CASCADE
);
CREATE INDEX notifications_account ON notifications(account_id);

-- Bill đã tạo trước đây: tạo tài khoản cho người trả, trừ phần mà người tạo bill đã khai là đã trả.
INSERT OR IGNORE INTO accounts (id, session_id, role, name, name_key, balance)
SELECT lower(hex(randomblob(16))), shares.session_id, 'payer', shares.name, name_key(shares.name), 1250000
FROM shares JOIN bills ON bills.session_id = shares.session_id AND bills.id = shares.bill_id
WHERE bills.created_by IS NOT NULL AND shares.account_id IS NULL
  AND shares.paid_source IS NOT 'owner_declared' AND name_key(shares.name) <> name_key(bills.owner)
ORDER BY bills.seq, shares.position;

UPDATE shares SET account_id = (
  SELECT accounts.id FROM accounts
  WHERE accounts.session_id = shares.session_id AND accounts.role = 'payer' AND accounts.name_key = name_key(shares.name)
)
WHERE account_id IS NULL AND paid_source IS NOT 'owner_declared';

-- Các bill và lời nhắc cũ cũng hiện thành thông báo.
INSERT INTO notifications (session_id, account_id, bill_id, person_id, kind, created_at)
SELECT shares.session_id, shares.account_id, shares.bill_id, shares.person_id, 'bill', bills.created_at
FROM shares JOIN bills ON bills.session_id = shares.session_id AND bills.id = shares.bill_id
WHERE bills.created_by IS NOT NULL AND shares.account_id IS NOT NULL AND shares.account_id <> bills.created_by
ORDER BY bills.seq, shares.position;

INSERT INTO notifications (session_id, account_id, bill_id, person_id, kind, created_at)
SELECT shares.session_id, shares.account_id, shares.bill_id, shares.person_id, 'reminder', reminders.created_at
FROM reminders JOIN shares USING (session_id, bill_id, person_id)
WHERE shares.account_id IS NOT NULL AND shares.account_id <> reminders.account_id
ORDER BY reminders.id;
