CREATE TABLE login_attempts (
  username_hash TEXT PRIMARY KEY,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 4),
  lockout_level INTEGER NOT NULL DEFAULT 0 CHECK (lockout_level BETWEEN 0 AND 5),
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX login_attempts_updated_at ON login_attempts(updated_at);
