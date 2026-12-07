CREATE TABLE payment_intents (
  id TEXT PRIMARY KEY,
  person_id TEXT,
  account_id TEXT REFERENCES customer_accounts(id),
  customer_name TEXT NOT NULL,
  customer_type TEXT NOT NULL CHECK (customer_type IN ('workshop', 'individual')),
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  city TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  items_json TEXT NOT NULL,
  total_cop INTEGER NOT NULL CHECK (total_cop > 0),
  receipt_token_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'failed', 'expired', 'completed')),
  bold_transaction_id TEXT,
  bold_payment_method TEXT,
  order_id TEXT REFERENCES orders(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_payment_intents_status_created ON payment_intents(status, created_at);
CREATE INDEX idx_payment_intents_account ON payment_intents(account_id);
