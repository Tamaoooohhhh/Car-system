ALTER TABLE assistant_conversations ADD COLUMN customer_typing_at TEXT;
ALTER TABLE assistant_conversations ADD COLUMN advisor_typing_at TEXT;

UPDATE assistant_conversations SET rating = NULL, rating_comment = NULL;
