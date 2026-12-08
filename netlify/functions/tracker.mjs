import { createClient } from "@libsql/client/web";
import { handle } from "../../server/handler.mjs";
export const config = {
  path: [
    "/auth/start",
    "/auth/finish",
    "/auth/logout",
    "/api/matches",
    "/api/roster",
    "/api/rotation-plans/15-black",
    "/api/rotation-plans/15-black/published",
    "/api/formation-defaults",
    "/api/matches/:id",
  ],
};
export default function tracker(request) {
  return handle(request, process.env, () =>
    createClient({
      url: process.env.LINEUP_TURSO_DATABASE_URL,
      authToken: process.env.LINEUP_TURSO_AUTH_TOKEN,
    }),
  );
}
