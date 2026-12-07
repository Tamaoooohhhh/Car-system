ALTER TABLE quote_requests
  ADD COLUMN reminder_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (reminder_opt_in IN (0, 1));

ALTER TABLE quote_requests
  ADD COLUMN reminder_stage INTEGER NOT NULL DEFAULT 0 CHECK (reminder_stage BETWEEN 0 AND 2);

ALTER TABLE quote_requests
  ADD COLUMN reminder_last_sent_at TEXT;

ALTER TABLE quote_requests
  ADD COLUMN reminder_claimed_until TEXT;

ALTER TABLE quote_requests
  ADD COLUMN reminder_replied_at TEXT;

ALTER TABLE quote_requests
  ADD COLUMN reminder_opted_out_at TEXT;

ALTER TABLE quote_requests
  ADD COLUMN reminder_response TEXT CHECK (reminder_response IS NULL OR reminder_response IN ('buy', 'question', 'other'));

CREATE TABLE assistant_reminder_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

INSERT INTO assistant_reminder_settings (id, enabled, updated_at)
VALUES (1, 0, CURRENT_TIMESTAMP);

CREATE TABLE whatsapp_reminder_webhooks (
  message_id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  intent TEXT NOT NULL CHECK (intent IN ('opt_out', 'buy', 'question', 'other')),
  received_at TEXT NOT NULL
);

CREATE INDEX quote_requests_reminder_due
  ON quote_requests(reminder_opt_in, reminder_stage, submitted_at);
