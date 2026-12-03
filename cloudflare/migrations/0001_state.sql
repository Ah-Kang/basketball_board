CREATE TABLE IF NOT EXISTS sessions (
  namespace TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  value TEXT NOT NULL,
  expires INTEGER NOT NULL,
  PRIMARY KEY (namespace, token_hash)
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS collector_reports (
  board TEXT PRIMARY KEY,
  attempted_at TEXT NOT NULL,
  succeeded_at TEXT,
  ok INTEGER NOT NULL,
  titles INTEGER NOT NULL DEFAULT 0,
  events INTEGER NOT NULL DEFAULT 0,
  error TEXT
);
