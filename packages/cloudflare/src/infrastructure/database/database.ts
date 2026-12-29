/**
 * The SQL database behind the repositories, chosen by configuration (dependency injection at the edge):
 * D1 by default, PostgreSQL through Hyperdrive with DATABASE_DRIVER = "postgres", or one given in env.SQL.
 *
 * Repositories write one query set with Kysely. Where the dialects differ they branch on `dialect`, and atomic
 * writes use `batch` (a D1 batch, or a Postgres transaction): D1 has no interactive transactions.
 */
import {
  type Compilable,
  type CompiledQuery,
  Kysely,
  PostgresDialect,
  type QueryResult,
  type RawBuilder,
  sql,
} from "kysely";
import type { Env } from "../cloudflare/env";
import { D1Dialect, d1Result, d1Statement } from "./d1-dialect";
import type { Database } from "./schema";

export type { Database } from "./schema";
export type SqlDialectName = "sqlite" | "postgres";

export type SqlDatabase = {
  dialect: SqlDialectName;
  db: Kysely<Database>;
  /** Runs the queries in order, all or nothing. A failing query rolls back the others and throws. */
  batch(queries: (Compilable | CompiledQuery)[]): Promise<QueryResult<unknown>[]>;
  close(): Promise<void>;
};

/** D1 binds at most 100 parameters to one statement, in a batch too. */
const maxSqlParameters = 100;

/**
 * A list of values for `IN`, bound as one JSON parameter however long it is (D1 takes 100 parameters a
 * statement): `.where("t.project_id", "in", sqlList(dialect, projectIds))`.
 */
export function sqlList(dialect: SqlDialectName, values: readonly string[]): RawBuilder<string> {
  const json = JSON.stringify(values);
  return dialect === "postgres"
    ? sql<string>`(SELECT value FROM json_array_elements_text(CAST(${json} AS json)))`
    : sql<string>`(SELECT value FROM json_each(${json}))`;
}

/**
 * `column IN values`, as a condition: on PostgreSQL an array (`= ANY`), whose length the planner knows, so a few
 * values are looked up from an index (given a JSON list, it guesses 100 rows and may read the whole table instead).
 */
export function sqlIn(
  dialect: SqlDialectName,
  column: string,
  values: readonly string[] | readonly number[],
  type: "text" | "integer" = "text",
): RawBuilder<boolean> {
  if (dialect === "sqlite") {
    return sql<boolean>`${sql.ref(column)} IN (SELECT value FROM json_each(${JSON.stringify(values)}))`;
  }
  return sql<boolean>`${sql.ref(column)} = ANY(CAST(${values} AS ${sql.raw(`${type}[]`)}))`;
}

/**
 * A task's project, `t.project_id`, for a query that a more selective index serves (the primary key,
 * tasks_parent_task_id_idx, tasks_assignee_idx): on SQLite kept out of the indexes' reach (unary +). Given
 * `t.project_id = ?` there, SQLite walks an index that starts with project_id (tasks_project_change_seq_idx,
 * tasks_project_id_idx and others), reading every task of the project, with statistics (ANALYZE) or without.
 * PostgreSQL weighs the indexes by its statistics.
 */
export function taskProjectIdUnindexed(dialect: SqlDialectName): RawBuilder<string> {
  return dialect === "postgres" ? sql<string>`t.project_id` : sql<string>`+t.project_id`;
}

/**
 * A text column or expression compared by code unit, as core compares text (`a < b`) and D1 does (SQLite's BINARY):
 * on PostgreSQL `COLLATE "C"`, whatever collation the database was created with. Under a linguistic one (en_US.UTF-8,
 * the server default) `ORDER BY id` puts "a_b" before "a1" and "a" before "B"; core's order puts them after. For the
 * orders and keyset comparisons core relies on: its own sort of the same list, its turns, a merge of two lists.
 */
export function codeUnitOrder(dialect: SqlDialectName, text: string | RawBuilder<unknown>): RawBuilder<string> {
  const expression = typeof text === "string" ? sql.ref(text) : text;
  return dialect === "postgres" ? sql<string>`${expression} COLLATE "C"` : sql<string>`${expression}`;
}

