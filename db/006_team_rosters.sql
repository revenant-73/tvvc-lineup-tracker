CREATE TABLE IF NOT EXISTS lineup_team_rosters (
  team TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  players TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lineup_team_coaches (
  team TEXT NOT NULL REFERENCES lineup_team_rosters(team),
  coach_id TEXT NOT NULL,
  PRIMARY KEY (team, coach_id)
);
CREATE INDEX IF NOT EXISTS lineup_team_coaches_by_coach ON lineup_team_coaches(coach_id);
