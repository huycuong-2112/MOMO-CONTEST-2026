-- Tin nhắn giữa hai người dùng trong cùng phiên. Xóa một người thì tin nhắn của họ cũng bị xóa.
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  key TEXT NOT NULL, -- gửi lại cùng mã thì không tạo thêm tin
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  CHECK (sender_id <> recipient_id),
  UNIQUE (sender_id, key)
);
CREATE INDEX messages_sender ON messages(sender_id, recipient_id, id);
CREATE INDEX messages_recipient ON messages(recipient_id, sender_id, id);
