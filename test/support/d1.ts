/**
 * A D1Database for tests, backed by node:sqlite with every migration applied (as D1 runs them, one transaction each).
 * Covers what the repositories use: prepare/bind/first/all/run, batch and exec. Like D1, a statement takes at
 * most 100 bound parameters.
 */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const migrationsDir = new URL("../../migrations/", import.meta.url);

/** D1 binds at most this many parameters to one statement. */
const d1MaxParameters = 100;
export function createTestD1(): { db: D1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec("CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TEXT);");
  for (const file of readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    sqlite.exec("BEGIN;");
    sqlite.exec(readFileSync(new URL(file, migrationsDir), "utf8"));
    sqlite.prepare("INSERT INTO d1_migrations (name, applied_at) VALUES (?, CURRENT_TIMESTAMP)").run(file);
    sqlite.exec("COMMIT;");
  }

  // Each statement is compiled once per database, not on every call: the application runs the same few hundred
  // statements over and over, and compiling them again took about half the time of the heaviest D1 tests.
  const prepared = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
  const prepare = (sql: string) => {
    let stmt = prepared.get(sql);
    if (!stmt) prepared.set(sql, (stmt = sqlite.prepare(sql)));
    return stmt;
  };
  const statement = (sql: string, values: unknown[] = []) => {
    // As D1: at most 100 bound parameters a statement (also in a batch).
    if (values.length > d1MaxParameters) {
      throw new Error(`D1_ERROR: too many SQL variables (${values.length} > ${d1MaxParameters})`);
    }
    const args = values.map((value) =>
      value === undefined ? null : typeof value === "boolean" ? Number(value) : value,
    ) as SQLInputValue[];
    const stmt = {
      bind: (...next: unknown[]) => statement(sql, next),
      first: async <T>(column?: string) => {
        const row = prepare(sql).get(...args) as Record<string, unknown> | undefined;
        if (!row) return null;
        return (column ? row[column] : { ...row }) as T;
      },
      all: async <T>() => {
        const results = (prepare(sql).all(...args) as Record<string, unknown>[]).map((row) => ({ ...row }));
        // As D1: a write's meta says how many rows it changed (Kysely's numUpdatedRows / numDeletedRows).
        const write = /^\s*(insert|update|delete|replace)\b/i.test(sql);
        const changes = write ? Number((prepare("SELECT changes() AS n").get() as { n: number }).n) : 0;
        return { results: results as T[], success: true, meta: { changes } };
      },
      run: async () => {
        const result = prepare(sql).run(...args);
        return {
          success: true,
          meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) },
          results: [],
        };
      },
      raw: async () =>
        prepare(sql)
          .all(...args)
          .map((row) => Object.values(row as object)),
    };
    return stmt;
  };

  // D1 runs one batch at a time (a transaction no other statement interleaves with): batches made at once wait.
  let running: Promise<unknown> = Promise.resolve();
  const runBatch = async (statements: { run(): Promise<unknown> }[]) => {
    sqlite.exec("BEGIN;");
    try {
      const results = [];
      for (const stmt of statements) results.push(await stmt.run());
      sqlite.exec("COMMIT;");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK;");
      throw error;
    }
  };
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: (statements: { run(): Promise<unknown> }[]) => {
      const result = running.then(() => runBatch(statements));
      running = result.catch(() => {});
      return result;
    },
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 0, duration: 0 };
    },
  };
  return { db: db as unknown as D1Database, sqlite };
}
