import { describe, expect, it } from "vitest";
import { initialTaskValues } from "../apps/web/src/features/edit-task/model/initial-values";
import type { Task } from "../apps/web/src/shared/api";

const task = {
  id: "tsk_1",
  project_id: "prj_1",
  title: "Write docs",
  description: "Explain setup",
  status: "in_progress",
  priority: "high",
  assignee_user_id: "usr_1",
  assignee_name: "Ada",
  parent_task_id: "tsk_0",
  category_id: "cat_1",
  category_name: "Docs",
  milestone_id: "ms_1",
  milestone_name: "MVP",
  tags: ["docs", "setup"],
  starts_on: "2026-12-01",
  due_on: "2026-12-10T00:00:00Z",
  progress: 60,
} as unknown as Task;

describe("task form initial values", () => {
  it("starts an edit with the task's own values", () => {
    const values = initialTaskValues({ task, firstStatus: "todo" });
    expect(values).toMatchObject({ title: "Write docs", status: "in_progress", progress: 60, dueOn: "2026-12-10" });
  });

  it("copies a task's content but not its state", () => {
    const values = initialTaskValues({ source: task, firstStatus: "todo", copySuffix: " (copy)" });
    expect(values).toMatchObject({
      title: "Write docs (copy)",
      description: "Explain setup",
      priority: "high",
      assigneeUserId: "usr_1",
      categoryName: "Docs",
      milestoneName: "MVP",
      parentTaskId: "tsk_0",
      tags: "docs, setup",
      startsOn: "2026-12-01",
      status: "todo",
      progress: 0,
    });
  });

  it("starts a new task in the column's status and under the parent it was opened for", () => {
    expect(initialTaskValues({ firstStatus: "todo", status: "done", parentTaskId: "tsk_9" })).toMatchObject({
      title: "",
      status: "done",
      priority: "medium",
      parentTaskId: "tsk_9",
    });
    expect(initialTaskValues({ firstStatus: "todo" }).status).toBe("todo");
  });
});

describe("what an edit sends", () => {
  it("sends only the fields changed since the form opened", async () => {
    const { changedTaskFields } = await import("../apps/web/src/features/edit-task/model/read-task-form");
    const opened = initialTaskValues({ task });
    const submitted = {
      title: opened.title,
      description: opened.description,
      status: opened.status,
      priority: "urgent",
      assigneeUserId: opened.assigneeUserId || null,
      categoryName: opened.categoryName,
      milestoneName: opened.milestoneName,
      parentTaskId: opened.parentTaskId,
      tags: opened.tags,
      startsOn: opened.startsOn || null,
      dueOn: null,
      progress: opened.progress,
    };
    // The priority was changed and the due date cleared; the rest, which someone else may have changed meanwhile, is left out.
    expect(changedTaskFields(submitted, opened)).toEqual({
      priority: "urgent",
      ...(opened.dueOn ? { dueOn: null } : {}),
    });
    expect(changedTaskFields({ ...submitted, priority: opened.priority, dueOn: opened.dueOn || null }, opened)).toEqual(
      {},
    );
  });
});
