import { z } from "zod";
import { coachTeams } from "./matches.mjs";

const label = z.string().trim().min(1).max(36);
const systems = z.enum(["5-1", "4-2", "6-2"]);
const dsOptions = z.enum(["outside1", "outside2", "none"]);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const planShape = z.object({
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
const saveShape = z.object({
  revision: z.int().nonnegative(), plan: planShape, publish: z.boolean(),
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
      sql: "SELECT players FROM lineup_team_rosters WHERE team=?", args: [team],
    });
    const roster = rosterRows.length ? JSON.parse(rosterRows[0].players) : [];
    return json({ revision, ...stored, roster, published: Boolean(row?.published) });
  }
  const input = await readSave(req, saveShape, "plan. Check required roles and use each player once");
  if (input instanceof Response) return input;
  if (input.revision !== revision) return json({ error: "Another coach saved a plan. Reload before editing again." }, 409);
  const id = input.id ?? stored.plans[0]?.id ?? crypto.randomUUID();
  const existing = stored.plans.find(plan => plan.id === id);
  if (!existing && stored.plans.length >= 30) return json({ error: "This team has reached its 30-plan limit." }, 400);
  const item = { id, title: input.title ?? existing?.title ?? "Lineup plan", plan: input.plan };
  const plans = existing ? stored.plans.map(plan => plan.id === id ? item : plan) : [...stored.plans, item];
  const draft = JSON.stringify({ plans, activeId: input.publish ? id : stored.activeId });
  const snapshot = input.publish ? JSON.stringify({ version: 1, system: item.plan.system, dsFor: item.plan.dsFor }) : null;
  const result = await db.execute(revision === 0
    ? { sql: "INSERT INTO lineup_rotation_plans(team,revision,draft,published) VALUES (?,1,?,?) ON CONFLICT(team) DO NOTHING", args: [team,draft,snapshot] }
    : { sql: "UPDATE lineup_rotation_plans SET revision=revision+1,draft=?,published=COALESCE(?,published) WHERE team=? AND revision=?", args: [draft,snapshot,team,revision] });
  return result.rowsAffected ? json({ revision: revision + 1, id, published: input.publish })
    : json({ error: "Another coach saved a plan. Reload before editing again." }, 409);
}
