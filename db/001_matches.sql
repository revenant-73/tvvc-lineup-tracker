CREATE TABLE IF NOT EXISTS lineup_matches (
  coach_id TEXT NOT NULL,
  id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  home TEXT NOT NULL,
  away TEXT NOT NULL,
  state TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (coach_id, id)
);
CREATE INDEX IF NOT EXISTS lineup_matches_history ON lineup_matches(coach_id, updated_at DESC);
