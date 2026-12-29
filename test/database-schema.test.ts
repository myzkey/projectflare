import { describe, expect, it } from "vitest";
import { renderSchemaTypes } from "../scripts/db/schema-types";
import { readFileSync } from "node:fs";
import { createTestD1 } from "./support/d1";
import { createTestPostgres } from "./support/postgres";

describe("database schema", () => {
  it("has the generated Kysely types up to date with migrations/", () => {
    const current = readFileSync(
      new URL("../packages/cloudflare/src/infrastructure/database/schema.ts", import.meta.url),
      "utf8",
    );
    expect(current).toBe(renderSchemaTypes());
  });

  // Runs every migration on both databases: slow when the whole suite runs in parallel.
  it(
    "has the same tables, columns, nullability and keys on SQLite (D1) and PostgreSQL",
    { timeout: 30_000 },
    async () => {
      const { sqlite } = createTestD1();
      const sqliteColumns = new Map<string, string>();
      const tables = sqlite
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'd1_migrations'",
        )
        .all() as { name: string }[];
      for (const { name } of tables) {
        for (const column of sqlite.prepare(`PRAGMA table_info("${name}")`).all() as any[]) {
          const type = /INT/i.test(column.type) ? "integer" : "text";
          sqliteColumns.set(`${name}.${column.name}`, `${type} ${column.notnull || column.pk ? "not null" : "null"}`);
        }
      }

      const { pg } = await createTestPostgres();
      const { rows } = await pg.query<{
        table_name: string;
        column_name: string;
        data_type: string;
        is_nullable: string;
      }>(
        // schema_migrations is the migrator's record (scripts/db/migrate-postgres.ts), as d1_migrations is wrangler's.
        `SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name <> 'schema_migrations'`,
      );
      const postgresColumns = new Map(
        rows.map((row) => [
          `${row.table_name}.${row.column_name}`,
          `${row.data_type} ${row.is_nullable === "YES" ? "null" : "not null"}`,
        ]),
      );
      expect(Object.fromEntries([...postgresColumns].sort())).toEqual(Object.fromEntries([...sqliteColumns].sort()));

      const unique = async (table: string) =>
        (
          await pg.query<{ indexdef: string }>(
            "SELECT indexdef FROM pg_indexes WHERE tablename = $1 AND indexdef LIKE 'CREATE UNIQUE%'",
            [table],
          )
        ).rows.length;
      for (const { name } of tables) {
        const sqliteUnique = (sqlite.prepare(`PRAGMA index_list("${name}")`).all() as any[]).filter(
          (index) => index.unique,
        ).length;
        expect(await unique(name), name).toBe(sqliteUnique);
      }
    },
  );

  // The two adapters must not drift: the same foreign keys (and what a delete does), CHECK constraints and
  // triggers on both. Business rules live in the domain (packages/core), not in either database (docs/database.md).
  it(
    "has the same foreign keys, CHECK constraints and triggers on SQLite (D1) and PostgreSQL",
    { timeout: 30_000 },
    async () => {
      const { sqlite } = createTestD1();
      const { pg } = await createTestPostgres();
      const tables = (
        sqlite
          .prepare(
            "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'd1_migrations'",
          )
          .all() as { name: string; sql: string }[]
      ).sort((a, b) => a.name.localeCompare(b.name));

      const primaryKey = (table: string) =>
        (sqlite.prepare(`PRAGMA table_info("${table}")`).all() as { name: string; pk: number }[])
          .filter((column) => column.pk)
          .sort((a, b) => a.pk - b.pk)
          .map((column) => column.name);
      const sqliteKeys: string[] = [];
      for (const { name } of tables) {
        const rows = sqlite.prepare(`PRAGMA foreign_key_list("${name}")`).all() as {
          id: number;
          table: string;
          from: string;
          to: string | null;
          on_delete: string;
        }[];
        for (const id of new Set(rows.map((row) => row.id))) {
          const parts = rows.filter((row) => row.id === id);
          const first = parts[0] as (typeof parts)[number];
          const to = parts.some((row) => row.to) ? parts.map((row) => row.to) : primaryKey(first.table);
          sqliteKeys.push(
            `${name}(${parts.map((row) => row.from).join(",")}) -> ${first.table}(${to.join(",")}) ${first.on_delete}`,
          );
        }
      }
      const actions: Record<string, string> = {
        a: "NO ACTION",
        r: "RESTRICT",
        c: "CASCADE",
        n: "SET NULL",
        d: "SET DEFAULT",
      };
      const { rows: foreign } = await pg.query<{
        source: string;
        columns: string[];
        target: string;
        targets: string[];
        action: string;
      }>(
        `SELECT c.conrelid::regclass::text AS source, c.confrelid::regclass::text AS target, c.confdeltype AS action,
         ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(n, i)
           JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n ORDER BY k.i) AS columns,
         ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(n, i)
           JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n ORDER BY k.i) AS targets
       FROM pg_constraint c WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`,
      );
      const postgresKeys = foreign.map(
        (row) =>
          `${row.source}(${row.columns.join(",")}) -> ${row.target}(${row.targets.join(",")}) ${actions[row.action]}`,
      );
      expect(sqliteKeys.length).toBeGreaterThan(0);
      expect(postgresKeys.sort()).toEqual(sqliteKeys.sort());

      // CHECK constraints: as many on each table (SQLite keeps them in the CREATE TABLE text), all of them validated.
      const { rows: checks } = await pg.query<{ table_name: string; validated: boolean }>(
        `SELECT conrelid::regclass::text AS table_name, convalidated AS validated
       FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace`,
      );
      for (const { name, sql } of tables) {
        const sqliteChecks = (sql.match(/\bCHECK\s*\(/gi) ?? []).length;
        expect(checks.filter((check) => check.table_name === name).length, name).toBe(sqliteChecks);
      }
      expect(checks.filter((check) => !check.validated)).toEqual([]);

      // Triggers: the same names on the same tables (none today).
      const sqliteTriggers = (
        sqlite.prepare("SELECT tbl_name, name FROM sqlite_master WHERE type = 'trigger'").all() as {
          tbl_name: string;
          name: string;
        }[]
      ).map((trigger) => `${trigger.tbl_name}.${trigger.name}`);
      const { rows: pgTriggers } = await pg.query<{ table_name: string; name: string }>(
        "SELECT tgrelid::regclass::text AS table_name, tgname AS name FROM pg_trigger WHERE NOT tgisinternal",
      );
      expect(pgTriggers.map((trigger) => `${trigger.table_name}.${trigger.name}`).sort()).toEqual(
        sqliteTriggers.sort(),
      );
    },
  );

  it("keeps one user per email whatever its case, on both databases", async () => {
    const { sqlite } = createTestD1();
    const { pg } = await createTestPostgres();
    sqlite.exec("INSERT INTO users (id, email) VALUES ('usr_a', 'ann@example.com')");
    expect(() => sqlite.exec("INSERT INTO users (id, email) VALUES ('usr_b', 'Ann@Example.com')")).toThrow(/UNIQUE/);
    await pg.exec("INSERT INTO users (id, email) VALUES ('usr_a', 'ann@example.com')");
    await expect(pg.exec("INSERT INTO users (id, email) VALUES ('usr_b', 'Ann@Example.com')")).rejects.toThrow(
      /users_email_lower/,
    );
  });
});
