import { z } from "zod";

export const matchId = z.uuid();
const side = z.enum(["home", "away"]);
const name = z.string().trim().min(1).max(80);
const player = z.object({ name, number: z.string().regex(/^\d{1,2}$/) });
export const rosterSave = z.object({
  coach: z.string(),
  revision: z.int().nonnegative(),
  players: z.array(player).max(100).refine(
    rows => new Set(rows.map(p => Number(p.number))).size === rows.length,
  ),
});

export async function getCoachRoster(db, coach) {
  const { rows } = await db.execute({
    sql: "SELECT revision, players FROM lineup_coach_rosters WHERE coach_id=?",
    args: [coach],
  });
  return rows.length
    ? { revision: Number(rows[0].revision), players: JSON.parse(rows[0].players) }
    : { revision: 0, players: [] };
}

export async function saveCoachRoster(db, coach, { revision, players }) {
  const state = JSON.stringify(players);
  const write = revision === 0
    ? { sql: "INSERT INTO lineup_coach_rosters VALUES (?,1,?) ON CONFLICT(coach_id) DO NOTHING", args: [coach, state] }
    : { sql: "UPDATE lineup_coach_rosters SET revision=revision+1, players=? WHERE coach_id=? AND revision=?", args: [state, coach, revision] };
  const [, current] = await db.batch([
    write,
    { sql: "SELECT revision, players FROM lineup_coach_rosters WHERE coach_id=?", args: [coach] },
  ], "write");
  const row = current.rows[0];
  return row?.players === state ? Number(row.revision) : null;
}
const lineup = z
  .array(player)
  .length(6)
  .refine((rows) => new Set(rows.map((p) => Number(p.number))).size === 6);
const zone = z.int().min(1).max(6);
const points = z.int().nonnegative();
const rally = z.object({
  winner: side,
  reason: z.enum([
    "Kill",
    "Block",
    "Ace",
    "Service error",
    "Opponent error",
    "Other",
  ]),
  score: z.object({ home: points, away: points }),
  serving: side,
  serverName: name,
  rotation: zone,
});
const coordinate = z.number().min(0).max(100);
const set = z
  .object({
    number: z.int().min(1).max(5),
    players: lineup,
    awayPlayers: lineup.nullable(),
    firstServe: side,
    rallies: z.array(rally),
    substitutions: z.array(
      z.object({
        afterRally: points,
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
    formations: z.record(
      z.string().regex(/^[1-6]-(serve|receive)$/),
      z.array(z.object({ x: coordinate, y: coordinate })).length(6),
    ),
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
