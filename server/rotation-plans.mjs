import { z } from "zod";
import { plannedCourt, rotationSlots } from "../private-tracker/rotation-lineup.mjs";
import { coachTeams, formations } from "./matches.mjs";

const label = z.string().trim().min(1).max(36);
const systems = z.enum(["5-1", "4-2", "6-2"]);
const dsOptions = z.enum(["outside1", "outside2", "none"]);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const legacyShape = z.object({
  version: z.undefined().optional(),
  starters: z.array(label).length(6),
  setterSub: label.optional(), libero: label, ds: label.optional(), outside: label.optional(),
  dsFor: dsOptions,
  system: systems.default("6-2"),
}).refine(plan => {
  if (plan.system === "6-2" && !plan.setterSub) return false;
  if (plan.dsFor !== "none" && !plan.ds) return false;
  const names = [...plan.starters, plan.libero, plan.outside,
    plan.system === "6-2" ? plan.setterSub : undefined,
    plan.dsFor === "none" ? undefined : plan.ds].filter(Boolean);
  return new Set(names.map(name => name.toLowerCase())).size === names.length;
});
const flexibleShape = z.object({
  version: z.literal(2),
  system: systems,
  starters: z.array(label).length(6),
  liberos: z.array(z.object({
    player: label,
    replaces: z.array(label),
    servesFor: label.optional(),
  })).max(2),
  substitutions: z.array(z.object({
    incoming: label, outgoing: label, rotation: z.int().min(1).max(6),
  })),
  formations: formations.optional(),
  note: z.string().trim().max(160).optional(),
});

function validatePlan(plan) {
  const starters = [...plan.starters, ...plan.liberos.map(entry => entry.player)];
  if (new Set(starters.map(name => name.toLowerCase())).size !== starters.length) {
    throw Error("Choose different players for the starting six and libero assignments.");
  }
  const liberoNames = new Set(plan.liberos.map(entry => entry.player.toLowerCase()));
  for (const sub of plan.substitutions) {
    if (liberoNames.has(sub.incoming.toLowerCase()) || liberoNames.has(sub.outgoing.toLowerCase())) {
      throw Error("Use libero assignments for libero replacements.");
    }
  }
  const slots = rotationSlots(plan);
  const assigned = plan.liberos.flatMap(entry => entry.replaces);
  if (new Set(assigned).size !== assigned.length || plan.liberos.some(entry =>
    entry.replaces.some(name => !slots.some(lineup => lineup.includes(name))) ||
    (entry.servesFor && !entry.replaces.includes(entry.servesFor)))) {
    throw Error("Assign each libero different on-court players and choose a valid serving assignment.");
  }
  return slots;
}

function publicPlan(plan, slots) {
  if (plan.version !== 2) return { version: 1, system: plan.system, dsFor: plan.dsFor };
  const reserves = [...new Set(plan.substitutions.map(sub => sub.incoming))]
    .filter(player => !plan.starters.includes(player));
  // A practice lineup uses role labels in place of athletes. Only these fixed
  // labels may appear publicly; a coach's roster selections stay anonymous.
  const roles = ["Setter 1", "Outside 1", "Middle 1", plan.system === "5-1" ? "Right Side 1" : "Setter 2", "Outside 2", "Middle 2"];
  const labels = plan.starters.map((player, index) => player === roles[index] ? roles[index] : "P" + (index + 1));
  return {
    version: 2, system: plan.system, formations: plan.formations,
    courts: slots.map((_, rotation) => Object.fromEntries(["serve", "receive"].map(mode => [
      mode, plannedCourt(plan, slots, rotation, mode === "serve").map(({ player, libero }) => ({
        libero,
        label: libero ? "Libero " + (plan.liberos.findIndex(entry => entry.player === player) + 1)
          : labels[plan.starters.indexOf(player)] ?? "Sub " + (reserves.indexOf(player) + 1),
      })),
    ]))),
  };
}

const saveShape = z.object({
  revision: z.int().nonnegative(), plan: z.union([flexibleShape, legacyShape]), publish: z.boolean(),
  id: z.uuid().optional(), title: label.optional(),
});

