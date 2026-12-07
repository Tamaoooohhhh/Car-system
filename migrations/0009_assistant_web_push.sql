CREATE TABLE assistant_push_subscriptions (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX assistant_push_subscriptions_conversation
  ON assistant_push_subscriptions(conversation_id);

CREATE TABLE assistant_push_reminders (
  conversation_id TEXT NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL REFERENCES assistant_messages(id) ON DELETE CASCADE,
  claimed_until TEXT,
  sent_at TEXT,
  PRIMARY KEY (conversation_id, message_id)
);

UPDATE assistant_reminder_settings
SET enabled = 1, updated_at = CURRENT_TIMESTAMP
WHERE id = 1;
