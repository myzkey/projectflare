import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { stableId as workerStableId } from "../packages/cloudflare/src/infrastructure/cloudflare/ids";
import { buildSeedSql, seedPeople, stableId, userId } from "../scripts/seed/build-seed-sql";

const migrations = new URL("../migrations/", import.meta.url);

/** A fresh SQLite database with every migration applied, as D1 does. */
function migratedDatabase() {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrations)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    // D1 runs each migration in a transaction (deferred foreign keys rely on it).
    db.exec(`BEGIN; ${readFileSync(new URL(file, migrations), "utf8")} COMMIT;`);
  }
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

const count = (db: DatabaseSync, sql: string) => (db.prepare(sql).get() as { count: number }).count;

describe("demo seed", () => {
  it("loads on top of the migrations without breaking a constraint", () => {
    const db = migratedDatabase();
    db.exec(buildSeedSql(new Date("2026-12-08T00:00:00Z")));

    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(count(db, "SELECT COUNT(*) AS count FROM projects")).toBe(3);
    expect(count(db, "SELECT COUNT(*) AS count FROM workspace_members WHERE workspace_id = 'ws_demo'")).toBe(
      seedPeople.length,
    );
    expect(count(db, "SELECT COUNT(*) AS count FROM tasks WHERE source = 'seed'")).toBeGreaterThan(15);
    // Every project role is used, and every project member is in the organization.
    expect(db.prepare("SELECT DISTINCT role FROM project_members ORDER BY role").all()).toEqual([
      { role: "admin" },
      { role: "editor" },
      { role: "viewer" },
    ]);
    expect(
      count(
        db,
        `SELECT COUNT(*) AS count FROM project_members pm
         LEFT JOIN workspace_members wm ON wm.user_id = pm.user_id WHERE wm.user_id IS NULL`,
      ),
    ).toBe(0);
  });

  it("can run twice without changing anything", () => {
    const db = migratedDatabase();
    const seed = buildSeedSql(new Date("2026-12-08T00:00:00Z"));
    db.exec(seed);
    const before =
      count(db, "SELECT COUNT(*) AS count FROM tasks") + count(db, "SELECT COUNT(*) AS count FROM task_comments");
    db.exec(seed);
    expect(
      count(db, "SELECT COUNT(*) AS count FROM tasks") + count(db, "SELECT COUNT(*) AS count FROM task_comments"),
    ).toBe(before);
  });

  it("gives people the ids the Worker gives them when they sign in", () => {
    expect(stableId("usr", "sato@example.com")).toBe(workerStableId("usr", "sato@example.com"));
    expect(userId("local@example.com")).toBe(workerStableId("usr", "local@example.com"));
  });
});
