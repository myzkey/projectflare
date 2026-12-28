import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import {
  createTaskImportPorts,
  lowerCaseOnlyFrom,
  storedTitleKeys,
} from "../packages/cloudflare/src/infrastructure/database/repositories/task-import-repository";
import { createD1MemberRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/member-repository";
import { createD1TaskRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { explainOnD1, postgresRowsRead, recordingD1, rowCountingD1 } from "./support/reads";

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

  it("takes a new task's category and milestone ids in camelCase as well as snake_case", async () => {
    await db.exec(`
      INSERT INTO task_categories (id, project_id, name) VALUES ('cat_w', 'prj_w', 'Cat');
      INSERT INTO task_milestones (id, project_id, name) VALUES ('ms_w', 'prj_w', 'MS');
    `);
    const camel = await api("POST", "/api/projects/prj_w/tasks", {
      title: "Camel",
      categoryId: "cat_w",
      milestoneId: "ms_w",
    });
    expect(camel.status).toBe(201);
    expect([camel.body.categoryId, camel.body.milestoneId]).toEqual(["cat_w", "ms_w"]);
    const snake = await api("POST", "/api/projects/prj_w/tasks", {
      title: "Snake",
      category_id: "cat_w",
      milestone_id: "ms_w",
    });
    expect([snake.body.categoryId, snake.body.milestoneId]).toEqual(["cat_w", "ms_w"]);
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

  /**
   * b among 3,000 tasks that wait for one another in a chain (so the dependencies' statistics are not those of a few
   * rows), with c under b, a above it, and b waiting for d and blocking e.
   */
  async function fillAroundTheRelatives() {
    await fill(3000);
    await db.exec(`
      INSERT INTO task_dependencies (task_id, depends_on_task_id)
        SELECT id, 'bulk_' || (number + 1) FROM tasks WHERE project_id = 'prj_w' AND number < 3000;
      INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES ('b', 'd'), ('e', 'b');
    `);
  }
  const relativeIds = (body: any) =>
    Object.fromEntries(
      ["ancestors", "children", "waitsFor", "blocks"].map((side) => [side, body[side].map((task: any) => task.id)]),
    );
  const relativesOfB = { ancestors: ["a"], children: ["c"], waitsFor: ["d"], blocks: ["e"] };

  it.runIf(dialect === "d1")(
    "reads a task's relatives from the primary key, the parent index and the dependencies' indexes, not its project",
    async () => {
      await fillAroundTheRelatives();
      const recorder = recordingD1((env as any).DB);
      env = { ...env, DB: recorder.db };
      const { status, body } = await api("GET", "/api/tasks/b/relatives");
      expect(status).toBe(200);
      expect(relativeIds(body)).toEqual(relativesOfB);
      const around = recorder.statements.find((recorded) => /parent_task_id" = \?\)\s*$/.test(recorded.sql));
      const dependencies = recorder.statements.filter((recorded) => /from "task_dependencies"/.test(recorded.sql));
      expect(around).toBeDefined();
      expect(dependencies).toHaveLength(2);
      // The subtasks alone (a top-level task with no dependencies names no other ids).
      const childrenOnly = createD1TaskRepository({ ...env, DB: recorder.db }).listAround("prj_w", {
        ids: [],
        childrenOf: "b",
      });
      expect((await childrenOnly).map((task) => task.id)).toEqual(["c"]);
      const children = recorder.statements.at(-1) as never;
      const explain = () => Promise.all([around, children, ...dependencies].map((s) => explainOnD1(db, s as never)));
      // Without statistics and with them (ANALYZE): before, the tasks were found from tasks_project_change_seq_idx on
      // project_id alone, reading every task of the project.
      const plain = await explain();
      await db.exec("ANALYZE");
      const analyzed = await explain();
      for (const [aroundPlan, childrenPlan, waitsForPlan, blocksPlan] of [plain, analyzed]) {
        expect(aroundPlan).toMatch(/MULTI-INDEX OR/);
        expect(aroundPlan).toMatch(/SEARCH t USING INDEX sqlite_autoindex_tasks_1 \(id=\?\)/);
        expect(aroundPlan).toMatch(/SEARCH t USING INDEX tasks_parent_task_id_idx \(parent_task_id=\?\)/);
        expect(childrenPlan).toMatch(/^SEARCH t USING INDEX tasks_parent_task_id_idx \(parent_task_id=\?\)$/m);
        expect(waitsForPlan).toMatch(/SEARCH d USING INDEX sqlite_autoindex_task_dependencies_1 \(task_id=\?\)/);
        expect(blocksPlan).toMatch(/SEARCH d USING INDEX task_dependencies_depends_on_idx \(depends_on_task_id=\?\)/);
        for (const plan of [aroundPlan, childrenPlan, waitsForPlan, blocksPlan]) {
          expect(plan).not.toMatch(/\(project_id=\?\)$/m);
          expect(plan).not.toMatch(/SCAN (t|d|parent)$/m);
        }
      }
    },
  );

  it.runIf(dialect === "postgres")("reads a task's relatives, not its project's tasks, on PostgreSQL", async () => {
    await fillAroundTheRelatives();
    await db.exec("ANALYZE");
    const before = await postgresRowsRead(db);
    const { status, body } = await api("GET", "/api/tasks/b/relatives");
    expect(status).toBe(200);
    expect(relativeIds(body)).toEqual(relativesOfB);
    const read = (await postgresRowsRead(db)) - before;
    // Before: 3,038 (the ids as a JSON list, of unknown length: the project's tasks were hashed).
    console.info(`a task's relatives among 3,006 tasks on PostgreSQL: ${read} rows read`);
    expect(read).toBeLessThan(60);
  });

  /** The owner, assigned five of 3,000 tasks. */
  async function fillAssigned() {
    await fill(3000);
    const owner = (await db.get<{ id: string }>("SELECT id FROM users WHERE email = 'owner@example.com'"))?.id;
    await db.exec(`UPDATE tasks SET assignee_user_id = '${owner}' WHERE project_id = 'prj_w' AND number <= 5`);
    return owner as string;
  }
  const searchAssigned = (on: Env, owner: string) =>
    createD1TaskRepository(on).search("prj_w", {
      query: null,
      status: null,
      assigneeUserId: owner,
      dueBefore: null,
      limit: 50,
      after: null,
    });
  const memberProjects = (on: Env, owner: string) => createD1MemberRepository(on).listMemberProjects("ws_demo", owner);

  it.runIf(dialect === "d1")(
    "finds a member's tasks in a project from the assignee index, not by reading the project's tasks",
    async () => {
      const owner = await fillAssigned();
      const recorder = recordingD1((env as any).DB);
      const on = { ...env, DB: recorder.db };
      expect((await searchAssigned(on, owner)).map((task) => task.id).sort()).toEqual(
        ["bulk_1", "bulk_2", "bulk_3", "bulk_4", "bulk_5"].sort(),
      );
      const search = recorder.statements.at(-1);
      const projects = await memberProjects(on, owner);
      expect(projects.find((project) => project.projectId === "prj_w")?.openTaskCount).toBe(5);
      const counts = recorder.statements.at(-1);
      const explain = () => Promise.all([search, counts].map((s) => explainOnD1(db, s as never)));
      const plain = await explain();
      await db.exec("ANALYZE");
      const analyzed = await explain();
      for (const plan of [...plain, ...analyzed]) {
        expect(plan).toMatch(/SEARCH t USING INDEX tasks_assignee_idx \(assignee_user_id=\?\)/);
        expect(plan).not.toMatch(/SEARCH t USING .*\(project_id=\?\)$/m);
      }
    },
  );

  it.runIf(dialect === "postgres")(
    "finds a member's tasks and an import's numbers without reading the project's tasks, on PostgreSQL",
    async () => {
      const owner = await fillAssigned();
      await db.exec("ANALYZE");
      const measure = async (run: () => Promise<unknown>) => {
        const before = await postgresRowsRead(db);
        const result = await run();
        return { result, read: (await postgresRowsRead(db)) - before };
      };
      const search = await measure(() => searchAssigned(env, owner));
      expect((search.result as { id: string }[]).length).toBe(5);
      const projects = await measure(() => memberProjects(env, owner));
      expect((projects.result as any[]).find((project) => project.projectId === "prj_w")?.openTaskCount).toBe(5);
      const keys = await measure(() =>
        createTaskImportPorts(env).existing.keysNumbered("prj_w", [1, 2, 50, 2999, 4000]),
      );
      expect((keys.result as string[]).sort()).toEqual(["WRT-1", "WRT-2", "WRT-2999", "WRT-50"]);
      // Before, an import's numbers (a JSON list) read 3,008 rows.
      console.info(
        `among 3,006 tasks on PostgreSQL: a member's search ${search.read}, projects ${projects.read}, an import's keys ${keys.read} rows read`,
      );
      for (const { read } of [search, projects, keys]) expect(read).toBeLessThan(60);
    },
  );

  /** Tasks a, b, c and d, e among 3,000 others, and a task of another project under d (as no write makes one). */
  async function fillAroundTheTree() {
    await fill(3000);
    await db.exec(
      "INSERT INTO tasks (id, project_id, title, status, parent_task_id) VALUES ('g', 'prj_o', 'G', 'todo', 'd')",
    );
  }
  const walk = (on: Env) =>
    createD1TaskRepository(on).treeAround("prj_w", { ancestorsOf: ["c"], descendantsOf: ["d"] });
  const ids = (nodes: { id: string }[]) => nodes.map((node) => node.id).sort();

  it.runIf(dialect === "d1")(
    "walks a task's tree from the primary key and the parent index among thousands of tasks, in its project",
    async () => {
      await fillAroundTheTree();
      const recorder = recordingD1((env as any).DB);
      expect(ids(await walk({ ...env, DB: recorder.db }))).toEqual(["a", "b", "c", "d", "e"]);
      const statement = recorder.statements.find((recorded) => /WITH RECURSIVE/.test(recorded.sql));
      // Without statistics and with them (ANALYZE, as `PRAGMA optimize` may leave on D1): each step looks up the
      // rows it follows, never every task of the project (tasks_project_id_idx on project_id alone) nor a scan.
      const plain = await explainOnD1(db, statement as never);
      await db.exec("ANALYZE");
      const analyzed = await explainOnD1(db, statement as never);
      for (const plan of [plain, analyzed]) {
        expect(plan).toMatch(/SEARCH t USING INDEX tasks_parent_task_id_idx \(parent_task_id=\?\)/);
        expect(plan).toMatch(/SEARCH t USING INDEX sqlite_autoindex_tasks_1 \(id=\?\)/);
        expect(plan).not.toMatch(/\(project_id=\?\)$/m);
        expect(plan).not.toMatch(/SCAN (t|tasks)$/m);
      }
    },
  );

  it.runIf(dialect === "postgres")(
    "reads only a task's tree among thousands of tasks, in its project, on PostgreSQL",
    async () => {
      await fillAroundTheTree();
      await db.exec("ANALYZE tasks");
      const before = await postgresRowsRead(db);
      expect(ids(await walk(env))).toEqual(["a", "b", "c", "d", "e"]);
      const read = (await postgresRowsRead(db)) - before;
      console.info(`walking a task's tree among 3,006 tasks on PostgreSQL: ${read} rows read`);
      expect(read).toBeLessThan(60);
    },
  );

  // Every task has no due date: an undated row used to read all of them.
  const titles = Array.from({ length: 100 }, (_, index) => `bulk ${index * 30 + 1}`);
  const findLikelyDuplicates = (on: Env) =>
    createTaskImportPorts(on).existing.titled("prj_w", { titles, dueOns: [null, "2026-05-01"] });
  const byTitle = (rows: { title: string }[]) => [...rows].sort((a, b) => a.title.localeCompare(b.title));
  const duplicates = byTitle(titles.map((title) => ({ title: `B${title.slice(1)}`, dueOn: null })));

  it.runIf(dialect === "d1")(
    "finds an import's likely duplicates by title from an index, for rows with a due date or none",
    async () => {
      await fill(3000);
      const recorder = recordingD1((env as any).DB);
      expect(byTitle(await findLikelyDuplicates({ ...env, DB: recorder.db }))).toEqual(duplicates);
      const lookup = recorder.statements.at(-1);
      const plain = await explainOnD1(db, lookup as never);
      // The task limit's count reads an index alone, not the tasks' rows.
      await createD1TaskRepository({ ...env, DB: recorder.db }).count("prj_w");
      const count = await explainOnD1(db, recorder.statements.at(-1) as never);
      await db.exec("ANALYZE");
      const analyzed = await explainOnD1(db, lookup as never);
      for (const plan of [plain, analyzed]) {
        expect(plan).toMatch(/SEARCH t USING INDEX tasks_project_title_key_idx \(project_id=\? AND <expr>=\?\)/);
      }
      expect(count).toMatch(/USING COVERING INDEX/);
    },
  );

  it.runIf(dialect === "postgres")(
    "finds an import's likely duplicates by title from an index, for rows with a due date or none, on PostgreSQL",
    async () => {
      // PostgreSQL reads a project of 3,000 tasks whole, some 50 pages, rather than look up 200 titles (it costs
      // less there); it takes the index past some 15,000 tasks, as a project from before the limit may hold.
      await fill(23_000);
      await db.exec("ANALYZE tasks");
      const before = await postgresRowsRead(db);
      expect(byTitle(await findLikelyDuplicates(env))).toEqual(duplicates);
      const read = (await postgresRowsRead(db)) - before;
      console.info(`likely duplicates of 100 undated rows among 23,006 tasks on PostgreSQL: ${read} rows read`);
      expect(read).toBeLessThan(400);
    },
  );
});

describe("the forms an imported title may be stored in", () => {
  /** A stored title as the index's key holds it: trimmed as JavaScript trims, A–Z in lower case. */
  const keyOf = (title: string) => title.trim().replace(/[A-Z]/g, (letter) => letter.toLowerCase());

  it("lists every character whose lower case toUpperCase does not lead back to", () => {
    const found: string[] = [];
    for (let code = 0x80; code <= 0x10ffff; code++) {
      if (code >= 0xd800 && code <= 0xdfff) continue;
      const character = String.fromCodePoint(code);
      const lower = character.toLowerCase();
      if (lower !== character && lower.toUpperCase() !== character) found.push(character);
    }
    expect(found.join("")).toBe(lowerCaseOnlyFrom);
  });

  it("names the key of every stored title JavaScript reads as the imported one", () => {
    const stored = [
      "Plain title",
      "ÄRGER",
      "Ärger",
      "İstanbul",
      "ΟΔΟΣ",
      "Οδός",
      "\u212Aey",
      "Ǆemal",
      "ǅemal",
      "STRAẞE",
      "ＡＢＣ",
      "設計レビュー",
      "\u3000Padded\u00a0",
      "\tTabbed ",
      "Ωmega \u2126",
    ];
    for (const title of stored) {
      const imported = title.trim().toLowerCase();
      expect(storedTitleKeys(imported), title).toContain(keyOf(title));
    }
    // A title of plain letters has one form; many letters with other cases are too many to list.
    expect(storedTitleKeys("monthly review")).toEqual(["monthly review"]);
    // "k" may be stored as the Kelvin sign, which JavaScript lower-cases to it.
    expect(storedTitleKeys("kit")).toEqual(["kit", "\u212Ait"]);
    expect(storedTitleKeys("еженедельный обзор")).toBeNull();
  });
});
