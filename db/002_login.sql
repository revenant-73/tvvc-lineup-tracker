CREATE TABLE IF NOT EXISTS lineup_sessions (
  token_hash TEXT PRIMARY KEY,
  coach_id TEXT NOT NULL,
  launch_id TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lineup_session_expiry ON lineup_sessions(expires_at);
