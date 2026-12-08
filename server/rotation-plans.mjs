import { z } from "zod";

const label = z.string().trim().min(1).max(36);
const team = "15-black";
const endpoint = "/api/rotation-plans/15-black";
const shape = z.object({
  starters: z.array(label).length(6),
  setterSub: label, libero: label, ds: label, outside: label,
  dsFor: z.enum(["outside1", "outside2", "none"]),
}).refine(plan => {
  const names = [...plan.starters, plan.setterSub, plan.libero, plan.ds, plan.outside];
  return new Set(names.map(name => name.toLowerCase())).size === names.length;
});
const saveShape = z.object({ revision: z.int().nonnegative(), plan: shape, publish: z.boolean() });

export function isEditor(env, coach) {
  return Boolean(coach && env.ROTATION_15_BLACK_EDITORS?.split(",").map(id => id.trim()).includes(coach));
}

export async function rotationPlan(req, db, env, coach, readSave, json) {
  const path = new URL(req.url).pathname;
  if (path === endpoint + "/published") {
    if (req.method !== "GET") return json({ error: "Method unavailable." }, 405);
    const { rows } = await db.execute({ sql: "SELECT published FROM lineup_rotation_plans WHERE team=?", args: [team] });
    const snapshot = rows[0]?.published;
    return Response.json(snapshot ? JSON.parse(snapshot) : { error: "No player view is published yet." }, {
      status: snapshot ? 200 : 404,
      headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  }
  if (!isEditor(env, coach)) return json({ error: "You do not have access to this team plan." }, 403);
  if (req.method === "GET") {
    const { rows } = await db.execute({ sql: "SELECT revision, draft, published FROM lineup_rotation_plans WHERE team=?", args: [team] });
    const row = rows[0];
    if (!row) return json({ error: "The team plan has not been set up yet." }, 404);
    return json({ revision: Number(row.revision), plan: JSON.parse(row.draft), published: Boolean(row.published) });
  }
  const input = await readSave(req, saveShape, "plan. Each player must have a different name");
  if (input instanceof Response) return input;
  const { revision, plan, publish } = input;
  const draft = JSON.stringify(plan);
  const snapshot = publish ? JSON.stringify({ version: 1, dsFor: plan.dsFor }) : null;
  const result = await db.execute(revision === 0
    ? { sql: "INSERT INTO lineup_rotation_plans(team,revision,draft,published) VALUES (?,1,?,?) ON CONFLICT(team) DO NOTHING", args: [team,draft,snapshot] }
    : { sql: "UPDATE lineup_rotation_plans SET revision=revision+1,draft=?,published=COALESCE(?,published) WHERE team=? AND revision=?", args: [draft,snapshot,team,revision] });
  return result.rowsAffected ? json({ revision: revision + 1, published: publish })
    : json({ error: "Another coach saved this plan. Reload before editing again." }, 409);
}
