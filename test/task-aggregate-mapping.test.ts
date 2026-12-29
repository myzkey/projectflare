import { beforeEach, describe, expect, it } from "vitest";
import type { OverdueTask } from "../packages/core/src/domain/automation";
import { defaultTaskStatuses, type TaskStatusDefinition } from "../packages/core/src/domain/task";
import type { TaskComment, TaskDependency } from "../packages/core/src/domain/task-collaboration";
import type { Name, Position } from "../packages/core/src/domain/values";
import { createD1AutomationRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/automation-repository";
import { createD1InboxRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/inbox-repository";
import { overdueTaskFromRow } from "../packages/cloudflare/src/infrastructure/database/repositories/overdue-task-mapper";
import { createD1TaskCollaborationRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-collaboration-repository";
import {
  taskCommentFromRow,
  taskDependencyFromRow,
} from "../packages/cloudflare/src/infrastructure/database/repositories/task-collaboration-mapper";
import { createD1TaskHistoryRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-history-repository";
import { createD1TaskRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import {
  metricsStatusFromRow,
  taskStatusFromRow,
} from "../packages/cloudflare/src/infrastructure/database/repositories/task-status-mapper";
import {
  presentTaskComment,
  presentTaskComments,
  presentTaskDependencies,
  presentTaskTimeline,
} from "../packages/cloudflare/src/presentation/task-collaboration-presenter";
import { presentTaskStatus, presentTaskStatuses } from "../packages/cloudflare/src/presentation/task-presenter";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const now = "2026-06-01T09:30:00.000Z";

const status = (overrides: Partial<TaskStatusDefinition> = {}): TaskStatusDefinition => ({
  id: "st_review",
  projectId: "p1",
  name: "Review",
  color: "#d97706",
  position: 3,
  isDone: false,
  isArchived: true,
  isReview: true,
  createdAt: now,
  updatedAt: now,
  ...overrides,
});

describe.each(testDialects)("the task aggregate's mappers on %s", (dialect) => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('u1', 'u1@example.com', 'Uma');
      INSERT INTO workspaces (id, name) VALUES ('w1', 'W1');
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('p1', 'w1', 'P', 'p', 'PF');
      INSERT INTO tasks (id, project_id, title, status, assignee_user_id, due_on, updated_at) VALUES
        ('t1', 'p1', 'Spec', 'todo', 'u1', '2026-05-01', '2026-05-02 00:00:00'),
        ('t2', 'p1', 'Build', 'todo', NULL, NULL, '2026-05-02 00:00:00');
    `);
  });

  it("creates a status only while the project has fewer than the limit it is given, counting in the write", async () => {
    const tasks = createD1TaskRepository(db.env);
    const count = async () =>
      Number((await db.get("SELECT COUNT(*) AS n FROM task_statuses WHERE project_id = 'p1'"))?.n);
    const max = (await count()) + 1;
    const results = await Promise.all(
      ["a", "b", "c"].map((id) => tasks.createStatus(status({ id: `st_${id}`, name: `S ${id}` as Name }), max)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await count()).toBe(max);
  });

  it("writes a status's fields to its columns (flags as 0/1) and reads the same status back", async () => {
    const tasks = createD1TaskRepository(db.env);
    await tasks.createStatus(status(), 50);
    expect(await db.get("SELECT * FROM task_statuses WHERE id = 'st_review'")).toMatchObject({
      project_id: "p1",
      is_done: 0,
      is_archived: 1,
      is_review: 1,
      created_at: "2026-06-01 09:30:00",
    });
    const read = (await tasks.listStatuses("p1")).find((one) => one.id === "st_review");
    expect(read).toEqual(status({ createdAt: "2026-06-01 09:30:00", updatedAt: "2026-06-01 09:30:00" }));
    expect(typeof read?.isDone).toBe("boolean");
    expect(typeof read?.position).toBe("number");

    await tasks.updateStatus("p1", "st_review", {
      name: "Checked" as Name,
      color: "#16a34a",
      position: 4 as Position,
      isDone: true,
      isArchived: false,
      isReview: false,
      updatedAt: "2026-06-02T00:00:00.000Z",
    });
    expect(
      await db.get(
        "SELECT name, position, is_done, is_archived, is_review, updated_at FROM task_statuses WHERE id = 'st_review'",
      ),
    ).toEqual({
      name: "Checked",
      position: 4,
      is_done: 1,
      is_archived: 0,
      is_review: 0,
      updated_at: "2026-06-02 00:00:00",
    });
    expect((await tasks.listStatuses("p1")).find((one) => one.id === "st_review")).toMatchObject({
      isDone: true,
      isArchived: false,
      isReview: false,
      position: 4,
    });
    // The metrics read the same flag.
    expect(await createD1TaskHistoryRepository(db.env).listStatuses("p1")).toContainEqual({
      id: "st_review",
      position: 4,
      isDone: true,
    });
  });

  it("writes a comment and a dependency to their columns and reads them back, with what is joined", async () => {
    const collaboration = createD1TaskCollaborationRepository(db.env);
    const comment: TaskComment = {
      id: "c1",
      taskId: "t1",
      authorUserId: "u1",
      authorName: "Uma",
      body: "Looks good",
      createdAt: now,
      updatedAt: now,
    };
    await collaboration.createComment(comment);
    expect(await db.get("SELECT task_id, author_user_id, created_at FROM task_comments")).toEqual({
      task_id: "t1",
      author_user_id: "u1",
      created_at: "2026-06-01 09:30:00",
    });
    const stored = { ...comment, createdAt: "2026-06-01 09:30:00", updatedAt: "2026-06-01 09:30:00", reactions: [] };
    expect(await collaboration.findComment("c1")).toEqual({ ...stored, externalId: null });
    expect(await collaboration.listComments("t1", { limit: 10 })).toEqual([{ ...stored, externalId: null }]);

    const dependency: TaskDependency = { taskId: "t2", dependsOnTaskId: "t1", createdAt: now };
    await collaboration.createDependency(dependency);
    expect(await db.get("SELECT task_id, depends_on_task_id FROM task_dependencies")).toEqual({
      task_id: "t2",
      depends_on_task_id: "t1",
    });
    const read = [{ ...dependency, taskTitle: "Build", dependsOnTitle: "Spec", createdAt: "2026-06-01 09:30:00" }];
    expect(await collaboration.listTaskDependencies("t2")).toEqual(read);
    expect(await collaboration.listProjectDependencies("p1")).toEqual(read);
    expect(await collaboration.findTaskNotificationTarget("t1")).toEqual({ projectId: "p1", title: "Spec" });
    expect(await collaboration.findTaskNotificationTarget("missing")).toBeNull();
  });

  it("reads overdue tasks as OverdueTask and records them by their columns", async () => {
    await db.exec(`
      INSERT INTO automation_rules (id, project_id, name, enabled, trigger_json, conditions_json, actions_json)
      VALUES ('r1', 'p1', 'Late', 1, '{"type":"task.overdue"}', '[]', '[]');
    `);
    const automation = createD1AutomationRepository(db.env);
    const listed = await automation.listOverdueTasks({ today: "2026-06-01", perPass: 10, perProject: 10 });
    const expected: OverdueTask = { id: "t1", projectId: "p1", dueOn: "2026-05-01", updatedAt: "2026-05-02 00:00:00" };
    expect(listed).toEqual([expected]);
    await automation.markOverdueChecked(listed, now);
    expect(await db.get("SELECT task_id, due_on, task_updated_at FROM automation_overdue_checks")).toEqual({
      task_id: "t1",
      due_on: "2026-05-01",
      task_updated_at: "2026-05-02 00:00:00",
    });
    expect(await automation.listOverdueTasks({ today: "2026-06-01", perPass: 10, perProject: 10 })).toEqual([]);
  });

  it("reads the inbox's task context with the domain's names", async () => {
    expect(await createD1InboxRepository(db.env).findTask("t1")).toEqual({
      taskId: "t1",
      projectId: "p1",
      workspaceId: "w1",
      assigneeUserId: "u1",
    });
  });
});

describe("the task aggregate's row mappers", () => {
  it("read flags and numbers as booleans and numbers, whatever the database gives", () => {
    const row = {
      id: "s",
      project_id: "p",
      name: "S",
      color: "#000000",
      position: "2",
      is_done: "1",
      is_archived: 0,
      is_review: "1",
      created_at: now,
      updated_at: now,
    };
    expect(taskStatusFromRow(row)).toMatchObject({ position: 2, isDone: true, isArchived: false, isReview: true });
    expect(metricsStatusFromRow({ id: "s", position: 1, is_done: true })).toEqual({
      id: "s",
      position: 1,
      isDone: true,
    });
  });

  it("leave out what a read did not select", () => {
    expect(
      taskCommentFromRow({ id: "c", task_id: "t", author_user_id: null, body: "b", created_at: now, updated_at: now }),
    ).toEqual({ id: "c", taskId: "t", authorUserId: null, body: "b", createdAt: now, updatedAt: now });
    expect(taskDependencyFromRow({ task_id: "a", depends_on_task_id: "b", created_at: now })).toEqual({
      taskId: "a",
      dependsOnTaskId: "b",
      createdAt: now,
    });
    expect(overdueTaskFromRow({ id: "t", project_id: "p", due_on: "2026-01-01", updated_at: now })).toEqual({
      id: "t",
      projectId: "p",
      dueOn: "2026-01-01",
      updatedAt: now,
    });
  });
});

describe("the task aggregate's presenters", () => {
  it("show a status as clients have always read it: snake_case keys, flags as 0/1", () => {
    expect(presentTaskStatus(status())).toEqual({
      id: "st_review",
      project_id: "p1",
      name: "Review",
      color: "#d97706",
      position: 3,
      is_done: 0,
      is_archived: 1,
      is_review: 1,
      created_at: now,
      updated_at: now,
    });
    const shown = presentTaskStatuses(defaultTaskStatuses().map((one) => status(one)));
    expect(shown.map((one) => one.is_done)).toEqual([0, 0, 0, 1, 0]);
    // A new project's Review status is the one tasks wait for review in.
    expect(shown.map((one) => one.is_review)).toEqual([0, 0, 1, 0, 0]);
  });

  it("show comments and dependencies with today's keys, leaving out what was not read", () => {
    const comment: TaskComment = {
      id: "c1",
      taskId: "t1",
      authorUserId: "u1",
      authorName: "Uma",
      body: "Hi",
      createdAt: now,
      updatedAt: now,
    };
    expect(presentTaskComment(comment)).toEqual({
      id: "c1",
      task_id: "t1",
      author_user_id: "u1",
      author_name: "Uma",
      body: "Hi",
      created_at: now,
      updated_at: now,
    });
    expect(presentTaskComments([{ ...comment, externalId: null }])[0]).toHaveProperty("external_id", null);
    expect(
      presentTaskDependencies([
        { taskId: "t2", dependsOnTaskId: "t1", createdAt: now },
        { taskId: "t2", dependsOnTaskId: "t1", taskTitle: "Build", dependsOnTitle: "Spec", createdAt: now },
      ]),
    ).toEqual([
      { task_id: "t2", depends_on_task_id: "t1", created_at: now },
      { task_id: "t2", depends_on_task_id: "t1", task_title: "Build", depends_on_title: "Spec", created_at: now },
    ]);
    const event = { id: "e1" } as never;
    expect(
      presentTaskTimeline([
        { kind: "comment", at: now, comment },
        { kind: "event", at: now, event },
      ]),
    ).toEqual([
      { kind: "comment", at: now, comment: presentTaskComment(comment) },
      { kind: "event", at: now, event },
    ]);
  });
});
