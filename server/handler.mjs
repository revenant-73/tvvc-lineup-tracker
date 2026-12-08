import {
  finish,
  logout,
  privateHeaders,
  sessionCoach,
  start,
} from "./auth.mjs";
import {
  getCoachRoster,
  rosterSave,
  saveCoachRoster,
  defaultsSave,
  getFormationDefaults,
  saveFormationDefaults,
  getLineupMatch,
  lineupSave,
  listLineupMatches,
  matchId,
  saveLineupMatch,
} from "./matches.mjs";

import { editorTeams, rotationPlan } from "./rotation-plans.mjs";

const json = (body, status = 200) =>
  Response.json(body, { status, headers: privateHeaders });
async function readSave(req, schema = lineupSave, subject = "match") {
  if (
    req.headers.get("content-type")?.split(";")[0].trim() !== "application/json"
  )
    return json({ error: "Expected JSON." }, 415);
  const reader = req.body?.getReader();
  if (!reader) return json({ error: `Missing ${subject}.` }, 400);
  const chunks = [];
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 1024 * 1024) {
      await reader.cancel();
      return json({ error: "Request exceeds the 1 MB limit." }, 413);
    }
    chunks.push(value);
  }
  try {
    const input = schema.safeParse(
      JSON.parse(Buffer.concat(chunks).toString()),
    );
    return input.success ? input.data : json({ error: `Invalid ${subject}.` }, 400);
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
}

export async function handle(req, env, connect) {
  const url = new URL(req.url);
  if (url.origin !== env.TRACKER_ORIGIN)
    return json({ error: "Open the tracker at its configured address." }, 403);
  const post = req.method === "POST";
  if (post && req.headers.get("origin") !== url.origin)
    return json({ error: "Invalid origin." }, 403);
  if (!post && req.method !== "GET")
    return json({ error: "Method unavailable." }, 405);
  let db;
  try {
    if (url.pathname === "/auth/start" && !post) return start(req, env);
    db = connect();
    if (url.pathname === "/auth/finish" && !post)
      return await finish(req, db, env);
    if (url.pathname === "/auth/logout" && post) return await logout(req, db);
    if (/^\/api\/rotation-plans\/[^/]+\/published$/.test(url.pathname))
      return await rotationPlan(req, db, env, null, readSave, json);
    const coach = await sessionCoach(req, db);
    if (!coach) return json({ error: "Sign in through the Coaches Hub." }, 401);
    if (/^\/api\/rotation-plans\/[^/]+$/.test(url.pathname))
      return await rotationPlan(req, db, env, coach, readSave, json);
    if (url.pathname === "/api/formation-defaults") {
      if (!post) return json({ coach, ...await getFormationDefaults(db, coach) });
      const input = await readSave(req, defaultsSave, "formation defaults");
      if (input instanceof Response) return input;
      if (input.coach !== coach) return json({ error: "Sign in with the original coach account." }, 403);
      const revision = await saveFormationDefaults(db, coach, input);
      return revision ? json({ revision }) : json({ error: "Your defaults changed in another session. Reload this match before replacing them." }, 409);
    }
    if (url.pathname === "/api/roster") {
      if (!post) return json({ coach, ...await getCoachRoster(db, coach) });
      const input = await readSave(req, rosterSave, "roster");
      if (input instanceof Response) return input;
      if (input.coach !== coach) return json({ error: "Sign in with the original coach account." }, 403);
      const revision = await saveCoachRoster(db, coach, input);
      return revision ? json({ revision }) : json({
        error: "Your roster changed on another device. Close and reopen the roster to see those changes.",
        roster: await getCoachRoster(db, coach),
      }, 409);
    }
    if (url.pathname === "/api/matches") {
      if (!post)
        return json({ coach, rotationTeams: await editorTeams(db, env, coach), matches: await listLineupMatches(db, coach), roster: await getCoachRoster(db, coach) });
      const input = await readSave(req);
      if (input instanceof Response) return input;
      if (input.coach !== coach)
        return json({ error: "Sign in with the original coach account." }, 403);
      const revision = await saveLineupMatch(db, coach, input);
      return revision
        ? json({ revision })
        : json({ error: "Another device saved this match." }, 409);
    }
    const id = url.pathname.slice("/api/matches/".length);
    if (
      !post &&
      url.pathname.startsWith("/api/matches/") &&
      matchId.safeParse(id).success
    ) {
      const row = await getLineupMatch(db, coach, id);
      return json({
        coach,
        roster: await getCoachRoster(db, coach),
        revision: row?.revision ?? 0,
        defaults: await getFormationDefaults(db, coach),
        match: row ? JSON.parse(row.state) : null,
      });
    }
    return json({ error: "Route unavailable." }, 404);
  } catch {
    return json({ error: "Tracker is temporarily unavailable." }, 503);
  } finally {
    db?.close();
  }
}
