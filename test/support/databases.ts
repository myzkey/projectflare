/**
 * Runs a test file against every supported database: D1 (node:sqlite shim) and PostgreSQL (PGlite).
 *   describe.each(testDialects)("on %s", (dialect) => { beforeEach(async () => { db = await createTestDatabase(dialect) }) })
 * Seed and inspect with db.exec / db.get / db.all (SQL with ? placeholders, valid on both). `db.statements` lists the
 * SQL the application ran (not the test's own exec/get/all), for tests that count what a request costs.
 */
import type { Env } from "../../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestD1 } from "./d1";
import { createTestPostgres } from "./postgres";

export const testDialects = ["d1", "postgres"] as const;
export type TestDialect = (typeof testDialects)[number];

export type TestDatabase = {
  dialect: TestDialect;
  env: Env;
  exec(sql: string): Promise<void>;
  all<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T[]>;
  get<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  /** Every statement the application ran, in order (each of a batch on its own); clear it with `length = 0`. */
  statements: string[];
};

/** Whether a statement writes (or may write) rows. */
export const isWrite = (sql: string) => /^\s*(insert|update|delete|replace|merge)\b/i.test(sql);

/** A D1 binding that records each statement it runs. */
function recordingD1(inner: D1Database, statements: string[]): D1Database {
  const wrap = (sql: string, stmt: any): any => ({
    bind: (...values: unknown[]) => wrap(sql, stmt.bind(...values)),
    first: (...args: unknown[]) => (statements.push(sql), stmt.first(...args)),
    all: () => (statements.push(sql), stmt.all()),
    run: () => (statements.push(sql), stmt.run()),
    raw: (...args: unknown[]) => (statements.push(sql), stmt.raw(...args)),
  });
  const db = {
    prepare: (sql: string) => wrap(sql, inner.prepare(sql)),
    // The test D1 runs each statement of a batch with run(), so each is recorded there.
    batch: (batch: D1PreparedStatement[]) => inner.batch(batch),
    exec: (sql: string) => inner.exec(sql),
  };
  return db as unknown as D1Database;
}

const numbered = (sql: string) => {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
};

export async function createTestDatabase(dialect: TestDialect, env: Partial<Env> = {}): Promise<TestDatabase> {
  // Tests sign in with the headers Cloudflare Access adds, as a Worker behind Access that trusts them.
  env = { ACCESS_TRUST_HEADERS: "true", ...env };
  const statements: string[] = [];
  if (dialect === "d1") {
    const { db, sqlite } = createTestD1();
    const all = async <T>(sql: string, ...params: unknown[]) =>
      (sqlite.prepare(sql).all(...(params as never[])) as object[]).map((row) => ({ ...row })) as T[];
    return {
      dialect,
      env: { ...env, DB: recordingD1(db, statements) },
      exec: async (sql) => void sqlite.exec(sql),
      all,
      get: async <T>(sql: string, ...params: unknown[]) => (await all<T>(sql, ...params))[0],
      statements,
    };
  }
  const { sql: database, pg } = await createTestPostgres();
  // The application's queries reach PGlite through pg.query (test/support/postgres.ts); the test's own go around it.
  const query = pg.query.bind(pg);
  pg.query = ((sql: string, ...rest: never[]) => {
    if (!/^\s*(begin|commit|rollback)\b/i.test(sql)) statements.push(sql);
    return query(sql, ...rest);
  }) as typeof pg.query;
  const all = async <T>(sql: string, ...params: unknown[]) =>
    (await query<T>(numbered(sql), params as unknown[])).rows.map((row) => ({ ...row })) as T[];
  return {
    dialect,
    env: { ...env, SQL: database },
    exec: async (sql) => void (await pg.exec(sql)),
    all,
    get: async <T>(sql: string, ...params: unknown[]) => (await all<T>(sql, ...params))[0],
    statements,
  };
}
