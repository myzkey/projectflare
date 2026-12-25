import { beforeEach, describe, expect, it } from "vitest";
import { updateTaskWithHistoryUseCase } from "../packages/core/src/application/usecases/manage-tasks";
import type { TaskUseCasePorts } from "../packages/core/src/ports/tasks";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTaskUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("task updates at the same time on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(method: string, path: string, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": "owner@example.com", "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  /**
   * The real ports, with `before` run once just before the first write: another change lands between this
   * update's read and its write.
   */
  function interleaved(before: () => Promise<unknown>): TaskUseCasePorts {
    const ports = createTaskUseCasePorts(env);
    let pending: (() => Promise<unknown>) | null = before;
    const update = ports.tasks.update;
    ports.tasks.update = async (...args) => {
      const run = pending;
      pending = null;
      if (run) await run();
      return update(...args);
    };
    return ports;
  }

  const task = async (id: string) =>
    (await db.get(`SELECT title, priority, parent_task_id, version FROM tasks WHERE id = '${id}'`)) as any;
  const events = async (id: string) =>
    (
      (await db.all(`SELECT field, new_value_json FROM task_events WHERE task_id = '${id}' ORDER BY field`)) as any[]
    ).map((row) => [row.field, JSON.parse(row.new_value_json)]);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_a', 'Done', '#64748b', 2, 1, 0);
    INSERT INTO tasks (id, project_id, title, status, priority) VALUES
      ('tsk_t', 'prj_a', 'T', 'todo', 'medium'),
      ('tsk_a', 'prj_a', 'A', 'todo', 'medium'),
      ('tsk_b', 'prj_a', 'B', 'todo', 'medium');
  `);
  });

  it("keeps both changes when two fields are changed at once, with an event for each and no stale one", async () => {
    const ports = interleaved(() =>
      updateTaskWithHistoryUseCase("tsk_t", { priority: "urgent" }, createTaskUseCasePorts(env)),
    );
    const { task: saved } = await updateTaskWithHistoryUseCase("tsk_t", { title: "New" }, ports);
    expect(saved).toMatchObject({ title: "New", priority: "urgent", version: 3 });
    expect(await task("tsk_t")).toMatchObject({ title: "New", priority: "urgent" });
    expect(await events("tsk_t")).toEqual([
      ["priority", "urgent"],
      ["title", "New"],
    ]);
  });

  it("lets the last write win for the same field, and records only what really happened", async () => {
    const ports = interleaved(() =>
      updateTaskWithHistoryUseCase("tsk_t", { priority: "urgent" }, createTaskUseCasePorts(env)),
    );
    await updateTaskWithHistoryUseCase("tsk_t", { priority: "low" }, ports);
    expect(await task("tsk_t")).toMatchObject({ priority: "low" });
    expect((await events("tsk_t")).sort()).toEqual([
      ["priority", "low"],
      ["priority", "urgent"],
    ]);
  });

  it("refuses a change made against an older version, writing nothing", async () => {
    const ports = interleaved(() =>
      updateTaskWithHistoryUseCase("tsk_t", { title: "Theirs" }, createTaskUseCasePorts(env)),
    );
    await expect(
      updateTaskWithHistoryUseCase("tsk_t", { priority: "urgent", expectedVersion: 1 }, ports),
    ).rejects.toMatchObject({ code: "task_version_conflict", status: 409, details: { currentVersion: 2 } });
    expect(await task("tsk_t")).toMatchObject({ title: "Theirs", priority: "medium", version: 2 });
    expect(await events("tsk_t")).toEqual([["title", "Theirs"]]);

    // Over HTTP: the current task comes back, and the right version goes through.
    const stale = await api("PATCH", "/api/tasks/tsk_t", { priority: "high", expectedVersion: 1 });
    expect(stale).toMatchObject({ status: 409, body: { error: "task_version_conflict", currentVersion: 2 } });
    const fresh = await api("PATCH", "/api/tasks/tsk_t", { priority: "high", expectedVersion: 2 });
    expect(fresh).toMatchObject({ status: 200, body: { priority: "high", version: 3 } });
    expect((await api("PATCH", "/api/tasks/tsk_t", { title: "x", expectedVersion: "soon" })).status).toBe(400);
  });

  it("never makes a cycle when two tasks are put under each other at once", async () => {
    const ports = interleaved(() =>
      updateTaskWithHistoryUseCase("tsk_b", { parentTaskId: "tsk_a" }, createTaskUseCasePorts(env)),
    );
    await expect(updateTaskWithHistoryUseCase("tsk_a", { parentTaskId: "tsk_b" }, ports)).rejects.toMatchObject({
      code: "task_parent_cycle",
    });
    expect(await task("tsk_a")).toMatchObject({ parent_task_id: null });
    expect(await task("tsk_b")).toMatchObject({ parent_task_id: "tsk_a" });
  });

  it("writes nothing and makes no new version when nothing changes", async () => {
    await updateTaskWithHistoryUseCase("tsk_t", { title: "T", priority: "medium" }, createTaskUseCasePorts(env));
    expect(await task("tsk_t")).toMatchObject({ version: 1 });
    expect(await events("tsk_t")).toEqual([]);
  });

  it("keeps both changes when two requests change different fields at the same time", async () => {
    const [first, second] = await Promise.all([
      api("PATCH", "/api/tasks/tsk_t", { title: "New" }),
      api("PATCH", "/api/tasks/tsk_t", { priority: "urgent" }),
    ]);
    expect(
      [first, second].map((response) => response.status),
      JSON.stringify([first.body, second.body]),
    ).toEqual([200, 200]);
    expect(await task("tsk_t")).toMatchObject({ title: "New", priority: "urgent", version: 3 });
  });
});
