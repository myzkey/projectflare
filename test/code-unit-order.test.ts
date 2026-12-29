import { beforeEach, describe, expect, it } from "vitest";
import { maxTasksPerProject } from "../packages/core/src/domain/task-input";
import { compareTasksInBoardOrder } from "../packages/core/src/domain/task-query";
import { createD1AutomationRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/automation-repository";
import { createRecurrenceRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/recurrence-repository";
import { createD1TaskCollaborationRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-collaboration-repository";
import { createD1TaskHistoryRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-history-repository";
import { createD1TaskRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { signIn } from "./support/api";
import { seedProjects } from "./support/seed";

/**
 * The orders core relies on come out by code unit, as core compares text and D1 sorts it, on PostgreSQL too: there
 * whatever collation the database has (CI's real server: en_US.utf8, which puts "a_b" before "a1" and "a" before
 * "B"; see docs/database.md, "Text order").
 */
const ids = ["a1", "a_b", "B", "a", "a-c", "Ab"];
const codeUnitSorted = [...ids].sort();
const sameTime = "2026-01-02 03:04:05";

describe.each(testDialects)("text in code unit order on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await seedProjects(db, { id: "prj_a", name: "A", slug: "a" }, { id: "prj_B", name: "B", slug: "b" });
    await db.exec(`
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('todo', 'prj_B', 'Todo', '#64748b', 1, 0, 0);
      INSERT INTO tasks (id, project_id, title, status, due_on, created_at, number) VALUES ${ids
        .map((id, index) => `('${id}', 'prj_a', 'T', 'todo', '2027-01-01', '${sameTime}', ${index + 1})`)
        .join(", ")};
    `);
  });

  it("lists, searches and pages a project's tasks as core sorts them", async () => {
    const tasks = createD1TaskRepository(env);
    const coreOrder = (await tasks.listByProjectId("prj_a")).sort(compareTasksInBoardOrder).map((task) => task.id);
    expect(coreOrder).toEqual(codeUnitSorted);
    // Past the limit (a project from before it) the database sorts: alike.
    await db.exec(`UPDATE projects SET last_task_number = ${maxTasksPerProject + 1} WHERE id = 'prj_a'`);
    expect((await tasks.listByProjectId("prj_a")).map((task) => task.id)).toEqual(codeUnitSorted);

    const search = { query: null, status: null, assigneeUserId: null, dueBefore: null };
    const found = await tasks.search("prj_a", { ...search, limit: 10, after: null });
    expect(found.map((task) => task.id)).toEqual(codeUnitSorted);
    // One at a time, each page after the last: the cursor compares as the ORDER BY sorts.
    const paged: string[] = [];
    let after = null;
    for (let page = 0; page < ids.length + 1; page += 1) {
      const [next] = await tasks.search("prj_a", { ...search, limit: 1, after });
      if (!next) break;
      paged.push(next.id);
      after = { statusPosition: 1, dueOn: next.dueOn ?? "", createdAt: next.createdAt, id: next.id };
    }
    expect(paged).toEqual(codeUnitSorted);
  });

  it("lists tasks across projects by due date, then project, then the board's order", async () => {
    await db.exec(
      `INSERT INTO tasks (id, project_id, title, status, due_on, created_at, number) VALUES ('b0', 'prj_B', 'T', 'todo', '2027-01-01', '${sameTime}', 1)`,
    );
    const listed = await createD1TaskRepository(env).listByProjectIds(["prj_a", "prj_B"], {
      assigneeUserId: null,
      openOnly: true,
      limit: 20,
    });
    // "prj_B" < "prj_a" by code unit ("B" is 0x42, "a" 0x61).
    expect(listed.map((task) => task.id)).toEqual(["b0", ...codeUnitSorted]);
  });

  it("gives comments and changes of the same time newest first, ties by id descending, as the timeline merges them", async () => {
    await db.exec(`
      INSERT INTO task_comments (id, task_id, body, created_at) VALUES ${ids
        .map((id) => `('${id}', 'a', 'c', '${sameTime}')`)
        .join(", ")};
      INSERT INTO task_events (id, task_id, project_id, field, operation_id, occurred_at) VALUES ${ids
        .map((id) => `('${id}', 'a', 'prj_a', 'status', 'op', '2026-01-02T03:04:05.000Z')`)
        .join(", ")};
    `);
    const descending = [...codeUnitSorted].reverse();
    const comments = createD1TaskCollaborationRepository(env);
    expect((await comments.listComments("a", { limit: 10 })).map((comment) => comment.id)).toEqual(descending);
    const paged: string[] = [];
    let before = null;
    for (let page = 0; page < ids.length + 1; page += 1) {
      const [next] = await comments.listComments("a", { limit: 1, before });
      if (!next) break;
      paged.push(next.id);
      before = { createdAt: sameTime, id: next.id };
    }
    expect(paged).toEqual(descending);
    const events = await createD1TaskHistoryRepository(env).listTaskEvents("a", { limit: 10, before: null });
    expect(events.map((event) => event.id)).toEqual(descending);
  });

  it("runs a project's rules in the order they were made, ties by id", async () => {
    await db.exec(`
      INSERT INTO automation_rules (id, project_id, name, trigger_json, actions_json, created_at) VALUES ${ids
        .map(
          (id) =>
            `('${id}', 'prj_a', '${id}', '{"type":"task.created"}', '[{"type":"set_priority","priority":"high"}]', '${sameTime}')`,
        )
        .join(", ")};
    `);
    const rules = await createD1AutomationRepository(env).listRules("prj_a");
    expect(rules.map((rule) => rule.id)).toEqual(codeUnitSorted);
  });

  it("takes due recurrences in turns, each project's by next run, then id", async () => {
    const recurrence = (id: string, project: string) =>
      `('${id}', '${project}', '{"version":1,"freq":"daily","interval":1}', 'UTC', '2026-01-01', '2026-01-01T00:00:00.000Z', '${sameTime}', '${sameTime}')`;
    await db.exec(`
      INSERT INTO task_recurrences (id, project_id, rule_json, timezone, starts_on, next_run_at, created_at, updated_at)
      VALUES ${[...ids.map((id) => recurrence(id, "prj_a")), recurrence("z", "prj_B")].join(", ")};
    `);
    const due = await createRecurrenceRepository(env).listDue("2026-01-02T00:00:00.000Z", 3, 2);
    // Turn 1: each project's first (by next run, then id: "Ab" before "z"); turn 2: prj_a's second.
    expect(due.map((item) => item.id)).toEqual([codeUnitSorted[0], "z", codeUnitSorted[1]]);
  });
});