export async function editorTeams(db, env, coach) {
  if (!coach) return [];
  let teams = {};
  try { teams = JSON.parse(env.ROTATION_TEAM_EDITORS || "{}"); } catch {}
  const assignments = { "15-black": env.ROTATION_15_BLACK_EDITORS?.split(",").map(id => id.trim()), ...teams };
  const assigned = Object.keys(assignments).filter(team =>
    team.length <= 36 && slug.test(team) && Array.isArray(assignments[team]) && assignments[team].includes(coach),
  );
  return [...new Set([...assigned, ...(await coachTeams(db, coach)).map(team => team.team)])];
}

const snapshotHeaders = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

function collection(row) {
  const draft = row ? JSON.parse(row.draft) : null;
  if (!draft) return { plans: [], activeId: null };
  if (Array.isArray(draft.plans)) return draft;
  return {
    plans: [{ id: "00000000-0000-4000-8000-000000000001", title: "Original 6-2", plan: { ...draft, system: "6-2" } }],
    activeId: row.published ? "00000000-0000-4000-8000-000000000001" : null,
  };
}

export async function rotationPlan(req, db, env, coach, readSave, json) {
  const [, , , team, suffix] = new URL(req.url).pathname.split("/");
  if (!team || team.length > 36 || !slug.test(team)) return json({ error: "Unknown rotation team." }, 404);
  if (!suffix && !(await editorTeams(db, env, coach)).includes(team)) return json({ error: "You do not have access to this team plan." }, 403);
  const { rows } = await db.execute({
    sql: "SELECT revision, draft, published FROM lineup_rotation_plans WHERE team=?", args: [team],
  });
  const row = rows[0];
  if (suffix === "published") {
    if (req.method !== "GET") return json({ error: "Method unavailable." }, 405);
    return Response.json(row?.published ? JSON.parse(row.published) : { error: "No player view is published yet." }, {
      status: row?.published ? 200 : 404, headers: snapshotHeaders,
    });
  }
  const revision = Number(row?.revision ?? 0);
  const stored = collection(row);
  if (req.method === "GET") {
    const { rows: rosterRows } = await db.execute({
      sql: "SELECT name,players FROM lineup_team_rosters WHERE team=?", args: [team],
    });
    const roster = rosterRows.length ? JSON.parse(rosterRows[0].players) : [];
    return json({ revision, ...stored, roster, teamName: rosterRows[0]?.name, published: Boolean(row?.published) });
  }
  const input = await readSave(req, saveShape, "plan. Check player selections and rotation numbers");
  if (input instanceof Response) return input;
  if (input.revision !== revision) return json({ error: "Another coach saved a plan. Reload before editing again." }, 409);
  let slots;
  if (input.plan.version === 2) {
    try { slots = validatePlan(input.plan); }
    catch (error) { return json({ error: error.message }, 400); }
  }
  const id = input.id ?? stored.plans[0]?.id ?? crypto.randomUUID();
  const existing = stored.plans.find(plan => plan.id === id);
  if (!existing && stored.plans.length >= 30) return json({ error: "This team has reached its 30-plan limit." }, 400);
  const item = { id, title: input.title ?? existing?.title ?? "Lineup plan", plan: input.plan };
  const plans = existing ? stored.plans.map(plan => plan.id === id ? item : plan) : [...stored.plans, item];
  const draft = JSON.stringify({ plans, activeId: input.publish ? id : stored.activeId });
  const snapshot = input.publish ? JSON.stringify(publicPlan(item.plan, slots)) : null;
  const result = await db.execute(revision === 0
    ? { sql: "INSERT INTO lineup_rotation_plans(team,revision,draft,published) VALUES (?,1,?,?) ON CONFLICT(team) DO NOTHING", args: [team,draft,snapshot] }
    : { sql: "UPDATE lineup_rotation_plans SET revision=revision+1,draft=?,published=COALESCE(?,published) WHERE team=? AND revision=?", args: [draft,snapshot,team,revision] });
  return result.rowsAffected ? json({ revision: revision + 1, id, published: input.publish })
    : json({ error: "Another coach saved a plan. Reload before editing again." }, 409);
}
