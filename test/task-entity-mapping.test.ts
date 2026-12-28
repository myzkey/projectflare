import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationError } from "../packages/core/src/domain/errors";
import { createTask, type Task } from "../packages/core/src/domain/task";
import { parseCalendarDate } from "../packages/core/src/domain/values";
import {
  taskFromRow,
  taskPatchToRow,
  type TaskRow,
  taskToRow,
} from "../packages/cloudflare/src/infrastructure/database/repositories/task-mapper";
import {
  createD1TaskRepository,
  createTasksInOrder,
} from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { presentTask, presentTasks, withPresentedTask } from "../packages/cloudflare/src/presentation/task-presenter";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const day = (value: string) => parseCalendarDate(value, { field: "test" });

/** A task with every field the domain gives it a value for. */
function fullTask(id: string, overrides: Partial<Task> = {}): Task {
  return {
    ...createTask({
      id,
      projectId: "p1",
      title: "Ship the release",
      description: "All of it",
      status: "done",
      priority: "high",
      assigneeUserId: "u1",
      categoryId: "c1",
      milestoneId: "m1",
      tags: ["release", "qa"],
      startsOn: day("2026-06-01"),
      dueOn: day("2026-06-05"),
      progress: 40,
      source: "api",
      externalUrl: "https://example.com/1",
      githubIssueUrl: "https://github.com/o/r/issues/1",
      backlogIssueUrl: "https://backlog.example/1",
      now: "2026-06-01T09:30:00.000Z",
    }),
    completedAt: "2026-06-01T09:30:00.000Z",
    ...overrides,
  };
}

