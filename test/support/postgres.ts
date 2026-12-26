/**
 * PostgreSQL for tests: PGlite (Postgres compiled to WebAssembly, in process) with migrations-postgres/ applied,
 * behind the same pool interface as node-postgres. Repositories run against it exactly as against Hyperdrive.
 */
import { readFileSync } from "node:fs";
import { PGlite, types } from "@electric-sql/pglite";
import { inject } from "vitest";
import { postgresDatabase, type SqlDatabase } from "../../packages/cloudflare/src/infrastructure/database/database";
import { closeWhenDone } from "./open-databases";
import { buildPostgresTemplate } from "./postgres-template";

let template: Promise<File | Blob> | null = null;

/**
 * Applying the schema takes a while; databases start from a dump of it, made once per run by the global setup
 * (postgres-template.ts), or once per file if that did not run.
 */
async function freshPGlite() {
  template ??= (async () => {
    const file = inject("pgliteTemplate");
    return file ? new Blob([readFileSync(file)]) : buildPostgresTemplate();
  })();
  const pg = new PGlite({
    loadDataDir: await template,
    parsers: { [types.INT8]: (value: string) => Number(value), [types.NUMERIC]: (value: string) => Number(value) },
  });
  closeWhenDone(pg);
  return pg;
}

const commandOf = (sql: string) =>
  /\b(INSERT|UPDATE|DELETE|MERGE|SELECT)\b/i
    .exec(sql.replace(/^\s*WITH\b[\s\S]*?\)\s*(?=INSERT|UPDATE|DELETE|SELECT)/i, ""))?.[1]
    ?.toUpperCase() ?? "SELECT";

export async function createTestPostgres(): Promise<{ sql: SqlDatabase; pg: PGlite }> {
  const pg = await freshPGlite();
  // One connection, as PGlite has one, lent to one holder at a time like a pool of one: a transaction keeps it
  // until it ends, so transactions run one after another instead of mixing their statements.
  let held: Promise<void> = Promise.resolve();
  const client = {
    query: async (sql: string, parameters: readonly unknown[]) => {
      const result = await pg.query<Record<string, unknown>>(sql, parameters as unknown[]);
      return { command: commandOf(sql), rowCount: result.affectedRows ?? result.rows.length, rows: result.rows };
    },
    release: () => {},
  };
  const pool = {
    connect: async () => {
      let release = () => {};
      const previous = held;
      held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      return { ...client, release };
    },
    end: async () => {},
  };
  return { sql: postgresDatabase(pool as never), pg };
}
