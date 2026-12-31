/**
 * What a query reads, on both test databases. PostgreSQL counts it (postgresRowsRead: table rows scanned and index
 * entries read, as D1's rows_read counts them); node:sqlite does not, so D1 tests explain the statements a binding
 * was given (recordingD1, explainOnD1) and check which indexes SQLite walks.
 */
import type { TestDatabase } from "./databases";

/** The rows PostgreSQL has read from the schema's tables and indexes so far: compare two readings. */
export async function postgresRowsRead(db: TestDatabase): Promise<number> {
  // Statistics are flushed when a transaction ends, and read once per transaction: flush, then read anew. The
  // application's own connections first: their reads are what is counted.
  await db.flushStatistics?.();
  await db.exec("SELECT pg_stat_force_next_flush()");
  await db.exec("SELECT pg_stat_clear_snapshot()");
  const row = await db.get<{ rows: number }>(`
    SELECT COALESCE((SELECT SUM(seq_tup_read) FROM pg_stat_user_tables), 0)
      + COALESCE((SELECT SUM(idx_tup_read) FROM pg_stat_user_indexes), 0) AS rows
  `);
  return Number(row?.rows ?? 0);
}

/** A D1 binding that keeps each statement it is given, with its values, in `statements`. */
export function recordingD1(inner: D1Database) {
  const statements: { sql: string; values: unknown[] }[] = [];
  const wrap = (stmt: any, sql: string, values: unknown[] = []): any => ({
    inner: stmt,
    bind: (...next: unknown[]) => wrap(stmt.bind(...next), sql, next),
    first: (...args: unknown[]) => (statements.push({ sql, values }), stmt.first(...args)),
    all: () => (statements.push({ sql, values }), stmt.all()),
    run: () => (statements.push({ sql, values }), stmt.run()),
    raw: () => (statements.push({ sql, values }), stmt.raw()),
  });
  const db = {
    prepare: (sql: string) => wrap(inner.prepare(sql), sql),
    batch: (list: any[]) => inner.batch(list.map((stmt) => stmt.inner)),
    exec: (sql: string) => inner.exec(sql),
  };
  return { statements, db: db as unknown as D1Database };
}

/** SQLite's plan of a statement, one step a line ("SEARCH t USING INDEX ..."). */
export async function explainOnD1(db: TestDatabase, statement: { sql: string; values: unknown[] }) {
  const values = statement.values.map((value) => (typeof value === "boolean" ? Number(value) : value));
  const plan = await db.all<{ detail: string }>(`EXPLAIN QUERY PLAN ${statement.sql}`, ...values);
  return plan.map((row) => row.detail).join("\n");
}

/** A D1 binding that counts the rows the database hands back, whatever the statement. */
export function rowCountingD1(inner: D1Database) {
  const counts = { rows: 0 };
  const wrap = (stmt: any): any => ({
    inner: stmt,
    bind: (...values: unknown[]) => wrap(stmt.bind(...values)),
    first: async (...args: unknown[]) => {
      const row = await stmt.first(...args);
      if (row !== null) counts.rows++;
      return row;
    },
    all: async () => {
      const result = await stmt.all();
      counts.rows += result.results.length;
      return result;
    },
    run: () => stmt.run(),
    raw: async () => {
      const rows = await stmt.raw();
      counts.rows += rows.length;
      return rows;
    },
  });
  const db = {
    prepare: (sql: string) => wrap(inner.prepare(sql)),
    batch: (statements: any[]) => inner.batch(statements.map((stmt) => stmt.inner)),
    exec: (sql: string) => inner.exec(sql),
  };
  return { counts, db: db as unknown as D1Database };
}
