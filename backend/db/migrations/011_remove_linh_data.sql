-- Xóa dữ liệu mẫu của Linh: hai bill ca-phe và phim, giao dịch trả cho Linh và các lượt chat Agent có tên Linh.
-- Mã bill do người dùng tạo là UUID, nên không trùng hai mã này. Không động vào người dùng thật tên Linh.
CREATE TEMP TABLE linh_bills AS
SELECT session_id, id FROM bills WHERE id IN ('ca-phe', 'phim') AND owner = 'Linh' AND created_by IS NULL;

CREATE TEMP TABLE linh_intents AS
SELECT id, session_id, transaction_id FROM payment_intents
WHERE ref = 'demo-linh' OR EXISTS (
  SELECT 1 FROM linh_bills WHERE linh_bills.session_id = payment_intents.session_id AND linh_bills.id = payment_intents.bill_id);

CREATE TEMP TABLE linh_transactions AS
SELECT session_id, id, payer_account_id, amount FROM transactions
WHERE EXISTS (
    SELECT 1 FROM linh_intents WHERE linh_intents.session_id = transactions.session_id AND linh_intents.transaction_id = transactions.id)
  OR EXISTS (
    SELECT 1 FROM linh_bills WHERE linh_bills.session_id = transactions.session_id AND linh_bills.id = transactions.bill_id);

-- Xóa giao dịch thì hoàn tiền cho người trả, để số dư vẫn khớp với lịch sử. Linh không có ví.
UPDATE accounts SET balance = balance + (SELECT SUM(amount) FROM linh_transactions WHERE payer_account_id = accounts.id)
WHERE id IN (SELECT payer_account_id FROM linh_transactions);
DELETE FROM transactions WHERE (session_id, id) IN (SELECT session_id, id FROM linh_transactions);
DELETE FROM payment_intents WHERE id IN (SELECT id FROM linh_intents);

-- Khóa ngoại đang tắt khi nâng cấp, nên phải xóa từng bảng con trước.
DELETE FROM notifications WHERE (session_id, bill_id) IN (SELECT session_id, id FROM linh_bills);
DELETE FROM reminders WHERE (session_id, bill_id) IN (SELECT session_id, id FROM linh_bills);
DELETE FROM debts WHERE (session_id, bill_id) IN (SELECT session_id, id FROM linh_bills);
DELETE FROM shares WHERE (session_id, bill_id) IN (SELECT session_id, id FROM linh_bills);
DELETE FROM bills WHERE (session_id, id) IN (SELECT session_id, id FROM linh_bills);

-- instr() phân biệt hoa thường, nên không xóa nhầm "linh hoạt". Phiên có người tên Linh thật thì giữ nguyên đoạn chat.
UPDATE agent_chats SET turns = (
  SELECT json_group_array(json(value)) FROM (
    SELECT value FROM json_each(agent_chats.turns) WHERE instr(value, 'Linh') = 0 ORDER BY key))
WHERE instr(turns, 'Linh') > 0 AND NOT EXISTS (
  SELECT 1 FROM accounts AS me JOIN accounts AS other ON other.session_id = me.session_id
  WHERE me.id = agent_chats.account_id AND instr(other.name, 'Linh') > 0
) AND NOT EXISTS (
  SELECT 1 FROM accounts AS me JOIN shares ON shares.session_id = me.session_id
  WHERE me.id = agent_chats.account_id AND instr(shares.name, 'Linh') > 0);

DROP TABLE linh_transactions;
DROP TABLE linh_intents;
DROP TABLE linh_bills;
