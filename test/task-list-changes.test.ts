import { beforeEach, describe, expect, it } from "vitest";
import {
  changesCanFollow,
  cursorOfFullRead,
  maxTaskChangesPerRead,
  parseTaskChangeCursor,
  type TaskChangeCursor,
  taskCursorHeader,
} from "../packages/core/src/domain/task-changes";
import { maxTasksPerProject } from "../packages/core/src/domain/task-input";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1TaskRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { postgresRowsRead, recordingD1, explainOnD1 } from "./support/reads";

describe("a cursor of the task list's changes", () => {
  const state = { changeSeq: 10, resetSeq: 4, lastTaskNumber: 100 };
  const cursor = (value: number) => value as TaskChangeCursor;

  it("is the counter in decimal; anything else is refused", () => {
    expect(parseTaskChangeCursor("0")).toBe(0);
    expect(parseTaskChangeCursor("42")).toBe(42);
    for (const value of ["", "-1", "01", "1.5", "abc", "1e3", "9".repeat(16), undefined, 3]) {
      expect(() => parseTaskChangeCursor(value)).toThrow(expect.objectContaining({ code: "invalid_cursor" }));
    }
  });

  it("can be followed from the last reset up to the project's counter, within the limit", () => {
    expect(changesCanFollow(state, cursor(4))).toBe(true);
    expect(changesCanFollow(state, cursor(10))).toBe(true);
    // From before a change the changes cannot describe (a new key), or ahead of the project (another database).
    expect(changesCanFollow(state, cursor(3))).toBe(false);
    expect(changesCanFollow(state, cursor(11))).toBe(false);
    // A project past the limit is listed by its first tasks in order: whole reads only.
    expect(changesCanFollow({ ...state, lastTaskNumber: maxTasksPerProject + 1 }, cursor(10))).toBe(false);
    expect(cursorOfFullRead({ ...state, lastTaskNumber: maxTasksPerProject + 1 })).toBeNull();
    expect(cursorOfFullRead({ ...state, lastTaskNumber: maxTasksPerProject })).toBe(10);
    expect(cursorOfFullRead(null)).toBeNull();
  });
});

