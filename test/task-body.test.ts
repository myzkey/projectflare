import { describe, expect, it } from "vitest";
import { taskBodyOf } from "../apps/web/src/entities/task/model/task-body";

describe("a task change as the API takes it", () => {
  it("sends the task's fields by their camelCase names, a null as a null", () => {
    expect(
      taskBodyOf({
        status: "done",
        progress: 100,
        starts_on: "2026-01-01",
        due_on: null,
        assignee_user_id: "usr_1",
        category_id: null,
        parent_task_id: "tsk_p",
      }),
    ).toEqual({
      status: "done",
      progress: 100,
      startsOn: "2026-01-01",
      dueOn: null,
      assigneeUserId: "usr_1",
      categoryId: null,
      parentTaskId: "tsk_p",
    });
  });

  it("leaves out what only shows the change at once, and what the change left out", () => {
    const body = taskBodyOf({
      assignee_user_id: null,
      assignee_name: null,
      category_name: "Bug",
      category_color: "#f00",
    });
    expect(body).toEqual({ assigneeUserId: null });
    expect(Object.hasOwn(taskBodyOf({ priority: "high" }), "dueOn")).toBe(false);
  });
});
