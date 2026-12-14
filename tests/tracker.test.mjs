import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { handle } from "../server/handler.mjs";

test("a Hub launch opens a private session, saves a draft, and protects revisions and coach history", async (t) => {
  const db = createClient({ url: ":memory:" });
  t.after(() => db.close());
  const connect = () => ({
    execute: db.execute.bind(db),
    batch: db.batch.bind(db),
    close() {},
  });
  for (const file of ["001_matches.sql", "002_login.sql", "003_coach_rosters.sql", "004_formation_defaults.sql", "005_rotation_plans.sql", "006_team_rosters.sql"])
    await db.executeMultiple(
      readFileSync(new URL("../db/" + file, import.meta.url), "utf8"),
    );
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const env = {
    TRACKER_ORIGIN: "https://tracker.test",
    HUB_ORIGIN: "https://hub.test",
    ROTATION_15_BLACK_EDITORS: "coach-a",
    LINEUP_VERIFY_KEY: publicKey
      .export({ format: "der", type: "spki" })
      .toString("base64"),
  };
  const get = (path, cookie = "") =>
    handle(
      new Request(env.TRACKER_ORIGIN + path, { headers: { cookie } }),
      env,
      connect,
    );
  const post = (path, cookie, input) =>
    handle(
      new Request(env.TRACKER_ORIGIN + path, {
        method: "POST",
        headers: {
          cookie,
          origin: env.TRACKER_ORIGIN,
          "content-type": "application/json",
        },
        body: JSON.stringify(input),
      }),
      env,
      connect,
    );
  const id = randomUUID();
  async function login(coach, planner = false) {
    const start = await get(planner ? "/auth/start?app=planner" : "/auth/start?match=" + id);
    const challenge = new URL(start.headers.get("location")).searchParams.get(
      "challenge",
    );
    const flow = start.headers.getSetCookie()[0].split(";")[0];
    const claims = {
      iss: env.HUB_ORIGIN,
      aud: env.TRACKER_ORIGIN,
      sub: coach,
      challenge,
      exp: Math.floor(Date.now() / 1000) + 60,
      jti: randomUUID(),
    };
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const path =
      "/auth/finish?code=" +
      payload +
      "." +
      sign(null, Buffer.from(payload), privateKey).toString("base64url");
    assert.equal((await get(path)).status, 403);
    const finish = await get(path, flow);
    assert.equal(finish.headers.get("location"), planner ? "/?app=planner" : "/match?id=" + id);
    assert.equal((await get(path, flow)).status, 403);
    return finish.headers.getSetCookie()[0].split(";")[0];
  }
  assert.equal((await get("/api/matches")).status, 401);
  const cookie = await login("coach-a", true);
  const path = "/api/rotation-plans/15-black";
  const plan = {
    starters: ["A", "B", "C", "D", "E", "F"],
    setterSub: "G", libero: "H", ds: "I", outside: "J", dsFor: "outside1",
  };
  assert.equal((await get(path)).status, 401);
  assert.equal((await get(path, await login("other-coach"))).status, 403);
  assert.equal((await get(path + "/published")).status, 404);
  assert.equal((await post(path, cookie, { revision: 0, plan, publish: true })).status, 200);
  const initial = await (await get(path, cookie)).json();
  assert.equal(initial.revision, 1);
  assert.deepEqual(initial.plans[0].plan, { ...plan, system: "6-2" });
  assert.equal(initial.activeId, initial.plans[0].id);
  const teamRoster = [{ name: "Roster selection", number: "" }];
  await db.execute({
    sql: "INSERT INTO lineup_team_rosters(team,name,players) VALUES (?,?,?)",
    args: ["15-black", "15 Black", JSON.stringify(teamRoster)],
  });
  assert.deepEqual((await (await get(path, cookie)).json()).roster, teamRoster);
  assert.deepEqual((await (await get("/api/roster", cookie)).json()).teams, []);
  assert.equal((await get(path, await login("unassigned-coach"))).status, 403);
  assert.equal((await post(path, cookie, { revision: 0, plan, publish: true })).status, 409);
  const draft = { ...plan, dsFor: "outside2", system: "5-1" };
  const otherId = randomUUID();
  assert.equal((await post(path, cookie, { revision: 1, id: otherId, plan: draft, publish: false })).status, 200);
  assert.deepEqual(await (await get(path + "/published")).json(), { version: 1, system: "6-2", dsFor: "outside1" });
  assert.equal((await post(path, cookie, { revision: 2, id: otherId, plan: draft, publish: true })).status, 200);
  assert.deepEqual(await (await get(path + "/published")).json(), { version: 1, system: "5-1", dsFor: "outside2" });
  const final = await (await get(path, cookie)).json();
  assert.equal(final.plans.length, 2);
  assert.equal(final.activeId, otherId);
  await db.execute({ sql: "INSERT INTO lineup_team_rosters(team,name,players) VALUES (?,?,?)", args: [
    "test-team", "Test Team", JSON.stringify([{ name: "Named player", number: "" }]),
  ] });
  await db.execute("INSERT INTO lineup_team_coaches(team,coach_id) VALUES ('test-team','coach-a')");
  assert.deepEqual((await (await get("/api/roster", cookie)).json()).teams[0].players, [{ name: "Named player", number: "" }]);
  assert.deepEqual((await (await get("/api/roster", await login("different-coach"))).json()).teams, []);
  const teamPlan = "/api/rotation-plans/test-team";
  const flexible = {
    version: 2, system: "5-1",
    starters: ["Setter Name", "B", "C", "D", "E", "F"],
    liberos: [
      { player: "First Libero", replaces: ["C"] },
      { player: "Second Libero", replaces: ["F"], servesFor: "F" },
    ],
    substitutions: [
      { rotation: 2, incoming: "Reserve Name", outgoing: "B" },
      { rotation: 4, incoming: "B", outgoing: "Reserve Name" },
    ],
    formations: {"2-serve":Array.from({length:6}, () => ({x:25,y:70}))},
    note: "Private details",
  };
  const invalid = { ...flexible, substitutions: [{ rotation: 2, incoming: "C", outgoing: "B" }] };
  assert.equal((await post(teamPlan, cookie, { revision: 0, plan: invalid, publish: true })).status, 400);
  assert.equal((await post(teamPlan, cookie, { revision: 0, plan: flexible, publish: true })).status, 200);
  assert.deepEqual((await (await get(teamPlan, cookie)).json()).plans[0].plan, flexible);
  const publicView = await (await get(teamPlan + "/published")).json();
  assert.equal(publicView.version, 2);
  assert.deepEqual(publicView.formations, flexible.formations);
  assert.deepEqual(publicView.courts[1].serve[0], { label: "Sub 1", libero: false });
  assert.deepEqual(publicView.courts[2].receive[5], { label: "Sub 1", libero: false });
  assert.deepEqual(publicView.courts[3].serve[4], { label: "P2", libero: false });
  assert.deepEqual(publicView.courts[2].serve[0], { label: "P3", libero: false });
  assert.deepEqual(publicView.courts[2].receive[0], { label: "Libero 1", libero: true });
  assert.deepEqual(publicView.courts[5].serve[0], { label: "Libero 2", libero: true });
  assert.doesNotMatch(JSON.stringify(publicView), /Setter Name|Reserve Name|First Libero|Second Libero|Private details/);
  const practicePlan = {
    version: 2, system: "4-2",
    starters: ["Setter 1", "Outside 1", "Middle 1", "Setter 2", "Outside 2", "Private Athlete"],
    liberos: [], substitutions: [],
  };
  assert.equal((await post(teamPlan, cookie, { revision: 1, id: randomUUID(), plan: practicePlan, publish: true })).status, 200);
  const practiceView = await (await get(teamPlan + "/published")).json();
  assert.deepEqual(practiceView.courts[0].receive.map(player => player.label),
    ["Setter 1", "Outside 1", "Middle 1", "Setter 2", "Outside 2", "P6"]);
  assert.doesNotMatch(JSON.stringify(practiceView), /Private Athlete/);
  const players = Array.from({ length: 6 }, (_, i) => ({
    number: i < 2 ? "" : "" + (i + 1),
    name: "Player " + (i + 1),
  }));
  const formationDraft = {
    rotation: 1,
    mode: "serve",
    zone: 0,
    points: players.map(() => ({ x: 10, y: 80 })),
  };
  const match = {
    version: 1,
    bestOf: 3,
    home: "Home",
    away: "Visitor",
    sets: [
      {
        number: 1,
        players,
        awayPlayers: null,
        firstServe: "home",
        rallies: [{
          winner: "away", reason: "Unforced error", errorType: "Serving",
          serving: "home", serverName: "Libero", rotation: 1, score: { home: 0, away: 1 },
        }],
        liberos: [{ name: "Libero", number: "12" }],
        bench: [{ name: "Reserve", number: "14" }],
        substitutions: [{ side: "home", slot: 0, afterRally: 0, player: { name: "Libero", number: "12" }, kind: "libero" }],
        formations: {},
        formationDraft,
      },
    ],
  };
  const save = { coach: "coach-a", id, revision: 0, match };
  assert.equal(
    (await (await post("/api/matches", cookie, save)).json()).revision,
    1,
  );
  assert.equal(
    (await (await post("/api/matches", cookie, save)).json()).revision,
    1,
  );
  assert.equal(
    (
      await post("/api/matches", cookie, {
        ...save,
        match: { ...match, away: "Other" },
      })
    ).status,
    409,
  );
  assert.deepEqual(
    (await (await get("/api/matches/" + id, cookie)).json()).match,
    match,
  );
  const other = await login("coach-b");
  const defaultsPath = "/api/formation-defaults";
  const formations = {};
  for (let r = 1; r <= 6; r++) {
    for (const phase of ["serve", "receive"]) {
      formations[`${r}-${phase}`] = players.map((_, i) => ({ x: i * 10 + r, y: phase === "serve" ? 70 : 20 }));
    }
  }
  const defaults = { coach: "coach-a", revision: 0, formations };
  assert.equal((await post(defaultsPath, "", defaults)).status, 401);
  assert.equal((await post(defaultsPath, other, defaults)).status, 403);
  assert.equal((await post(defaultsPath, cookie, { ...defaults, formations: {} })).status, 400);
  for (let i = 0; i < 2; i++) assert.deepEqual(await (await post(defaultsPath, cookie, defaults)).json(), { revision: 1 });
  const changed = { ...formations, "1-serve": formations["1-receive"] };
  assert.equal((await post(defaultsPath, cookie, { ...defaults, formations: changed })).status, 409);
  assert.equal((await post(defaultsPath, cookie, { ...defaults, formations: changed, revision: 1 })).status, 200);
  const freshLogin = await login("coach-a");
  assert.deepEqual((await (await get("/api/matches/" + randomUUID(), freshLogin)).json()).defaults, { revision: 2, formations: changed });
  assert.deepEqual((await (await get(defaultsPath, other)).json()).formations, {});
  const roster = { coach: "coach-a", revision: 0, players: [...players, { number: "07", name: "Bench player" }] };
  assert.equal((await get("/api/roster")).status, 401);
  assert.equal((await post("/api/roster", other, roster)).status, 403);
  assert.equal((await post("/api/roster", cookie, {
    ...roster, players: [...roster.players, { number: "7", name: "Duplicate jersey" }],
  })).status, 400);
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.deepEqual(await (await post("/api/roster", cookie, roster)).json(), { revision: 1 });
  }
  assert.deepEqual((await (await get("/api/matches", cookie)).json()).roster.players, roster.players);
  assert.deepEqual((await (await get("/api/matches/" + randomUUID(), cookie)).json()).roster.players, roster.players);
  assert.deepEqual((await (await get("/api/roster", other)).json()).players, []);
  assert.equal((await post("/api/roster", cookie, { ...roster, players })).status, 409);
  assert.deepEqual(await (await post("/api/roster", cookie, { ...roster, revision: 1, players })).json(), { revision: 2 });
  assert.deepEqual((await (await get("/api/matches/" + id, cookie)).json()).match, match);
  assert.equal(
    (await (await get("/api/matches", other)).json()).matches.length,
    0,
  );
  assert.equal((await post("/api/matches", other, save)).status, 403);
  assert.equal((await post("/auth/logout", cookie, {})).status, 204);
  assert.equal((await get("/api/matches", cookie)).status, 401);
});
