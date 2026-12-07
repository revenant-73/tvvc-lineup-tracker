CREATE TABLE IF NOT EXISTS lineup_formation_defaults (
  coach_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  formations TEXT NOT NULL
);