describe.each(testDialects)("the changes of a project's task list, on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(method: string, path: string, body?: unknown, email = "owner@example.com") {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": email,
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    const text = await response.text();
    return {
      status: response.status,
      cursor: response.headers.get(taskCursorHeader),
      bytes: text.length,
      body: (text ? JSON.parse(text) : null) as any,
    };
  }

  const list = () => api("GET", "/api/projects/prj_c/tasks");
  const changes = (cursor: string | null, email?: string) =>
    api("GET", `/api/projects/prj_c/tasks?changedSince=${cursor ?? ""}`, undefined, email);
  const titles = (tasks: any[]) => tasks.map((task) => task.title).sort();

  /** The full list as a client holds it after taking `changed` into `held` (upsert by id, newer version wins). */
  const merged = (held: any[], changed: any[]) => {
    const byId = new Map(held.map((task) => [task.id, task]));
    for (const task of changed) {
      const old = byId.get(task.id);
      if (!old || old.version <= task.version) byId.set(task.id, task);
    }
    return [...byId.values()];
  };
  const comparable = (tasks: any[]) =>
    [...tasks].sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ updatedAt: _u, ...rest }) => rest);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_c', 'ws_demo', 'C', 'c', 'CST');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_c', 'Todo', '#64748b', 1, 0, 0), ('doing', 'prj_c', 'Doing', '#2563eb', 2, 0, 0),
        ('done', 'prj_c', 'Done', '#16a34a', 3, 1, 0), ('shelf', 'prj_c', 'Shelf', '#94a3b8', 4, 0, 1);
    `);
  });

  it("gives the whole list's cursor, and from it only what was made or changed since, as the list gives it", async () => {
    const a = (await api("POST", "/api/projects/prj_c/tasks", { title: "A" })).body;
    const b = (await api("POST", "/api/projects/prj_c/tasks", { title: "B" })).body;
    const c = (await api("POST", "/api/projects/prj_c/tasks", { title: "C" })).body;
    const d = (await api("POST", "/api/projects/prj_c/tasks", { title: "D" })).body;
    const whole = await list();
    expect(whole.status).toBe(200);
    expect(whole.cursor).toMatch(/^\d+$/);

    // Nothing changed: nothing sent, the same cursor.
    const none = await changes(whole.cursor);
    expect(none.status).toBe(200);
    expect(none.body).toEqual({ reset: false, cursor: whole.cursor, tasks: [] });

    // Made, renamed, moved, archived, done; one of several changed at once.
    await api("POST", "/api/projects/prj_c/tasks", { title: "E" });
    await api("PATCH", `/api/tasks/${a.id}`, { title: "A2" });
    await api("PATCH", `/api/tasks/${b.id}`, { status: "doing" });
    await api("PATCH", `/api/tasks/${c.id}`, { status: "shelf" });
    await api("PATCH", "/api/projects/prj_c/tasks", { taskIds: [d.id], patch: { status: "done" } });
    const since = await changes(whole.cursor);
    expect(since.status).toBe(200);
    expect(since.body.reset).toBe(false);
    expect(Number(since.body.cursor)).toBeGreaterThan(Number(whole.cursor));
    expect(titles(since.body.tasks)).toEqual(["A2", "B", "C", "D", "E"]);
    const byTitle = (title: string) => since.body.tasks.find((task: any) => task.title === title);
    expect(byTitle("B")).toMatchObject({ status: "doing" });
    expect(byTitle("C")).toMatchObject({ status: "shelf" });
    expect(byTitle("D")).toMatchObject({ status: "done" });
    expect(byTitle("D").completedAt).toBeTruthy();
    // The same row as the whole list: by id, no names, no description, the key.
    const now = await list();
    const listed = (id: string) => now.body.find((task: any) => task.id === id);
    for (const task of since.body.tasks) expect(task).toEqual(listed(task.id));
    // In the board's order, as the list.
    const order = now.body
      .map((task: any) => task.id)
      .filter((id: string) => since.body.tasks.some((t: any) => t.id === id));
    expect(since.body.tasks.map((task: any) => task.id)).toEqual(order);

    // Taken in, the changes give the list a whole read gives.
    expect(comparable(merged(whole.body, since.body.tasks))).toEqual(comparable(now.body));
    // From the new cursor: nothing again.
    expect((await changes(since.body.cursor)).body.tasks).toEqual([]);
  });

  it("brings the tasks a category or milestone was taken from, and those of a member who left", async () => {
    const me = (await api("GET", "/api/me")).body;
    const category = await api("POST", "/api/projects/prj_c/categories", { name: "Design" });
    const milestone = await api("POST", "/api/projects/prj_c/milestones", { name: "Beta" });
    expect([category.status, milestone.status]).toEqual([201, 201]);
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('usr_bob', 'bob@example.com', 'Bob');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_bob', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_c', 'usr_bob', 'editor');
    `);
    const designed = (
      await api("POST", "/api/projects/prj_c/tasks", { title: "Designed", category_id: category.body.id })
    ).body;
    const planned = (
      await api("POST", "/api/projects/prj_c/tasks", { title: "Planned", milestone_id: milestone.body.id })
    ).body;
    const bobs = (await api("POST", "/api/projects/prj_c/tasks", { title: "Bob's", assigneeUserId: "usr_bob" })).body;
    await api("POST", "/api/projects/prj_c/tasks", { title: "Mine", assigneeUserId: me.id });
    expect([designed.categoryId, planned.milestoneId, bobs.assigneeUserId]).toEqual([
      category.body.id,
      milestone.body.id,
      "usr_bob",
    ]);
    const whole = await list();
    expect(whole.body.find((task: any) => task.id === bobs.id)).not.toHaveProperty("assigneeName");

    expect((await api("DELETE", `/api/projects/prj_c/categories/${category.body.id}`)).status).toBeLessThan(300);
    expect((await api("DELETE", `/api/projects/prj_c/milestones/${milestone.body.id}`)).status).toBeLessThan(300);
    expect((await api("DELETE", "/api/workspaces/ws_demo/members/usr_bob")).status).toBeLessThan(300);
    const since = await changes(whole.cursor);
    expect(titles(since.body.tasks)).toEqual(["Bob's", "Designed", "Planned"]);
    const byTitle = (title: string) => since.body.tasks.find((task: any) => task.title === title);
    expect(byTitle("Designed").categoryId).toBeNull();
    expect(byTitle("Planned").milestoneId).toBeNull();
    expect(byTitle("Bob's")).toMatchObject({ assigneeUserId: "usr_bob", assigneeName: "Bob" });
    expect(comparable(merged(whole.body, since.body.tasks))).toEqual(comparable((await list()).body));
  });

  it("names the assignees who are no longer project members, in the whole list and in its changes alike", async () => {
    const me = (await api("GET", "/api/me")).body;
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('usr_bob', 'bob@example.com', 'Bob'),
        ('usr_cat', 'cat@example.com', 'Cat'), ('usr_dan', 'dan@example.com', 'Dan');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_bob', 'member'),
        ('ws_demo', 'usr_cat', 'member'), ('ws_demo', 'usr_dan', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_c', 'usr_bob', 'editor'),
        ('prj_c', 'usr_cat', 'viewer'), ('prj_c', 'usr_dan', 'editor');
    `);
    const make = async (title: string, assigneeUserId?: string) =>
      (await api("POST", "/api/projects/prj_c/tasks", { title, ...(assigneeUserId ? { assigneeUserId } : {}) })).body;
    await make("Mine", me.id); // the organization's owner: a member of every project
    await make("Bob's", "usr_bob"); // stays
    await make("Cat's", "usr_cat"); // leaves the organization
    await make("Dan's", "usr_dan"); // leaves the project only
    await make("Nobody's");
    const whole = await list();
    expect(whole.body.every((task: any) => !("assigneeName" in task))).toBe(true);

    expect((await api("DELETE", "/api/workspaces/ws_demo/members/usr_cat")).status).toBeLessThan(300);
    expect((await api("DELETE", "/api/projects/prj_c/members/usr_dan")).status).toBeLessThan(300);
    const named = (tasks: any[]) =>
      Object.fromEntries(tasks.map((task) => [task.title, task.assigneeName ?? (task.assigneeUserId ? "-" : null)]));
    const now = await list();
    expect(named(now.body)).toEqual({ Mine: "-", "Bob's": "-", "Cat's": "Cat", "Dan's": "Dan", "Nobody's": null });
    // Every task again in the changes (a write to each), given as the whole list gives it.
    for (const task of now.body) await api("PATCH", `/api/tasks/${task.id}`, { priority: "high" });
    const since = await changes(whole.cursor);
    expect(since.body.tasks).toHaveLength(5);
    expect(named(since.body.tasks)).toEqual(named(now.body));
    expect(comparable(since.body.tasks)).toEqual(comparable((await list()).body));
  });

  it("reads the membership of the changed tasks' assignees only, however many members the project has", async () => {
    const people = (count: number, from = 0) =>
      `WITH RECURSIVE n(i) AS (SELECT ${from + 1} UNION ALL SELECT i + 1 FROM n WHERE i < ${from + count})`;
    const join = (count: number, from = 0) =>
      db.exec(`
        ${people(count, from)} INSERT INTO users (id, email, name) SELECT 'usr_m' || i, 'm' || i || '@example.com', 'M' || i FROM n;
        ${people(count, from)} INSERT INTO workspace_members (workspace_id, user_id, role) SELECT 'ws_demo', 'usr_m' || i, 'member' FROM n;
        ${people(count, from)} INSERT INTO project_members (project_id, user_id, role) SELECT 'prj_c', 'usr_m' || i, 'editor' FROM n;
      `);
    await join(5);
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 50)
      INSERT INTO tasks (id, project_id, title, status, assignee_user_id, number)
      SELECT 'bulk_' || i, 'prj_c', 'Bulk', 'todo', 'usr_m' || (1 + i % 5), i FROM n;
      UPDATE projects SET last_task_number = 50 WHERE id = 'prj_c';
    `);
    /** The rows a read of the changes after one write reads: PostgreSQL counts them; on D1 the plans are checked. */
    const deltaCost = async (title: string) => {
      const whole = await list();
      await api("PATCH", "/api/tasks/bulk_7", { title });
      if (dialect === "postgres") {
        await db.exec("ANALYZE");
        const before = await postgresRowsRead(db);
        const delta = await changes(whole.cursor);
        return { delta, rows: (await postgresRowsRead(db)) - before };
      }
      const recorded = recordingD1((env as any).DB);
      const real = env;
      env = { ...env, DB: recorded.db };
      const delta = await changes(whole.cursor);
      env = real;
      const membership = recorded.statements.filter(
        ({ sql }) => /json_each/.test(sql) && /workspace_members/.test(sql),
      );
      expect(membership).toHaveLength(1);
      const plan = await explainOnD1(db, membership[0]!);
      expect(plan).not.toMatch(/SCAN (wm|pm|projects)\b/);
      expect(plan).toMatch(
        /SEARCH wm USING INDEX sqlite_autoindex_workspace_members_1 \(workspace_id=\? AND user_id=\?\)/,
      );
      expect(plan).toMatch(/SEARCH pm USING INDEX sqlite_autoindex_project_members_1 \(project_id=\? AND user_id=\?\)/);
      return { delta, rows: 0 };
    };
    const few = await deltaCost("Changed");
    await join(495, 5);
    const many = await deltaCost("Changed again");
    expect(many.delta.body.tasks).toEqual([expect.objectContaining({ id: "bulk_7", assigneeUserId: "usr_m3" })]);
    expect(many.delta.body.tasks[0]).not.toHaveProperty("assigneeName");
    expect(many.rows - few.rows).toBeLessThan(10);
  });

  it("does not miss a write that carries the same time as one already read", async () => {
    const one = (await api("POST", "/api/projects/prj_c/tasks", { title: "One" })).body;
    const two = (await api("POST", "/api/projects/prj_c/tasks", { title: "Two" })).body;
    const start = await list();
    const tasks = createD1TaskRepository(env);
    const at = "2026-12-28T10:00:00.000Z";
    // Two writes at the very same clock time, a read of the changes between them.
    expect(await tasks.update(one.id, { title: "One at T", updatedAt: at }, [], { version: one.version })).toBe(true);
    const first = await changes(start.cursor);
    expect(titles(first.body.tasks)).toEqual(["One at T"]);
    expect(await tasks.update(two.id, { title: "Two at T", updatedAt: at }, [], { version: two.version })).toBe(true);
    const second = await changes(first.body.cursor);
    expect(titles(second.body.tasks)).toEqual(["Two at T"]);
    expect(second.body.tasks[0].updatedAt).toBe(first.body.tasks[0].updatedAt);
  });

  it("misses nothing while writes and reads of the changes run at once", async () => {
    const made = [];
    for (let index = 0; index < 5; index++) {
      made.push((await api("POST", "/api/projects/prj_c/tasks", { title: `T${index}` })).body);
    }
    let held = (await list()).body;
    let cursor = (await list()).cursor;
    const follow = async () => {
      const read = await changes(cursor);
      expect(read.body.reset).toBe(false);
      held = merged(held, read.body.tasks);
      cursor = read.body.cursor;
    };
    const writes = [
      ...made.map((task, index) => api("PATCH", `/api/tasks/${task.id}`, { progress: 10 + index })),
      ...made.map((task) => api("PATCH", `/api/tasks/${task.id}`, { status: "doing" })),
      ...[0, 1, 2, 3].map((index) => api("POST", "/api/projects/prj_c/tasks", { title: `New ${index}` })),
    ];
    // Reads of the changes in between the writes, as a client refreshing while others write.
    await Promise.all([...writes, follow(), follow().then(follow), follow().then(follow).then(follow)]);
    await follow();
    expect(comparable(held)).toEqual(comparable((await list()).body));
  });

  it("asks for a whole read after a new project key, past the limit, or with a cursor it did not give", async () => {
    await api("POST", "/api/projects/prj_c/tasks", { title: "A" });
    const whole = await list();
    // Ahead of the project (another instance, a restored backup): not one it gave.
    expect((await changes(String(Number(whole.cursor) + 1))).body).toEqual({ reset: true });
    // Not a cursor at all.
    const bad = await changes("abc");
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("invalid_cursor");

    // Every task's key changes with the project's.
    expect((await api("PATCH", "/api/projects/prj_c", { key: "NEW" })).status).toBe(200);
    expect((await changes(whole.cursor)).body).toEqual({ reset: true });
    const renamed = await list();
    expect(renamed.body[0].taskKey).toBe("NEW-1");
    expect((await changes(renamed.cursor)).body).toMatchObject({ reset: false, tasks: [] });

    // A project past the limit (from before it): whole reads only, and no cursor to read changes from.
    await db.exec(`UPDATE projects SET last_task_number = ${maxTasksPerProject + 1} WHERE id = 'prj_c'`);
    const past = await list();
    expect(past.status).toBe(200);
    expect(past.cursor).toBeNull();
    expect((await changes(renamed.cursor)).body).toEqual({ reset: true });
  });

  it(`asks for a whole read past ${maxTaskChangesPerRead} changes, which it finds from an index`, async () => {
    const count = maxTaskChangesPerRead + 1;
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count})
      INSERT INTO tasks (id, project_id, title, status, number) SELECT 'bulk_' || i, 'prj_c', 'Bulk', 'todo', i FROM n;
      UPDATE projects SET last_task_number = ${count} WHERE id = 'prj_c';
    `);
    const whole = await list();
    expect(whole.body).toHaveLength(count);
    expect(whole.cursor).toBe("0");
    // One change among them: only that task is read.
    await api("PATCH", "/api/tasks/bulk_7", { title: "Changed" });
    /** What reading the changes since 0 costs: rows read on PostgreSQL, the plan on D1 (which counts none). */
    const cost = async () => {
      if (dialect === "postgres") {
        await db.exec("ANALYZE tasks");
        const before = await postgresRowsRead(db);
        const read = await createD1TaskRepository(env).listChangedSince("prj_c", 0 as TaskChangeCursor, 10);
        return { read, indexed: (await postgresRowsRead(db)) - before < 50 };
      }
      const recorded = recordingD1((env as any).DB);
      const read = await createD1TaskRepository({ ...env, DB: recorded.db }).listChangedSince(
        "prj_c",
        0 as TaskChangeCursor,
        10,
      );
      return { read, indexed: /tasks_project_change_seq_idx/.test(await explainOnD1(db, recorded.statements[0]!)) };
    };
    const { read, indexed } = await cost();
    expect(read.map((task) => task.title)).toEqual(["Changed"]);
    expect(indexed).toBe(true);
    expect((await changes(whole.cursor)).body.tasks.map((task: any) => task.title)).toEqual(["Changed"]);

    // Every task changed: more than are sent as changes.
    await db.exec(
      `UPDATE projects SET task_change_seq = task_change_seq + 1 WHERE id = 'prj_c';
       UPDATE tasks SET change_seq = (SELECT task_change_seq FROM projects WHERE id = 'prj_c') WHERE project_id = 'prj_c';`,
    );
    expect((await changes(whole.cursor)).body).toEqual({ reset: true });
  });

  it("is read by whoever may read the list, and no one else", async () => {
    await api("POST", "/api/projects/prj_c/tasks", { title: "A" });
    const whole = await list();
    const stranger = await changes(whole.cursor, "stranger@example.com");
    const strangersList = await api("GET", "/api/projects/prj_c/tasks", undefined, "stranger@example.com");
    expect(strangersList.status).toBeGreaterThanOrEqual(400);
    expect(stranger.status).toBe(strangersList.status);
    expect(stranger.body).not.toHaveProperty("tasks");
    expect(stranger.cursor).toBeNull();
  });

  it("measures one change at 10,000 tasks against the whole list", async () => {
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${maxTasksPerProject})
      INSERT INTO tasks (id, project_id, title, status, priority, tags_json, due_on, created_at, updated_at, number)
      SELECT 'bulk_' || i, 'prj_c', 'Generated task number ' || i, 'todo', 'medium', '["load","generated"]',
        '2027-01-15', '2026-12-01 00:00:00', '2026-12-01 00:00:00', i FROM n;
      UPDATE projects SET last_task_number = ${maxTasksPerProject} WHERE id = 'prj_c';
    `);
    const time = async <T>(run: () => Promise<T>) => {
      const started = performance.now();
      const result = await run();
      return { result, ms: performance.now() - started };
    };
    await list();
    const whole = await time(list);
    await api("PATCH", "/api/tasks/bulk_5000", { title: "Changed once" });
    const delta = await time(() => changes(whole.result.cursor));
    expect(delta.result.body.tasks).toHaveLength(1);
    console.info(
      `task list at ${maxTasksPerProject} on ${dialect}: whole ${whole.result.bytes} B in ${whole.ms.toFixed(1)} ms; ` +
        `changes after one write ${delta.result.bytes} B in ${delta.ms.toFixed(1)} ms`,
    );
    expect(delta.result.bytes).toBeLessThan(whole.result.bytes / 100);
  }, 60_000);
});
