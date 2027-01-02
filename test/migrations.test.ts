import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { closeWhenDone } from "./support/open-databases";

const migrations = new URL("../migrations/", import.meta.url);
const files = readdirSync(migrations)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const run = (db: DatabaseSync, file: string) => db.exec(readFileSync(new URL(file, migrations), "utf8"));
const count = (db: DatabaseSync, table: string) =>
  (db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count;

describe("migrations", () => {
  it("drops the organization URL name without deleting what belongs to the organization", () => {
    // D1 enforces foreign keys, so a careless rebuild of workspaces would cascade into every project.
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    const index = files.indexOf("0004_drop_workspace_slug.sql");
    // D1 runs each migration in a transaction, which the deferred foreign keys rely on.
    for (const file of files.slice(0, index)) {
      db.exec("BEGIN;");
      run(db, file);
      db.exec("COMMIT;");
    }
    db.exec(`
      INSERT INTO workspaces (id, name, slug) VALUES ('ws_1', 'Acme', 'acme');
      INSERT INTO users (id, email, name) VALUES ('usr_1', 'a@example.com', 'A');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_1', 'usr_1', 'owner');
      INSERT INTO projects (id, workspace_id, name) VALUES ('prj_1', 'ws_1', 'One');
    `);

    db.exec("BEGIN;");
    run(db, files[index] ?? "");
    db.exec("COMMIT;");

    expect(db.prepare("SELECT * FROM workspaces WHERE id = 'ws_1'").get()).toEqual(
      expect.objectContaining({ id: "ws_1", name: "Acme" }),
    );
    expect(db.prepare("PRAGMA table_info(workspaces)").all()).not.toContainEqual(
      expect.objectContaining({ name: "slug" }),
    );
    expect(count(db, "workspace_members WHERE workspace_id = 'ws_1'")).toBe(1);
    expect(count(db, "projects WHERE workspace_id = 'ws_1'")).toBe(1);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  });

  it("gives existing projects a slug from their id, unique in the organization", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const file of files) {
      db.exec("BEGIN;");
      run(db, file);
      db.exec("COMMIT;");
    }
    // The first migration's demo project.
    expect(db.prepare("SELECT slug FROM projects WHERE id = 'prj_launch'").get()).toEqual({ slug: "prj-launch" });
    expect(() =>
      db.exec("INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_2', 'ws_demo', 'Two', 'prj-launch')"),
    ).toThrow(/UNIQUE/);
  });

  // Users created before emails were lowercased: a migration must never fail on them, nor lose one.
  const caseDuplicates = `
    INSERT INTO users (id, email, created_at) VALUES
      ('usr_bob_old', 'Bob@Example.com', '2026-01-01 00:00:00'),
      ('usr_bob_new', 'bob@example.com', '2026-02-01 00:00:00'),
      ('usr_carol', 'CAROL@example.com', '2026-01-01 00:00:00'),
      ('usr_dan_b', 'DAN@example.com', '2026-01-01 00:00:00'),
      ('usr_dan_a', 'Dan@example.com', '2026-01-01 00:00:00');
  `;
  const afterLowercase = [
    { id: "usr_bob_new", email: "bob@example.com" },
    { id: "usr_bob_old", email: "Bob@Example.com#duplicate-usr_bob_old" },
    { id: "usr_carol", email: "carol@example.com" },
    { id: "usr_dan_a", email: "dan@example.com" },
    { id: "usr_dan_b", email: "DAN@example.com#duplicate-usr_dan_b" },
  ];

  it("lowercases emails on D1, keeping users that differ only by case apart, and indexes lower(email)", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    const index = files.indexOf("0037_users_email_lower.sql");
    for (const file of files.slice(0, index)) {
      db.exec("BEGIN;");
      run(db, file);
      db.exec("COMMIT;");
    }
    db.exec(caseDuplicates);
    db.exec("BEGIN;");
    run(db, files[index] ?? "");
    db.exec("COMMIT;");
    expect(
      db
        .prepare(
          "SELECT id, email FROM users WHERE id IN ('usr_bob_old', 'usr_bob_new', 'usr_carol', 'usr_dan_a', 'usr_dan_b') ORDER BY id",
        )
        .all(),
    ).toEqual(afterLowercase.map((row) => expect.objectContaining(row)));
    expect(() => db.exec("INSERT INTO users (id, email) VALUES ('usr_x', 'BOB@example.com')")).toThrow(/UNIQUE/);
  });

  it("lowercases emails on PostgreSQL the same way", { timeout: 30_000 }, async () => {
    const dir = new URL("../migrations-postgres/", import.meta.url);
    const postgresFiles = readdirSync(dir)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const index = postgresFiles.indexOf("0029_users_email_lower.sql");
    const pg = new PGlite();
    closeWhenDone(pg);
    for (const file of postgresFiles.slice(0, index)) await pg.exec(readFileSync(new URL(file, dir), "utf8"));
    await pg.exec(caseDuplicates);
    await pg.exec(readFileSync(new URL(postgresFiles[index] ?? "", dir), "utf8"));
    const { rows } = await pg.query(
      "SELECT id, email FROM users WHERE id IN ('usr_bob_old', 'usr_bob_new', 'usr_carol', 'usr_dan_a', 'usr_dan_b') ORDER BY id",
    );
    expect(rows).toEqual(afterLowercase);
    await expect(pg.exec("INSERT INTO users (id, email) VALUES ('usr_x', 'BOB@example.com')")).rejects.toThrow(
      /users_email_lower/,
    );
  });

  // Categories and milestones made before name_key: names that differ only by case are kept apart by suffixing the
  // later ones, never deleted or re-pointed; names SQL cannot fold as core's nameKey does keep name_key NULL.
  const nameDuplicates = `
    INSERT INTO workspaces (id, name) VALUES ('ws_m', 'M');
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_m', 'ws_m', 'M', 'm'), ('prj_n', 'ws_m', 'N', 'n');
    INSERT INTO task_categories (id, project_id, name, created_at) VALUES
      ('c1', 'prj_m', 'Design', '2026-01-01 00:00:00'),
      ('c2', 'prj_m', 'design', '2026-02-01 00:00:00'),
      ('c3', 'prj_m', 'DESIGN', '2026-03-01 00:00:00'),
      ('c4', 'prj_m', 'Ops', '2026-01-01 00:00:00'),
      ('c5', 'prj_m', 'ops', '2026-02-01 00:00:00'),
      ('c6', 'prj_m', 'OPS (2)', '2026-01-15 00:00:00'),
      ('c7', 'prj_m', 'Été', '2026-01-01 00:00:00'),
      ('c8', 'prj_m', 'été', '2026-02-01 00:00:00'),
      ('c9', 'prj_n', 'design', '2026-02-01 00:00:00');
    INSERT INTO task_milestones (id, project_id, name) VALUES ('m1', 'prj_m', 'Beta'), ('m2', 'prj_m', 'BETA');
    INSERT INTO tasks (id, project_id, title, status, category_id, milestone_id) VALUES
      ('t1', 'prj_m', 'One', 'todo', 'c2', 'm2');
  `;
  const afterNameKeys = {
    categories: [
      { id: "c1", name: "Design", name_key: "design" },
      { id: "c2", name: "design (2)", name_key: "design (2)" },
      { id: "c3", name: "DESIGN (3)", name_key: "design (3)" },
      { id: "c4", name: "Ops", name_key: "ops" },
      // "ops (2)" is another category's name already.
      { id: "c5", name: "ops (c5)", name_key: "ops (c5)" },
      { id: "c6", name: "OPS (2)", name_key: "ops (2)" },
      { id: "c7", name: "Été", name_key: null },
      { id: "c8", name: "été", name_key: null },
      { id: "c9", name: "design", name_key: "design" },
    ],
    milestones: [
      { id: "m1", name: "Beta", name_key: "beta" },
      { id: "m2", name: "BETA (2)", name_key: "beta (2)" },
    ],
    tasks: [{ id: "t1", category_id: "c2", milestone_id: "m2" }],
  };
  const nameKeyQueries = {
    categories: "SELECT id, name, name_key FROM task_categories WHERE project_id IN ('prj_m', 'prj_n') ORDER BY id",
    milestones: "SELECT id, name, name_key FROM task_milestones WHERE project_id = 'prj_m' ORDER BY id",
    tasks: "SELECT id, category_id, milestone_id FROM tasks WHERE id = 't1'",
  };

  it("gives D1 categories and milestones their name_key, keeping case-only duplicates apart, and indexes it", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    const index = files.indexOf("0038_name_keys.sql");
    for (const file of files.slice(0, index)) {
      db.exec("BEGIN;");
      run(db, file);
      db.exec("COMMIT;");
    }
    db.exec(nameDuplicates);
    db.exec("BEGIN;");
    run(db, files[index] ?? "");
    db.exec("COMMIT;");
    for (const [key, query] of Object.entries(nameKeyQueries)) {
      expect(
        db
          .prepare(query)
          .all()
          .map((row) => ({ ...row })),
      ).toEqual(afterNameKeys[key as keyof typeof afterNameKeys]);
    }
    expect(() =>
      db.exec(
        "INSERT INTO task_categories (id, project_id, name, name_key) VALUES ('cx', 'prj_m', 'DeSign', 'design')",
      ),
    ).toThrow(/UNIQUE/);
  });

  it("gives PostgreSQL categories and milestones their name_key the same way", { timeout: 30_000 }, async () => {
    const dir = new URL("../migrations-postgres/", import.meta.url);
    const postgresFiles = readdirSync(dir)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const index = postgresFiles.indexOf("0030_name_keys.sql");
    const pg = new PGlite();
    closeWhenDone(pg);
    for (const file of postgresFiles.slice(0, index)) await pg.exec(readFileSync(new URL(file, dir), "utf8"));
    await pg.exec(nameDuplicates);
    await pg.exec(readFileSync(new URL(postgresFiles[index] ?? "", dir), "utf8"));
    for (const [key, query] of Object.entries(nameKeyQueries)) {
      expect((await pg.query(query)).rows).toEqual(afterNameKeys[key as keyof typeof afterNameKeys]);
    }
    await expect(
      pg.exec(
        "INSERT INTO task_categories (id, project_id, name, name_key) VALUES ('cx', 'prj_m', 'DeSign', 'design')",
      ),
    ).rejects.toThrow(/task_categories_name_key/);
  });

  // Statuses stored before is_review: the ones the web filter guessed (id "review", or a name with "review" in any
  // case) get the flag, so the Review filter shows the same tasks; no other status does.
  const reviewStatuses = `
    INSERT INTO workspaces (id, name) VALUES ('ws_r', 'R');
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_r', 'ws_r', 'R', 'r');
    INSERT INTO task_statuses (id, project_id, name, color, position) VALUES
      ('review', 'prj_r', 'Prüfung', '#d97706', 1),
      ('st_code', 'prj_r', 'Code Review', '#d97706', 2),
      ('st_upper', 'prj_r', 'REVIEWING', '#d97706', 3),
      ('todo', 'prj_r', 'Todo', '#64748b', 4),
      ('done', 'prj_r', 'Done', '#16a34a', 5);
  `;
  const reviewFlags = "SELECT id, is_review FROM task_statuses WHERE project_id = 'prj_r' ORDER BY position";
  const afterReviewFlags = [
    { id: "review", is_review: 1 },
    { id: "st_code", is_review: 1 },
    { id: "st_upper", is_review: 1 },
    { id: "todo", is_review: 0 },
    { id: "done", is_review: 0 },
  ];

  it("flags the D1 statuses the Review filter guessed from their id or name", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    const index = files.indexOf("0047_task_status_review.sql");
    for (const file of files.slice(0, index)) {
      db.exec("BEGIN;");
      run(db, file);
      db.exec("COMMIT;");
    }
    db.exec(reviewStatuses);
    db.exec("BEGIN;");
    run(db, files[index] ?? "");
    db.exec("COMMIT;");
    expect(
      db
        .prepare(reviewFlags)
        .all()
        .map((row) => ({ ...row })),
    ).toEqual(afterReviewFlags);
  });

  it("flags the PostgreSQL statuses the same way", { timeout: 30_000 }, async () => {
    const dir = new URL("../migrations-postgres/", import.meta.url);
    const postgresFiles = readdirSync(dir)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const index = postgresFiles.indexOf("0039_task_status_review.sql");
    const pg = new PGlite();
    closeWhenDone(pg);
    for (const file of postgresFiles.slice(0, index)) await pg.exec(readFileSync(new URL(file, dir), "utf8"));
    await pg.exec(reviewStatuses);
    await pg.exec(readFileSync(new URL(postgresFiles[index] ?? "", dir), "utf8"));
    expect((await pg.query(reviewFlags)).rows).toEqual(afterReviewFlags);
  });

  // A fresh installation starts with the same rows on both databases (the sample project the first owner's
  // walk-through offers to keep or remove, docs/onboarding.md): migrations-postgres/0047_sample_project.sql.
  const postgresDir = new URL("../migrations-postgres/", import.meta.url);
  const postgresMigrations = readdirSync(postgresDir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const sampleMigration = postgresMigrations.indexOf("0047_sample_project.sql");
  const applyPostgres = async (pg: PGlite, names: string[]) => {
    for (const file of names) await pg.exec(readFileSync(new URL(file, postgresDir), "utf8"));
  };
  /** Rows to compare across databases: columns in name order, a time reduced to whether it is set, rows sorted. */
  const comparable = (rows: object[]) =>
    rows
      .map((row) =>
        Object.fromEntries(
          Object.entries(row)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([column, value]) => [column, column.endsWith("_at") && value !== null ? "set" : value]),
        ),
      )
      .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));

  it("starts a fresh PostgreSQL installation with the rows a fresh D1 one has", { timeout: 30_000 }, async () => {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const file of files) {
      db.exec("BEGIN;");
      run(db, file);
      db.exec("COMMIT;");
    }
    const pg = new PGlite();
    closeWhenDone(pg);
    await applyPostgres(pg, postgresMigrations);
    // A second run (a migration is recorded only when it commits) changes nothing.
    await applyPostgres(pg, postgresMigrations.slice(sampleMigration, sampleMigration + 1));

    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as {
        name: string;
      }[]
    ).map((row) => row.name);
    const withRows: string[] = [];
    for (const table of tables) {
      const d1Rows = db.prepare(`SELECT * FROM "${table}"`).all();
      if (d1Rows.length) withRows.push(table);
      expect({ table, rows: comparable((await pg.query<object>(`SELECT * FROM "${table}"`)).rows) }).toEqual({
        table,
        rows: comparable(d1Rows),
      });
    }
    // What the comparison covered: the sample project and all that comes with it.
    expect(withRows.sort()).toEqual([
      "github_integrations",
      "github_repositories",
      "installed_plugins",
      "notifications",
      "projects",
      "task_categories",
      "task_milestones",
      "task_statuses",
      "tasks",
      "users",
      "wiki_pages",
      "wiki_revisions",
      "workspaces",
    ]);
    expect((await pg.query("SELECT id, name FROM workspaces")).rows).toEqual([
      { id: "ws_demo", name: "ProjectFlare Demo" },
    ]);
    expect(
      (await pg.query('SELECT "key", number FROM tasks JOIN projects ON projects.id = project_id ORDER BY number'))
        .rows,
    ).toEqual([1, 2, 3, 4].map((number) => ({ key: "PRJL", number })));
  });

  it("adds no sample project to a PostgreSQL installation already in use", { timeout: 30_000 }, async () => {
    const pg = new PGlite();
    closeWhenDone(pg);
    await applyPostgres(pg, postgresMigrations.slice(0, sampleMigration));
    // Its first owner has joined (and may have removed the sample project, or never had one).
    await pg.exec(`
      UPDATE workspaces SET name = 'Acme' WHERE id = 'ws_demo';
      INSERT INTO users (id, email, name) VALUES ('usr_owner', 'owner@example.com', 'Owner');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_owner', 'owner');
      INSERT INTO projects (id, workspace_id, name, slug, "key") VALUES ('prj_own', 'ws_demo', 'Own', 'own', 'OWN');
    `);
    const tables = (
      await pg.query<{ name: string }>(
        "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1",
      )
    ).rows.map((row) => row.name);
    const everything = async () => {
      const rows: Record<string, unknown[]> = {};
      for (const table of tables) rows[table] = (await pg.query(`SELECT * FROM "${table}" ORDER BY 1`)).rows;
      return rows;
    };
    const before = await everything();
    expect(before.projects).toHaveLength(1);

    await applyPostgres(pg, postgresMigrations.slice(sampleMigration));

    expect(await everything()).toEqual(before);
  });

  it("leaves a PostgreSQL installation that still has its sample project as it is", { timeout: 30_000 }, async () => {
    const pg = new PGlite();
    closeWhenDone(pg);
    await applyPostgres(pg, postgresMigrations.slice(0, sampleMigration));
    // Nobody has joined, and a project with the sample's id is there (a database restored from D1, say).
    await pg.exec(
      `INSERT INTO projects (id, workspace_id, name, slug, "key") VALUES ('prj_launch', 'ws_demo', 'Mine', 'mine', 'MINE')`,
    );

    await applyPostgres(pg, postgresMigrations.slice(sampleMigration));

    expect((await pg.query('SELECT name, slug, "key", last_task_number FROM projects')).rows).toEqual([
      { name: "Mine", slug: "mine", key: "MINE", last_task_number: 0 },
    ]);
    expect((await pg.query("SELECT name FROM workspaces")).rows).toEqual([{ name: "ProjectFlare" }]);
    for (const table of ["tasks", "users", "installed_plugins", "task_statuses", "wiki_pages", "notifications"]) {
      expect({ table, rows: (await pg.query(`SELECT * FROM ${table}`)).rows }).toEqual({ table, rows: [] });
    }
  });
});
