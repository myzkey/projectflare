import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** A D1 binding that counts the rows the database hands back, whatever the statement. */
function rowCountingD1(inner: D1Database) {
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

describe.each(testDialects)("writes that check against the project's tasks, on %s", (dialect) => {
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
  const parentOf = async (id: string) =>
    (await db.get<{ parent_task_id: string | null }>(`SELECT parent_task_id FROM tasks WHERE id = '${id}'`))
      ?.parent_task_id;

  /** `count` plain tasks of prj_w (numbered from 1), and the counter after them. */
  async function fill(count: number) {
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
      INSERT INTO tasks (id, project_id, title, status, number) SELECT 'bulk_' || i, 'prj_w', 'Bulk ' || i, 'todo', i FROM n;
      UPDATE projects SET last_task_number = ${count} WHERE id = 'prj_w';
    `);
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    // a > b > c (three levels), d alone with a child e, f in another project.
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_w', 'ws_demo', 'W', 'w', 'WRT'),
        ('prj_o', 'ws_demo', 'O', 'o', 'OTH');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_w', 'Todo', '#64748b', 1, 0, 0), ('todo', 'prj_o', 'Todo', '#64748b', 1, 0, 0);
      INSERT INTO tasks (id, project_id, title, status, parent_task_id) VALUES
        ('a', 'prj_w', 'A', 'todo', NULL), ('b', 'prj_w', 'B', 'todo', 'a'), ('c', 'prj_w', 'C', 'todo', 'b'),
        ('d', 'prj_w', 'D', 'todo', NULL), ('e', 'prj_w', 'E', 'todo', 'd'), ('f', 'prj_o', 'F', 'todo', NULL);
    `);
  });

  it("keeps the tree's rules for a new subtask and a moved task: depth, cycle, project", async () => {
    // Under the third level: too deep. Under the second: fine.
    expect((await api("POST", "/api/projects/prj_w/tasks", { title: "Deep", parentTaskId: "c" })).body.error).toBe(
      "task_nesting_limit_exceeded",
    );
    expect((await api("POST", "/api/projects/prj_w/tasks", { title: "Ok", parentTaskId: "b" })).status).toBe(201);
    expect((await api("POST", "/api/projects/prj_w/tasks", { title: "X", parentTaskId: "f" })).body.error).toBe(
      "parent_task_not_found",
    );
    // Cycles, through one level and through two.
    expect((await api("PATCH", "/api/tasks/a", { parentTaskId: "a" })).body.error).toBe("task_cannot_parent_itself");
    expect((await api("PATCH", "/api/tasks/a", { parentTaskId: "b" })).body.error).toBe("task_parent_cycle");
    expect((await api("PATCH", "/api/tasks/a", { parentTaskId: "c" })).body.error).toBe("task_parent_cycle");
    // d with its child moved under b would make four levels; under a, three.
    expect((await api("PATCH", "/api/tasks/d", { parentTaskId: "b" })).body.error).toBe("task_nesting_limit_exceeded");
    expect((await api("PATCH", "/api/tasks/d", { parentTaskId: "a" })).status).toBe(200);
    expect(await parentOf("d")).toBe("a");
    // Back to the top, then a under e (d > e > a > b > c): too deep.
    expect((await api("PATCH", "/api/tasks/d", { parentTaskId: null })).status).toBe(200);
    expect((await api("PATCH", "/api/tasks/a", { parentTaskId: "e" })).body.error).toBe("task_nesting_limit_exceeded");
    expect((await api("PATCH", "/api/tasks/e", { parentTaskId: "f" })).body.error).toBe("parent_task_not_found");
  });

  it("checks a bulk move task by task, as the ones before it leave the tree", async () => {
    // d then e under b: d (with e) is too deep there, so nothing moves.
    const refused = await api("PATCH", "/api/projects/prj_w/tasks", {
      taskIds: ["d", "e"],
      patch: { parentTaskId: "b" },
    });
    expect(refused.body.error).toBe("task_nesting_limit_exceeded");
    // e first leaves d, then d (alone now) fits under b.
    const moved = await api("PATCH", "/api/projects/prj_w/tasks", {
      taskIds: ["e", "d"],
      patch: { parentTaskId: "b" },
    });
    expect(moved.status).toBe(200);
    expect([await parentOf("e"), await parentOf("d")]).toEqual(["b", "b"]);
    // a under its own descendant, in a bulk change: refused.
    const cycle = await api("PATCH", "/api/projects/prj_w/tasks", {
      taskIds: ["c", "a"],
      patch: { parentTaskId: "b" },
    });
    expect(cycle.body.error).toBe("task_parent_cycle");
    expect(await parentOf("d")).toBe("b");
  });

  it("refuses a parent whose stored ancestors loop, without walking forever", async () => {
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status) VALUES ('x', 'prj_w', 'X', 'todo'), ('y', 'prj_w', 'Y', 'todo');
      UPDATE tasks SET parent_task_id = 'y' WHERE id = 'x';
      UPDATE tasks SET parent_task_id = 'x' WHERE id = 'y';
    `);
    expect((await api("POST", "/api/projects/prj_w/tasks", { title: "Z", parentTaskId: "x" })).body.error).toBe(
      "task_parent_cycle",
    );
    expect((await api("PATCH", "/api/tasks/d", { parentTaskId: "y" })).body.error).toBe("task_parent_cycle");
  });

  it.runIf(dialect === "d1")(
    "reads only the rows a chunk of an import or a move needs, not the project's tasks",
    async () => {
      await fill(3000);
      const counter = rowCountingD1((env as any).DB);
      env = { ...env, DB: counter.db };
      const measure = async (run: () => Promise<{ status: number; body: any }>, status = 200) => {
        counter.counts.rows = 0;
        const result = await run();
        expect(result.status).toBe(status);
        return { rows: counter.counts.rows, body: result.body };
      };

      // 100 rows naming existing tasks by key and by title, and new ones.
      const rows = Array.from({ length: 100 }, (_, index) =>
        index % 2
          ? { line: index + 2, key: `WRT-${index + 1}`, title: `Bulk ${index + 1}` }
          : { line: index + 2, title: index % 4 ? `Bulk ${index + 1}` : `New ${index}` },
      );
      const send = (dryRun: boolean) => () =>
        api("POST", "/api/projects/prj_w/tasks/import", { importId: "import_rows_0001", rows, dryRun });
      const dry = await measure(send(true));
      const real = await measure(send(false));
      const results = dry.body.rows.map((row: { result: string }) => row.result);
      expect(results.filter((result: string) => result === "skipped")).toHaveLength(50);
      expect(results.filter((result: string) => result === "warning")).toHaveLength(25);
      expect(real.body.rows.map((row: { result: string }) => row.result)).toEqual(results);
      // Before: the whole list, 3,006 rows, read for every chunk.
      console.info(`import of 100 rows into 3,006 tasks on D1: dry run ${dry.rows} rows, written ${real.rows} rows`);
      expect(dry.rows).toBeLessThan(200);
      expect(real.rows).toBeLessThan(600);

      // A move: the new parent's ancestors and the moved task's descendants, not the project's tasks.
      const move = await measure(() => api("PATCH", "/api/tasks/e", { parentTaskId: "b" }));
      const create = await measure(
        () => api("POST", "/api/projects/prj_w/tasks", { title: "Sub", parentTaskId: "b" }),
        201,
      );
      console.info(`moving a task / making a subtask among 3,100 tasks on D1: ${move.rows} / ${create.rows} rows`);
      expect(move.rows).toBeLessThan(50);
      expect(create.rows).toBeLessThan(50);
    },
  );

  it("gives a task's page the tasks around it: ancestors, subtasks and both sides of its dependencies", async () => {
    // b waits for d and is waited for by e; c is under b, as is a new done one sorted after it; f is another project's.
    await db.exec(`
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('done', 'prj_w', 'Done', '#16a34a', 9, 1, 0);
      INSERT INTO tasks (id, project_id, title, status, parent_task_id, number) VALUES
        ('c2', 'prj_w', 'C2', 'done', 'b', 7);
      UPDATE tasks SET number = 1 WHERE id = 'a';
      INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES ('b', 'd'), ('e', 'b');
    `);
    const { status, body } = await api("GET", "/api/tasks/b/relatives");
    expect(status).toBe(200);
    expect(body.ancestors).toEqual([{ id: "a", taskKey: "WRT-1", title: "A" }]);
    expect(body.children.map((task: { id: string }) => task.id)).toEqual(["c", "c2"]);
    // As the project's list gives them: without descriptions or the links the list leaves out.
    expect(body.children[0]).toMatchObject({ id: "c", title: "C", parentTaskId: "b", description: null });
    expect(body.children[0]).not.toHaveProperty("externalUrl");
    expect(body.waitsFor.map((task: { id: string }) => task.id)).toEqual(["d"]);
    expect(body.blocks.map((task: { id: string }) => task.id)).toEqual(["e"]);

    // Two levels up, outermost first; a top-level task has none.
    expect((await api("GET", "/api/tasks/c/relatives")).body.ancestors.map((task: { id: string }) => task.id)).toEqual([
      "a",
      "b",
    ]);
    expect((await api("GET", "/api/tasks/f/relatives")).body).toEqual({
      ancestors: [],
      children: [],
      waitsFor: [],
      blocks: [],
    });
    expect((await api("GET", "/api/tasks/missing/relatives")).status).toBe(404);
  });

  it("ends the ancestors of a task whose stored parents loop", async () => {
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status) VALUES ('x', 'prj_w', 'X', 'todo'), ('y', 'prj_w', 'Y', 'todo');
      UPDATE tasks SET parent_task_id = 'y' WHERE id = 'x';
      UPDATE tasks SET parent_task_id = 'x' WHERE id = 'y';
    `);
    const { status, body } = await api("GET", "/api/tasks/x/relatives");
    expect(status).toBe(200);
    expect(body.ancestors.map((task: { id: string }) => task.id)).toEqual(["y"]);
    expect(body.children.map((task: { id: string }) => task.id)).toEqual(["y"]);
  });

  it.runIf(dialect === "d1")("reads the tasks around a task, not the project's tasks", async () => {
    await fill(3000);
    const counter = rowCountingD1((env as any).DB);
    env = { ...env, DB: counter.db };
    const { status } = await api("GET", "/api/tasks/b/relatives");
    expect(status).toBe(200);
    console.info(`a task's relatives among 3,006 tasks on D1: ${counter.counts.rows} rows`);
    expect(counter.counts.rows).toBeLessThan(50);
  });
});
