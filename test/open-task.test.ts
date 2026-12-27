import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import { isOpenTask, isOpenTaskIn } from "../packages/core/src/domain/task";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1MemberRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/member-repository";
import { createD1TaskRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** One definition of an open task (core `isOpenTask`), kept by every query that lists or counts open tasks. */
describe("isOpenTask", () => {
  it("is open unless the status is done or archived; a status no longer defined is open", () => {
    expect(isOpenTask({ isDone: false, isArchived: false })).toBe(true);
    expect(isOpenTask({ isDone: true, isArchived: false })).toBe(false);
    expect(isOpenTask({ isDone: false, isArchived: true })).toBe(false);
    expect(isOpenTask({ isDone: true, isArchived: true })).toBe(false);
    expect(isOpenTask(null)).toBe(true);
    const statuses = [
      { id: "todo", isDone: false, isArchived: false },
      { id: "done", isDone: true, isArchived: false },
      { id: "archived", isDone: false, isArchived: true },
    ];
    expect(["todo", "done", "archived", "deleted"].map((status) => isOpenTaskIn({ status }, statuses))).toEqual([
      true,
      false,
      false,
      true,
    ]);
  });
});

describe.each(testDialects)("open tasks in the database on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    const me = await worker.fetch(
      new Request("http://pf.test/api/me", { headers: { "CF-Access-Authenticated-User-Email": "owner@example.com" } }),
      env,
    );
    if (me.status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('usr_t_dev', 'dev@example.com', 'Dev');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_t_dev', 'member');
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_o', 'ws_demo', 'Open', 'open');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_o', 'usr_t_dev', 'editor');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_o', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_o', 'Done', '#16a34a', 2, 1, 0),
        ('archived', 'prj_o', 'Archived', '#6b7280', 3, 0, 1);
      INSERT INTO tasks (id, project_id, title, status, assignee_user_id, due_on, number) VALUES
        ('t_todo', 'prj_o', 'Todo', 'todo', 'usr_t_dev', '2026-01-01', 1),
        ('t_done', 'prj_o', 'Done', 'done', 'usr_t_dev', '2026-01-01', 2),
        ('t_archived', 'prj_o', 'Archived', 'archived', 'usr_t_dev', '2026-01-01', 3),
        ('t_deleted', 'prj_o', 'Its status was deleted', 'deleted_status', 'usr_t_dev', '2026-01-02', 4);
    `);
  });

  it("lists open tasks across projects: archived and done left out, a deleted status kept", async () => {
    const tasks = createD1TaskRepository(env);
    const open = await tasks.listByProjectIds(["prj_o"], { assigneeUserId: "usr_t_dev", openOnly: true, limit: 10 });
    expect(open.map((task) => task.id)).toEqual(["t_todo", "t_deleted"]);
    const all = await tasks.listByProjectIds(["prj_o"], { assigneeUserId: "usr_t_dev", openOnly: false, limit: 10 });
    expect(all.map((task) => task.id).sort()).toEqual(["t_archived", "t_deleted", "t_done", "t_todo"]);
  });

  it("counts open and overdue tasks by project the same way", async () => {
    const figures = await createD1TaskRepository(env).figuresByProject(["prj_o"], "2026-01-05");
    expect(figures).toEqual([{ projectId: "prj_o", open: 2, overdue: 2 }]);
  });

  it("counts a member's open tasks the same way", async () => {
    const projects = await createD1MemberRepository(env).listMemberProjects("ws_demo", "usr_t_dev");
    expect(projects.find((project) => project.project_id === "prj_o")?.open_task_count).toBe(2);
  });
});
