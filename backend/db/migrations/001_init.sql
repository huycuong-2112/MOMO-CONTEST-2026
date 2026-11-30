-- Mọi số tiền là số nguyên VND. Mọi mốc thời gian là Unix timestamp (mili giây).
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'payer')),
  name TEXT NOT NULL,
  balance INTEGER NOT NULL CHECK (balance >= 0),
  token_hash TEXT NOT NULL UNIQUE,
  UNIQUE (session_id, role)
);

-- Mã bill chỉ duy nhất trong một phiên, vì phiên nào cũng có bill mẫu "ca-phe".
CREATE TABLE bills (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  owner TEXT NOT NULL,
  note TEXT NOT NULL,
  total INTEGER NOT NULL CHECK (total > 0),
  occurred_at TEXT,
  created_by TEXT REFERENCES accounts(id),
  created_at INTEGER NOT NULL,
  UNIQUE (session_id, id)
);

CREATE TABLE shares (
  session_id TEXT NOT NULL,
  bill_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partial', 'paid', 'overpaid')),
  paid_source TEXT CHECK (paid_source IN ('owner_declared', 'wallet', 'simulator')),
  reminders INTEGER NOT NULL DEFAULT 0,
  account_id TEXT REFERENCES accounts(id),
  PRIMARY KEY (session_id, bill_id, person_id),
  FOREIGN KEY (session_id, bill_id) REFERENCES bills(session_id, id) ON DELETE CASCADE
);

-- Số tiền và số lần nhắc luôn lấy từ shares nên hai máy không lệch nhau.
CREATE TABLE debts (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  bill_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, bill_id, person_id),
  FOREIGN KEY (session_id, bill_id, person_id)
    REFERENCES shares(session_id, bill_id, person_id) ON DELETE CASCADE
);

CREATE TABLE transactions (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('wallet', 'simulator')),
  payer_account_id TEXT REFERENCES accounts(id),
  payee_account_id TEXT REFERENCES accounts(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  content TEXT NOT NULL,
  bill_id TEXT,
  person_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('receipt', 'matched', 'partial', 'overpaid', 'surplus', 'unmatched')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (session_id, id)
);

CREATE TABLE payment_intents (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  payee TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  memo TEXT NOT NULL,
  ref TEXT NOT NULL,
  source TEXT NOT NULL,
  bill_id TEXT,
  person_id TEXT,
  transaction_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  bill_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'simulated',
  created_at INTEGER NOT NULL,
  FOREIGN KEY (session_id, bill_id, person_id)
    REFERENCES shares(session_id, bill_id, person_id) ON DELETE CASCADE
);

CREATE TABLE idempotency_keys (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  bill_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, key)
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
