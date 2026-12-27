import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import { createTaskDependencyUseCase } from "../packages/core/src/application/usecases/manage-task-collaboration";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTaskCollaborationUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/task-collaboration-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/**
 * Dependencies and saved views made at the same time: the use case checks the project's list first (no loop, the
 * limits), so a request whose read is stale must still be refused by the write. A stale read is simulated by a port
 * whose list does not yet show the other request's row, or by requests sent at once.
 */
describe.each(testDialects)("dependencies and saved views made at the same time on %s", (dialect) => {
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

  const rows = (n: number) => `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${n})`;
  const count = async (sql: string) => Number((await db.get<{ n: number }>(sql))?.n);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a');
      INSERT INTO tasks (id, project_id, title, status) VALUES
        ('t_a', 'prj_a', 'A', 'todo'), ('t_b', 'prj_a', 'B', 'todo'), ('t_c', 'prj_a', 'C', 'todo');
    `);
  });

  it("never writes both halves of a loop sent at once", async () => {
    const results = await Promise.all([
      api("POST", "/api/tasks/t_a/dependencies", { dependsOnTaskId: "t_b" }),
      api("POST", "/api/tasks/t_b/dependencies", { dependsOnTaskId: "t_a" }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 400]);
    expect(results.find((result) => result.status === 400)?.body.error).toBe("dependency_cycle");
    expect(await count("SELECT COUNT(*) AS n FROM task_dependencies")).toBe(1);
  });

  it("refuses a loop whose list was read before the other half was written", async () => {
    const real = createTaskCollaborationUseCasePorts(env);
    let reads = 0;
    // The first read misses the link written just before: the write finds the version moved and checks again.
    const stale = {
      ...real,
      collaboration: {
        ...real.collaboration,
        listProjectDependencies: async (projectId: string) =>
          reads++ === 0 ? [] : real.collaboration.listProjectDependencies(projectId),
        dependencyVersion: async (projectId: string) =>
          reads === 0
            ? (await real.collaboration.dependencyVersion(projectId)) - 1
            : real.collaboration.dependencyVersion(projectId),
      },
    };
    await createTaskDependencyUseCase({ taskId: "t_a", dependsOnTaskId: "t_b" }, real);
    await expect(createTaskDependencyUseCase({ taskId: "t_b", dependsOnTaskId: "t_a" }, stale)).rejects.toMatchObject({
      code: "dependency_cycle",
      status: 400,
    });
    expect(await count("SELECT COUNT(*) AS n FROM task_dependencies")).toBe(1);
    // A link that closes no loop still goes through, and a link sent twice is kept once.
    await createTaskDependencyUseCase({ taskId: "t_c", dependsOnTaskId: "t_a" }, real);
    await createTaskDependencyUseCase({ taskId: "t_c", dependsOnTaskId: "t_a" }, real);
    expect(await count("SELECT COUNT(*) AS n FROM task_dependencies")).toBe(2);
    expect(await count("SELECT dependency_version AS n FROM projects WHERE id = 'prj_a'")).toBe(2);
  });

  it("never takes a project past 5,000 dependencies when the last ones are made at once", async () => {
    // 4,999 links between other tasks of the project, written directly.
    await db.exec(`${rows(5000)}
      INSERT INTO tasks (id, project_id, title, status) SELECT 'tx' || i, 'prj_a', 'X', 'todo' FROM n;`);
    await db.exec(`${rows(4999)}
      INSERT INTO task_dependencies (task_id, depends_on_task_id) SELECT 'tx' || i, 'tx' || (i + 1) FROM n;`);
    const results = await Promise.all([
      api("POST", "/api/tasks/t_a/dependencies", { dependsOnTaskId: "t_b" }),
      api("POST", "/api/tasks/t_b/dependencies", { dependsOnTaskId: "t_c" }),
      api("POST", "/api/tasks/t_c/dependencies", { dependsOnTaskId: "tx1" }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409, 409]);
    for (const refused of results.filter((result) => result.status === 409)) {
      expect(refused.body).toMatchObject({ error: "dependency_limit_reached", max: 5_000 });
    }
    expect(await count("SELECT COUNT(*) AS n FROM task_dependencies")).toBe(5_000);
  });

  it("never takes a group of saved views past 50, made or shared at once", async () => {
    const state = { version: 1, params: {} };
    await db.exec(`${rows(49)}
      INSERT INTO saved_views (id, project_id, owner_user_id, name, layout, state_json, position, created_at, updated_at)
      SELECT 'view' || i, 'prj_a', NULL, 'View ' || i, 'board', '{"version":1,"params":{}}', i, '2026-01-01', '2026-01-01' FROM n;`);
    const shared = "SELECT COUNT(*) AS n FROM saved_views WHERE project_id = 'prj_a' AND owner_user_id IS NULL";

    const made = await Promise.all(
      ["One", "Two", "Three"].map((name) =>
        api("POST", "/api/projects/prj_a/views", { name, layout: "board", state, shared: true }),
      ),
    );
    expect(made.map((result) => result.status).sort()).toEqual([201, 409, 409]);
    expect(made.find((result) => result.status === 409)?.body.error).toBe("saved_view_limit_reached");
    expect(await count(shared)).toBe(50);

    // Room for one more shared view, and two of one's own shared at once: one moves, the other stays one's own.
    await db.exec("DELETE FROM saved_views WHERE id = 'view1'");
    const own = await Promise.all(
      ["Mine 1", "Mine 2"].map(
        async (name) => (await api("POST", "/api/projects/prj_a/views", { name, layout: "board", state })).body.id,
      ),
    );
    const moved = await Promise.all(own.map((id) => api("PATCH", `/api/projects/prj_a/views/${id}`, { shared: true })));
    expect(moved.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(moved.find((result) => result.status === 409)?.body).toMatchObject({
      error: "saved_view_limit_reached",
      limit: "sharedViewsPerProject",
    });
    expect(await count(shared)).toBe(50);
    expect(await count("SELECT COUNT(*) AS n FROM saved_views WHERE owner_user_id IS NOT NULL")).toBe(1);
  });
});
