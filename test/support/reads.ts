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

/** What `observedD1` tells of the statements a binding is given. */
interface D1Observer {
  /** A statement run on its own (first, all, run or raw), with the values bound to it. */
  statement?: (sql: string, values: unknown[]) => void;
  /** The rows a statement handed back (none for `run`). */
  rows?: (rows: unknown[]) => void;
  /** A batch, with the number of its statements. */
  batch?: (statements: number) => void;
}

/** A D1 binding that works as `inner` does and tells `observer` what it was asked. */
export function observedD1(inner: D1Database, observer: D1Observer): D1Database {
  const wrap = (stmt: any, sql: string, values: unknown[] = []): any => ({
    inner: stmt,
    bind: (...next: unknown[]) => wrap(stmt.bind(...next), sql, next),
    first: async (...args: unknown[]) => {
      observer.statement?.(sql, values);
      const row = await stmt.first(...args);
      if (row !== null) observer.rows?.([row]);
      return row;
    },
    all: async () => {
      observer.statement?.(sql, values);
      const result = await stmt.all();
      observer.rows?.(result.results);
      return result;
    },
    run: () => {
      observer.statement?.(sql, values);
      return stmt.run();
    },
    raw: async () => {
      observer.statement?.(sql, values);
      const rows = await stmt.raw();
      observer.rows?.(rows);
      return rows;
    },
  });
  const db = {
    prepare: (sql: string) => wrap(inner.prepare(sql), sql),
    batch: (statements: any[]) => {
      observer.batch?.(statements.length);
      return inner.batch(statements.map((stmt) => stmt.inner));
    },
    exec: (sql: string) => inner.exec(sql),
  };
  return db as unknown as D1Database;
}

/** A D1 binding that keeps each statement it is given, with its values, in `statements`. */
export function recordingD1(inner: D1Database) {
  const statements: { sql: string; values: unknown[] }[] = [];
  return { statements, db: observedD1(inner, { statement: (sql, values) => statements.push({ sql, values }) }) };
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
  return { counts, db: observedD1(inner, { rows: (rows) => (counts.rows += rows.length) }) };
}
