CREATE TABLE IF NOT EXISTS lineup_rotation_plans (
  team TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  draft TEXT NOT NULL,
  published TEXT
);
