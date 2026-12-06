ALTER TABLE assistant_conversations
  ADD COLUMN account_id TEXT REFERENCES customer_accounts(id);

CREATE INDEX assistant_conversations_account_updated
  ON assistant_conversations(account_id, updated_at);
