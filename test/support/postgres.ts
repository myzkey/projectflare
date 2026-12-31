/**
 * PostgreSQL for tests, behind the same pool interface as node-postgres, with migrations-postgres/ applied.
 * Repositories run against it exactly as against Hyperdrive.
 *
 * - By default PGlite (Postgres compiled to WebAssembly, in process): one connection, lent like a pool of one, so
 *   transactions run one after another and row locks are never contended.
 * - With TEST_POSTGRES_URL set (CI's `postgres` job), a real server: each database is a copy of a migrated template
 *   (postgres-template.ts), reached through the production pool (`postgresPool`: node-postgres, three connections,
 *   the type parsers), so concurrent requests really overlap. The URL's database is used only to create the copies.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite, types } from "@electric-sql/pglite";
import pg from "pg";
import { inject } from "vitest";
import {
  postgresDatabase,
  postgresPool,
  type SqlDatabase,
} from "../../packages/cloudflare/src/infrastructure/database/database";
import { closeWhenDone } from "./open-databases";
import { buildPostgresTemplate, postgresServerUrl, withDatabaseName } from "./postgres-template";

/** Whether PostgreSQL tests run on a real server (TEST_POSTGRES_URL), where transactions run at the same time. */
export const postgresServer = Boolean(postgresServerUrl);

/** The test's own access to the database, which `statements` does not record. */
export type TestPostgresClient = {
  query<T = Record<string, unknown>>(sql: string, parameters?: unknown[]): Promise<{ rows: T[] }>;
  /** Runs one or more statements without parameters. */
  exec(sql: string): Promise<unknown>;
};

/** Records a statement the application ran, leaving out how transactions begin and end. */
const recorder = (statements: string[] | undefined) => (sql: string) => {
  if (statements && !/^\s*(begin|commit|rollback)\b/i.test(sql)) statements.push(sql);
};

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

async function pglitePostgres(record: (sql: string) => void) {
  const pg = await freshPGlite();
  // One connection, as PGlite has one, lent to one holder at a time like a pool of one: a transaction keeps it
  // until it ends, so transactions run one after another instead of mixing their statements.
  let held: Promise<void> = Promise.resolve();
  const client = {
    query: async (sql: string, parameters: readonly unknown[]) => {
      record(sql);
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
  return { sql: postgresDatabase(pool as never), pg: pg as TestPostgresClient };
}

/** Runs one statement on the server's own database (to create and drop the test databases). */
async function onServer(url: string, statement: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

/** Ignores only the server ending a connection because its test database is being dropped. */
function ignoreShutdown(error: Error & { code?: string }) {
  if (error.code !== "57P01") throw error;
}

async function serverPostgres(url: string, record: (sql: string) => void) {
  const templateName = inject("postgresTemplate");
  const name = `${templateName}_${randomBytes(6).toString("hex")}`;
  await onServer(url, `CREATE DATABASE "${name}" TEMPLATE "${templateName}"`);
  const connectionString = withDatabaseName(url, name);
  const pool = await postgresPool(connectionString);
  pool.on("connect", (client) => {
    const query = client.query.bind(client) as (...args: unknown[]) => unknown;
    client.query = ((...args: unknown[]) => {
      if (typeof args[0] === "string") record(args[0]);
      return query(...args);
    }) as typeof client.query;
  });
  const sql = postgresDatabase(pool);
  // The test's own statements go through a connection of their own, outside the recorded pool.
  const own = new pg.Pool({ connectionString, max: 1 });
  // DROP DATABASE ... WITH (FORCE) ends any connection still closing with 57P01 (admin_shutdown); a pool reports
  // that as an "error" event, which would otherwise surface as an unhandled error after the test passed.
  for (const each of [pool, own]) each.on("error", ignoreShutdown);
  closeWhenDone({
    close: async () => {
      await Promise.allSettled([sql.close(), own.end()]);
      await onServer(url, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    },
  });
  const client: TestPostgresClient = {
    query: async <T>(text: string, parameters?: unknown[]) => ({
      rows: (await own.query(text, parameters)).rows as T[],
    }),
    exec: (text) => own.query(text),
  };
  // Each connection of the application's pool, held all at once so none is missed, flushes its statistics. A
  // backend flushes them at most once a second, otherwise later, when idle: unflushed, a read counts in a later
  // reading. The statements go as objects, which the recording above leaves out.
  const flushStatistics = async () => {
    const held = await Promise.all(Array.from({ length: pool.options.max }, () => pool.connect()));
    try {
      await Promise.all(
        held.map(async (each) => {
          await each.query({ text: "SELECT pg_stat_force_next_flush()" });
          await each.query({ text: "SELECT 1" });
        }),
      );
    } finally {
      for (const each of held) each.release();
    }
  };
  return { sql, pg: client, connectionString, flushStatistics };
}

/**
 * A new PostgreSQL database with the schema applied. `statements`, when given, receives every statement the
 * application runs through `sql` (not the test's own through `pg`).
 */
export async function createTestPostgres(statements?: string[]): Promise<{
  sql: SqlDatabase;
  pg: TestPostgresClient;
  /** The database's URL, on a real server. */ connectionString?: string;
  /** On a real server, makes the application's connections flush their statistics (PGlite has one connection). */
  flushStatistics?: () => Promise<void>;
}> {
  const record = recorder(statements);
  return postgresServerUrl ? serverPostgres(postgresServerUrl, record) : pglitePostgres(record);
}
