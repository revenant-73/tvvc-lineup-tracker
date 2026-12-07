CREATE TABLE IF NOT EXISTS lineup_coach_rosters (
  coach_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  players TEXT NOT NULL
);