/** Rows split so that each insert binds at most 100 parameters (a row binds one per column, plus `extra`). */
export function sqlRowChunks<T extends object>(rows: readonly T[], extra = 0): T[][] {
  const columns = Math.max(1, ...rows.map((row) => Object.keys(row).length));
  const perChunk = Math.max(1, Math.floor((maxSqlParameters - extra) / columns));
  const chunks: T[][] = [];
  for (let start = 0; start < rows.length; start += perChunk) chunks.push(rows.slice(start, start + perChunk));
  return chunks;
}

const compiled = (query: Compilable | CompiledQuery): CompiledQuery => ("compile" in query ? query.compile() : query);

function d1Database(d1: D1Database): SqlDatabase {
  const db = new Kysely<Database>({ dialect: new D1Dialect(d1) });
  return {
    dialect: "sqlite",
    db,
    async batch(queries) {
      if (!queries.length) return [];
      const results = await d1.batch(queries.map((query) => d1Statement(d1, compiled(query))));
      return results.map((result) => d1Result(result));
    },
    close: async () => {},
  };
}

/** PostgreSQL through anything that looks like a pg Pool (pg itself, or PGlite in tests). */
export function postgresDatabase(pool: ConstructorParameters<typeof PostgresDialect>[0]["pool"]): SqlDatabase {
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  return {
    dialect: "postgres",
    db,
    async batch(queries) {
      if (!queries.length) return [];
      return db.transaction().execute(async (trx) => {
        const results: QueryResult<unknown>[] = [];
        for (const query of queries) results.push(await trx.executeQuery(compiled(query)));
        return results;
      });
    },
    close: () => db.destroy(),
  };
}

/** The node-postgres pool a request uses, at Hyperdrive's connection string (in tests, a real server's). */
export async function postgresPool(connectionString: string) {
  const { default: pg } = await import("pg");
  // COUNT(*) and other bigints come back as text by default; every count here fits a number.
  pg.types.setTypeParser(20, (value) => Number(value));
  pg.types.setTypeParser(1700, (value) => Number(value));
  // Hyperdrive pools the real connections: a few per request is enough.
  return new pg.Pool({ connectionString, max: 3 });
}

async function hyperdriveDatabase(hyperdrive: Hyperdrive): Promise<SqlDatabase> {
  return postgresDatabase(await postgresPool(hyperdrive.connectionString));
}

export function usesPostgres(env: Env) {
  return env.DATABASE_DRIVER === "postgres";
}

/** Whether a database is configured (otherwise a request that needs one is refused: adapters.ts requireDatabase). */
export function hasDatabase(env: Env): boolean {
  if (env.SQL) return true;
  return usesPostgres(env) ? Boolean(env.HYPERDRIVE) : Boolean(env.DB);
}

const d1Cache = new WeakMap<D1Database, SqlDatabase>();

/**
 * The request's database. D1 needs no setup; Postgres connections are opened by `withDatabase` at the start of
 * a request (or queue batch, or cron run) and closed at its end.
 */
export function database(env: Env): SqlDatabase {
  if (env.SQL) return env.SQL;
  if (usesPostgres(env)) {
    throw new Error("postgres_not_opened: wrap the entry point with withDatabase()");
  }
  if (!env.DB) throw new Error("database_required");
  let cached = d1Cache.get(env.DB);
  if (!cached) {
    cached = d1Database(env.DB);
    d1Cache.set(env.DB, cached);
  }
  return cached;
}

/** Gives the handler an env whose database lives for this one call, and closes it afterwards. */
export async function withDatabase<T>(env: Env, handler: (env: Env) => Promise<T>): Promise<T> {
  if (env.SQL || !usesPostgres(env) || !env.HYPERDRIVE) return handler(env);
  const sql = await hyperdriveDatabase(env.HYPERDRIVE);
  try {
    return await handler({ ...env, SQL: sql });
  } finally {
    await sql.close().catch(() => {});
  }
}

/** The current time as the schema stores it (UTC, SQLite's CURRENT_TIMESTAMP format) on both databases. */
export function sqlNow(date = new Date()): string {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

/**
 * A time the use case read from its clock (ISO 8601), written as the columns whose values used to come from
 * CURRENT_TIMESTAMP / sqlNow() keep it (YYYY-MM-DD HH:MM:SS, UTC) on both databases: the format stays, only the
 * source is the domain's clock.
 */
export function sqlTimestamp(at: string): string {
  return sqlNow(new Date(at));
}
