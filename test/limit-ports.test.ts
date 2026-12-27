import { beforeEach, describe, expect, it } from "vitest";
import { maxTasksPerProject } from "../packages/core/src/domain/task-input";
import { createTask } from "../packages/core/src/domain/task";
import {
  createInstanceSettingsRepository,
  createUsageRepository,
} from "../packages/cloudflare/src/infrastructure/database/repositories/instance-settings-repository";
import {
  createD1TaskRepository,
  createTasksInOrder,
} from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("the limits' ports on %s", (dialect) => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('u1', 'u1@example.com', 'U1'), ('u2', 'u2@example.com', 'U2');
      INSERT INTO workspaces (id, name) VALUES ('w1', 'W1'), ('w2', 'W2');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES
        ('w1', 'u1', 'owner'), ('w2', 'u1', 'owner'), ('w2', 'u2', 'member');
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('p1', 'w1', 'P', 'p', 'P');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'p1', 'Todo', '#64748b', 1, 0, 0);
      INSERT INTO tasks (id, project_id, title, status) VALUES ('t1', 'p1', 'T', 'todo');
      INSERT INTO attachments (id, workspace_id, project_id, object_key, filename, content_type, byte_size,
        attachable_type, attachable_id) VALUES
        ('a1', 'w1', 'p1', 'k1', 'a.png', 'image/png', 100, 'task', 't1'),
        ('a2', 'w1', 'p1', 'k2', 'b.png', 'image/png', 23, 'task', 't1');
    `);
  });

  it("counts projects, people (once each), storage and owned organizations", async () => {
    const usage = createUsageRepository(db.env);
    // The migrations may seed rows of their own: counted against what the database holds.
    const n = async (sql: string) => Number((await db.get<{ n: number }>(sql))?.n);
    await expect(usage.countProjects()).resolves.toBe(await n("SELECT COUNT(*) AS n FROM projects"));
    await expect(usage.countMembers()).resolves.toBe(
      await n("SELECT COUNT(DISTINCT user_id) AS n FROM workspace_members"),
    );
    await expect(usage.storageBytes()).resolves.toBe(123);
    await expect(usage.countOwnedWorkspaces("u1")).resolves.toBe(2);
    await expect(usage.countOwnedWorkspaces("u2")).resolves.toBe(0);
  });

  it("counts nothing without a database", async () => {
    const usage = createUsageRepository({});
    await expect(usage.countProjects()).resolves.toBe(0);
    await expect(usage.countOwnedWorkspaces("u1")).resolves.toBe(0);
  });

  it("stores the settings and reads them back fresh", async () => {
    const settings = createInstanceSettingsRepository(db.env);
    await expect(settings.read()).resolves.toEqual({ limits: {}, state: "active", stateReason: null });
    await settings.save({ limits: { maxProjects: 4 }, state: "read_only", stateReason: "upgrade" });
    await expect(settings.read()).resolves.toEqual({
      limits: { maxProjects: 4 },
      state: "read_only",
      stateReason: "upgrade",
    });
    // A row with limits it does not know (written by hand) is read as no limits.
    await db.exec(`UPDATE instance_settings SET limits_json = '{"maxPlans": 1}' WHERE id = 'instance'`);
    await expect(settings.readFresh()).resolves.toMatchObject({ limits: {}, state: "read_only" });
    await expect(createInstanceSettingsRepository({}).save(await settings.read())).rejects.toMatchObject({
      code: "database_required",
      status: 503,
    });
  });

  it("answers a task write refused by the project's atomic guard as a limit, not an error", async () => {
    const tasks = createD1TaskRepository(db.env);
    const task = (id: string) =>
      createTask({ id, projectId: "p1", title: id, status: "todo", now: "2026-12-27T00:00:00.000Z" });
    await expect(tasks.count("p1")).resolves.toBe(1);
    await expect(tasks.create(task("t2"))).resolves.toEqual({ ok: true });
    await expect(tasks.count("p1")).resolves.toBe(2);

    // As if the project already held the most tasks: the counter is at the limit and the count agrees.
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 3 UNION ALL SELECT i + 1 FROM n WHERE i < ${maxTasksPerProject})
      INSERT INTO tasks (id, project_id, title, status, number) SELECT 'bulk_' || i, 'p1', 'Bulk', 'todo', i FROM n;
      UPDATE projects SET last_task_number = ${maxTasksPerProject} WHERE id = 'p1';
    `);
    await expect(tasks.create(task("t_over"))).resolves.toEqual({ ok: false, reason: "limit" });
    await expect(createTasksInOrder(db.env, [{ task: task("t_import"), events: [] }])).resolves.toEqual({
      ok: false,
      reason: "limit",
    });
    await expect(tasks.count("p1")).resolves.toBe(maxTasksPerProject);
  });
});
