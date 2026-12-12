import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";

const digest = (value) =>
  createHash("sha256").update(value).digest("base64url");
const random = () => randomBytes(32).toString("base64url");
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const sessionSeconds = 60 * 60;
const secure = (req) => new URL(req.url).protocol === "https:";
const cookieName = (req, name) =>
  (secure(req) ? "__Host-" : "") + "lineup-" + name;
function cookie(req, name, value, seconds) {
  return (
    cookieName(req, name) +
    "=" +
    value +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
    seconds +
    (secure(req) ? "; Secure" : "")
  );
}
function readCookie(req, name) {
  const prefix = cookieName(req, name) + "=";
  const values = (req.headers.get("cookie") || "")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.startsWith(prefix));
  return values.length === 1 ? values[0].slice(prefix.length) : "";
}
export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};
const redirect = (location, cookies = []) => {
  const headers = new Headers({ ...privateHeaders, Location: location });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 303, headers });
};
export function start(req, env) {
  const verifier = random();
  const target = new URL(req.url).searchParams.get("match") || "";
  const hub = new URL("/coach/lineup", env.HUB_ORIGIN);
  hub.searchParams.set("challenge", digest(verifier));
  return redirect(hub.href, [
    cookie(
      req,
      "flow",
      verifier + "." + (uuid.test(target) ? target : new URL(req.url).searchParams.get("app") === "planner" ? "planner" : ""),
      300,
    ),
  ]);
}
function invalid() {
  return new Response(
    "This sign-in link expired. Open the tracker again from the Coaches Hub.",
    { status: 403, headers: privateHeaders },
  );
}
export async function finish(req, db, env) {
  const now = Math.floor(Date.now() / 1000);
  const [verifier, matchId] = readCookie(req, "flow").split(".");
  const code = new URL(req.url).searchParams.get("code") || "";
  if (!verifier || code.length > 3072) return invalid();
  const [payload, sig, extra] = code.split(".");
  if (!payload || !sig || extra !== undefined) return invalid();
  const key = createPublicKey({
    key: Buffer.from(env.LINEUP_VERIFY_KEY, "base64"),
    format: "der",
    type: "spki",
  });
  if (!verify(null, Buffer.from(payload), key, Buffer.from(sig, "base64url")))
    return invalid();
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString());
  } catch {
    return invalid();
  }
  if (
    data?.iss !== env.HUB_ORIGIN ||
    data.aud !== env.TRACKER_ORIGIN ||
    data.challenge !== digest(verifier) ||
    typeof data.sub !== "string" ||
    !data.sub ||
    !uuid.test(data.jti) ||
    !Number.isSafeInteger(data.exp) ||
    data.exp <= now ||
    data.exp > now + 90
  )
    return invalid();
  const session = random();
  const [, changed] = await db.batch(
    [
      { sql: "DELETE FROM lineup_sessions WHERE expires_at <= ?", args: [now] },
      {
        sql: "INSERT INTO lineup_sessions(token_hash,coach_id,launch_id,expires_at) VALUES(?,?,?,?) ON CONFLICT(launch_id) DO NOTHING",
        args: [digest(session), data.sub, data.jti, now + sessionSeconds],
      },
    ],
    "write",
  );
  if (!changed.rowsAffected) return invalid();
  return redirect(
    matchId && uuid.test(matchId) ? "/match?id=" + matchId : matchId === "planner" ? "/?app=planner" : "/",
    [
      cookie(req, "session", session, sessionSeconds),
      cookie(req, "flow", "", 0),
    ],
  );
}
export async function sessionCoach(req, db) {
  const token = readCookie(req, "session");
  if (!/^[\w-]{43}$/.test(token)) return null;
  const { rows } = await db.execute({
    sql: "SELECT coach_id FROM lineup_sessions WHERE token_hash=? AND expires_at>?",
    args: [digest(token), Math.floor(Date.now() / 1000)],
  });
  return rows.length ? String(rows[0].coach_id) : null;
}
export async function logout(req, db) {
  // Keep the consumed launch ID until expiry, including after an immediate sign-out.
  const token = readCookie(req, "session");
  if (token)
    await db.execute({
      sql: "UPDATE lineup_sessions SET token_hash=? WHERE token_hash=?",
      args: [digest(random()), digest(token)],
    });
  return new Response(null, {
    status: 204,
    headers: { ...privateHeaders, "Set-Cookie": cookie(req, "session", "", 0) },
  });
}
