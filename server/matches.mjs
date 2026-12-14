import { z } from "zod";

export const matchId = z.uuid();
const side = z.enum(["home", "away"]);
const name = z.string().trim().min(1).max(80);
const player = z.object({ name, number: z.string().regex(/^(?:\d{1,2})?$/) });
const playerKey = player => player.number ? "#" + Number(player.number) : player.name.toLowerCase();
export async function coachTeams(db, coach) {
  const { rows } = await db.execute({
    sql: "SELECT r.team, r.name, r.players FROM lineup_team_rosters r JOIN lineup_team_coaches c ON r.team=c.team WHERE c.coach_id=? ORDER BY r.name",
    args: [coach],
  });
  return rows.map(row => ({ team: row.team, name: row.name, players: JSON.parse(row.players) }));
}
export const rosterSave = z.object({
  coach: z.string(),
  revision: z.int().nonnegative(),
  players: z.array(player).max(100).refine(
    rows => new Set(rows.map(p => playerKey(p))).size === rows.length,
  ),
});

export async function getCoachRoster(db, coach) {
  return { ...await readCoachSetting(db, coach, "lineup_coach_rosters", "players", []), teams: await coachTeams(db, coach) };
}
export async function getFormationDefaults(db, coach) {
  return readCoachSetting(db, coach, "lineup_formation_defaults", "formations", {});
}
async function readCoachSetting(db, coach, table, field, fallback) {
  const { rows } = await db.execute({
    sql: `SELECT revision, ${field} FROM ${table} WHERE coach_id=?`,
    args: [coach],
  });
  return rows.length
    ? { revision: Number(rows[0].revision), [field]: JSON.parse(rows[0][field]) }
    : { revision: 0, [field]: fallback };
}

export async function saveCoachRoster(db, coach, { revision, players }) {
  return writeCoachSetting(db, coach, "lineup_coach_rosters", "players", players, revision);
}
export async function saveFormationDefaults(db, coach, { revision, formations }) {
  return writeCoachSetting(db, coach, "lineup_formation_defaults", "formations", formations, revision);
}
async function writeCoachSetting(db, coach, table, field, value, revision) {
  const state = JSON.stringify(value);
  const write = revision === 0
    ? { sql: `INSERT INTO ${table}(coach_id, revision, ${field}) VALUES (?,1,?) ON CONFLICT(coach_id) DO NOTHING`, args: [coach, state] }
    : { sql: `UPDATE ${table} SET revision=revision+1, ${field}=? WHERE coach_id=? AND revision=?`, args: [state, coach, revision] };
  const [, current] = await db.batch([
    write,
    { sql: `SELECT revision, ${field} FROM ${table} WHERE coach_id=?`, args: [coach] },
  ], "write");
  const row = current.rows[0];
  return row?.[field] === state ? Number(row.revision) : null;
}
const lineup = z
  .array(player)
  .length(6)
  .refine((rows) => new Set(rows.map((p) => playerKey(p))).size === 6);
const zone = z.int().min(1).max(6);
const points = z.int().nonnegative();
const rally = z.object({
  winner: side,
  reason: z.enum([
    "Kill",
    "Block",
    "Ace",
    "Service error",
    "Unforced error",
    "Opponent error",
    "Other",
  ]),
  errorType: z.enum(["Serving", "Blocking", "Attacking", "Communication", "Fault"]).optional(),
  score: z.object({ home: points, away: points }),
  serving: side,
  serverName: name,
  rotation: zone,
}).refine(r => r.errorType === undefined || (r.reason === "Unforced error" &&
  (r.errorType !== "Serving" || r.winner !== r.serving)));
const coordinate = z.number().min(0).max(100);
export const formations = z.record(
  z.string().regex(/^[1-6]-(serve|receive)$/),
  z.array(z.object({ x: coordinate, y: coordinate })).length(6),
);
export const defaultsSave = z.object({
  coach: z.string(), revision: points,
  formations: formations.refine(value => Object.keys(value).length === 12),
});
const set = z
  .object({
    number: z.int().min(1).max(5),
    players: lineup,
    awayPlayers: lineup.nullable(),
    liberos: z.array(player).max(2).optional(),
    bench: z.array(player).optional(),
    firstServe: side,
    rallies: z.array(rally),
    substitutions: z.array(
      z.object({
        afterRally: points,
        kind: z.literal("libero").optional(),
        side: side.optional(),
        slot: z.int().min(0).max(5),
        player,
      }),
    ),
    formationDraft: z
      .object({
        rotation: zone,
        mode: z.enum(["serve", "receive"]),
        zone: z.int().min(0).max(5),
        points: z.array(z.object({ x: coordinate, y: coordinate })).length(6),
      })
      .optional(),
    formations,
  })
  .refine((s) =>
    s.substitutions.every(
      (sub) =>
        sub.afterRally <= s.rallies.length &&
        (sub.side !== "away" || s.awayPlayers),
    ),
  );
const match = z
  .object({
    version: z.literal(1),
    sample: z.boolean().optional(),
    bestOf: z.union([z.literal(3), z.literal(5)]),
    home: name,
    away: name,
    sets: z.array(set).min(1).max(5),
  })
  .refine(
    (m) =>
      m.sets.length <= m.bestOf && m.sets.every((s, i) => s.number === i + 1),
  );
export const lineupSave = z.object({
  id: matchId,
  coach: z.string(),
  revision: points,
  match,
});

export async function getLineupMatch(db, coach, id) {
  const { rows } = await db.execute({
    sql: "SELECT revision, state FROM lineup_matches WHERE coach_id=? AND id=?",
    args: [coach, id],
  });
  return rows.length
    ? { revision: Number(rows[0].revision), state: String(rows[0].state) }
    : null;
}
export async function listLineupMatches(db, coach) {
  const { rows } = await db.execute({
    sql: "SELECT id, home, away, updated_at FROM lineup_matches WHERE coach_id=? ORDER BY updated_at DESC, id",
    args: [coach],
  });
  return rows.map((r) => ({
    id: String(r.id),
    home: String(r.home),
    away: String(r.away),
    updated: String(r.updated_at),
  }));
}
export async function saveLineupMatch(db, coach, input) {
  const state = JSON.stringify(input.match);
  const {
    id,
    revision,
    match: { home, away },
  } = input;
  const now = new Date().toISOString();
  const write =
    revision === 0
      ? {
          sql: "INSERT INTO lineup_matches(coach_id,id,revision,home,away,state,updated_at) VALUES(?,?,1,?,?,?,?) ON CONFLICT(coach_id,id) DO NOTHING",
          args: [coach, id, home, away, state, now],
        }
      : {
          sql: "UPDATE lineup_matches SET revision=revision+1,home=?,away=?,state=?,updated_at=? WHERE coach_id=? AND id=? AND revision=?",
          args: [home, away, state, now, coach, id, revision],
        };
  const [changed, current] = await db.batch(
    [
      write,
      {
        sql: "SELECT revision,state FROM lineup_matches WHERE coach_id=? AND id=?",
        args: [coach, id],
      },
    ],
    "write",
  );
  const row = current.rows[0];
  // An acknowledged save and a retry after a lost response have the same result.
  return row && (changed.rowsAffected || row.state === state)
    ? Number(row.revision)
    : null;
}