describe.each(testDialects)("the task mapper on %s", (dialect) => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('u1', 'u1@example.com', 'Uma');
      INSERT INTO workspaces (id, name) VALUES ('w1', 'W1');
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('p1', 'w1', 'P', 'p', 'PF');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'p1', 'Todo', '#64748b', 1, 0, 0), ('done', 'p1', 'Done', '#16a34a', 4, 1, 0);
      INSERT INTO task_categories (id, project_id, name, color) VALUES ('c1', 'p1', 'Platform', '#2563eb');
      INSERT INTO task_milestones (id, project_id, name, due_on) VALUES ('m1', 'p1', 'MVP', '2026-07-15');
    `);
  });

  it("writes a task's fields to its columns and reads the same task back, with what it points at", async () => {
    const tasks = createD1TaskRepository(db.env);
    const task = fullTask("t1");
    await expect(tasks.create(task)).resolves.toEqual({ ok: true });

    // The columns as the database keeps them: tags as JSON text, times as YYYY-MM-DD HH:MM:SS.
    const row = await db.get("SELECT * FROM tasks WHERE id = ?", "t1");
    expect(row).toMatchObject({
      project_id: "p1",
      assignee_user_id: "u1",
      starts_on: "2026-06-01",
      due_on: "2026-06-05",
      tags_json: '["release","qa"]',
      external_url: "https://example.com/1",
      created_at: "2026-06-01 09:30:00",
      completed_at: "2026-06-01T09:30:00.000Z",
    });

    const read = await tasks.findById("t1");
    expect(read).toEqual({
      ...task,
      createdAt: "2026-06-01 09:30:00",
      updatedAt: "2026-06-01 09:30:00",
      statusName: "Done",
      statusColor: "#16a34a",
      statusPosition: 4,
      statusIsDone: true,
      statusIsArchived: false,
      assigneeName: "Uma",
      categoryName: "Platform",
      categoryColor: "#2563eb",
      milestoneName: "MVP",
      milestoneDueOn: "2026-07-15",
      number: 1,
      version: 1,
      taskKey: "PF-1",
    });
    // Real booleans and numbers, whatever the database gives.
    expect(typeof read?.statusIsDone).toBe("boolean");
    expect(typeof read?.version).toBe("number");
  });

  it("reads null for what a task points at when it is gone, and no description in the lists", async () => {
    const tasks = createD1TaskRepository(db.env);
    await createTasksInOrder(db.env, [
      {
        task: fullTask("t2", { status: "gone", assigneeUserId: null, categoryId: null, milestoneId: null }),
        events: [],
      },
    ]);
    const read = await tasks.findById("t2");
    expect(read).toMatchObject({
      statusName: null,
      statusIsDone: null,
      statusIsArchived: null,
      assigneeName: null,
      categoryName: null,
      milestoneDueOn: null,
    });
    // The project's list does not read descriptions at all; the search gives their start.
    const [listed] = await tasks.listByProjectId("p1");
    expect(listed).toMatchObject({ id: "t2", description: null });
    expect(listed).not.toHaveProperty("descriptionExcerpt");
    const [found] = await tasks.search("p1", {
      query: null,
      status: null,
      assigneeUserId: null,
      dueBefore: null,
      after: null,
      limit: 10,
    });
    expect(found).toMatchObject({ id: "t2", description: null, descriptionExcerpt: "All of it" });
    const [across] = await tasks.listByProjectIds(["p1"], { assigneeUserId: null, openOnly: false, limit: 10 });
    expect(across?.description).toBeNull();
    expect(across).not.toHaveProperty("descriptionExcerpt");
  });

  it("writes only the patched fields of an update, and reads them back", async () => {
    const tasks = createD1TaskRepository(db.env);
    await tasks.create(fullTask("t3"));
    const written = await tasks.update(
      "t3",
      { tags: ["one"], dueOn: null, assigneeUserId: null, completedAt: null, updatedAt: "2026-06-02T10:00:00.000Z" },
      [],
      { version: 1 },
    );
    expect(written).toBe(true);
    const row = await db.get(
      "SELECT tags_json, due_on, starts_on, assignee_user_id, updated_at FROM tasks WHERE id = ?",
      "t3",
    );
    expect(row).toEqual({
      tags_json: '["one"]',
      due_on: null,
      starts_on: "2026-06-01",
      assignee_user_id: null,
      updated_at: "2026-06-02 10:00:00",
    });
    expect(await tasks.findById("t3")).toMatchObject({
      tags: ["one"],
      dueOn: null,
      startsOn: "2026-06-01",
      completedAt: null,
      version: 2,
    });
  });
});

describe("the task mapper's columns", () => {
  it("map a row to the entity and the entity back to the same columns", () => {
    const row: TaskRow = {
      id: "t1",
      project_id: "p1",
      title: "T",
      description: null,
      status: "todo",
      priority: "low",
      assignee_user_id: null,
      category_id: null,
      milestone_id: null,
      starts_on: null,
      due_on: "2026-06-05",
      progress: 0,
      parent_task_id: "t0",
      tags_json: "not json",
      source: "app",
      external_url: null,
      github_issue_url: null,
      backlog_issue_url: null,
      created_at: "2026-06-01T00:00:00.000Z",
      updated_at: "2026-06-01T00:00:00.000Z",
      completed_at: null,
      number: 3,
      version: 2,
      project_key: "PF",
      status_is_done: 0,
      status_is_archived: 1,
    };
    const task = taskFromRow(row);
    expect(task).toMatchObject({
      projectId: "p1",
      parentTaskId: "t0",
      dueOn: "2026-06-05",
      // Tags that cannot be read are none.
      tags: [],
      statusIsDone: false,
      statusIsArchived: true,
      taskKey: "PF-3",
    });
    // Not read (no join): left out, not null.
    expect(task.statusName).toBeUndefined();
    expect(task).not.toHaveProperty("descriptionExcerpt");
    const { number: _number, ...columns } = row;
    expect(taskToRow(task)).toEqual({
      ...Object.fromEntries(
        Object.entries(columns).filter(([key]) => !key.startsWith("status_") && key !== "project_key"),
      ),
      tags_json: "[]",
      version: undefined,
      created_at: "2026-06-01 00:00:00",
      updated_at: "2026-06-01 00:00:00",
    });
  });

  it("map only the fields a patch gives", () => {
    expect(taskPatchToRow({ title: "New", updatedAt: "2026-06-02T00:00:00.000Z" })).toEqual({
      title: "New",
      updated_at: "2026-06-02 00:00:00",
    });
  });
});

describe("the task presenter", () => {
  it("shows a task as the JSON clients read: snake_case keys, a status's flags as 0/1", () => {
    const task: Task = {
      ...fullTask("t1"),
      statusName: "Done",
      statusColor: "#16a34a",
      statusPosition: 4,
      statusIsDone: true,
      statusIsArchived: false,
      assigneeName: "Uma",
      categoryName: null,
      categoryColor: null,
      milestoneName: "MVP",
      milestoneDueOn: day("2026-07-15"),
      number: 1,
      version: 1,
      taskKey: "PF-1",
    };
    expect(presentTask(task)).toEqual({
      id: "t1",
      project_id: "p1",
      title: "Ship the release",
      description: "All of it",
      status: "done",
      status_name: "Done",
      status_color: "#16a34a",
      status_position: 4,
      status_is_done: 1,
      status_is_archived: 0,
      priority: "high",
      assignee_user_id: "u1",
      assignee_name: "Uma",
      parent_task_id: null,
      category_id: "c1",
      category_name: null,
      category_color: null,
      milestone_id: "m1",
      milestone_name: "MVP",
      milestone_due_on: "2026-07-15",
      tags: ["release", "qa"],
      starts_on: "2026-06-01",
      due_on: "2026-06-05",
      progress: 40,
      source: "api",
      external_url: "https://example.com/1",
      github_issue_url: "https://github.com/o/r/issues/1",
      backlog_issue_url: "https://backlog.example/1",
      created_at: "2026-06-01T09:30:00.000Z",
      updated_at: "2026-06-01T09:30:00.000Z",
      completed_at: "2026-06-01T09:30:00.000Z",
      number: 1,
      version: 1,
      task_key: "PF-1",
    });
  });

  it("leaves out what the task does not carry, and keeps null where it is null", () => {
    const json = presentTask({ ...fullTask("t1"), statusIsDone: null, descriptionExcerpt: null });
    expect(json.status_is_done).toBeNull();
    expect(json.description_excerpt).toBeNull();
    expect(Object.keys(json)).not.toContain("status_name");
    expect(Object.keys(json)).not.toContain("task_key");
    expect(presentTasks([fullTask("a"), fullTask("b")]).map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("shows the task a version conflict carries as JSON, and leaves other errors alone", () => {
    const conflict = new ApplicationError("task_version_conflict", 409, { currentVersion: 2, task: fullTask("t1") });
    const shown = withPresentedTask(conflict) as ApplicationError;
    expect(shown).toBeInstanceOf(ApplicationError);
    expect(shown).toMatchObject({ code: "task_version_conflict", status: 409, details: { currentVersion: 2 } });
    expect(shown.details?.task).toMatchObject({ id: "t1", project_id: "p1", due_on: "2026-06-05" });
    const other = new ApplicationError("task_not_found", 404);
    expect(withPresentedTask(other)).toBe(other);
    const plain = new Error("x");
    expect(withPresentedTask(plain)).toBe(plain);
  });
});
