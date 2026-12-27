/**
 * Which migrations the database has, for the health checks, diagnostics, backups and exports: the last one applied
 * (wrangler's d1_migrations on D1, scripts/db/migrate-postgres.ts's schema_migrations on Postgres) and the last one
 * this build ships.
 */
import { sql } from "kysely";
import type { Env } from "../cloudflare/env";
import { database, hasDatabase, type SqlDialectName, usesPostgres } from "./database";
import { expectedMigrations } from "./schema";

const dialectOf = (env: Env): SqlDialectName =>
  env.SQL?.dialect === "postgres" || usesPostgres(env) ? "postgres" : "sqlite";

/** The last migration applied. Throws when the database cannot be read. */
export async function latestMigration(env: Env): Promise<string | null> {
  const { db, dialect } = database(env);
  const table = dialect === "postgres" ? "schema_migrations" : "d1_migrations";
  const order = dialect === "postgres" ? "name" : "id";
  const { rows } = await sql<{
    name: string;
  }>`SELECT name FROM ${sql.table(table)} ORDER BY ${sql.ref(order)} DESC LIMIT 1`.execute(db);
  return rows[0]?.name ?? null;
}

/**
 * The configured database's schema state, for health checks and diagnostics: its dialect (null without one: the
 * demo), the last migration applied and the last one this build ships. Nothing about the data.
 */
export function createSchemaStatus(env: Env) {
  return {
    dialect: hasDatabase(env) ? (env.SQL?.dialect ?? (usesPostgres(env) ? "postgres" : "sqlite")) : null,
    expected: expectedMigrations[dialectOf(env)],
    latest: () => latestMigration(env),
  };
}
