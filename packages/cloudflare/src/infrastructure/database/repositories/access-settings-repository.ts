import type { AccessJwtConfig } from "../../cloudflare/identity/access-jwt";
import type { Env } from "../../cloudflare/env";
import { database, hasDatabase } from "../database";

/**
 * The Access application an earlier version learned from the first sign-in, or null (also without a database).
 * Nothing records one any more: it was learned from a request nobody had authenticated.
 */
export async function findLearnedAccessConfig(env: Env): Promise<AccessJwtConfig | null> {
  if (!hasDatabase(env)) return null;
  const row = await database(env)
    .db.selectFrom("access_settings")
    .select(["team_domain", "audience"])
    .where("id", "=", "default")
    .executeTakeFirst();
  return row ? { teamDomain: row.team_domain, audience: row.audience } : null;
}
