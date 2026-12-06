CREATE TABLE account_consents (
  account_id TEXT PRIMARY KEY REFERENCES customer_accounts(id) ON DELETE CASCADE,
  notice_version TEXT NOT NULL,
  accepted_at TEXT NOT NULL
);
