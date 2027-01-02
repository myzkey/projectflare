import { describe, expect, it } from "vitest";
import type { Task } from "@/shared/api";
import {
  assigneeChoices,
  categoryChoices,
  milestoneChoices,
} from "../apps/web/src/features/filter-tasks/model/task-view";

const task = (fields: Partial<Task>) => fields as Task;
const tasks = [
  task({ assignee_user_id: "usr_2", assignee_name: "Mika", milestone_id: "mil_1", milestone_name: "Beta" }),
  task({ assignee_user_id: "usr_1", assignee_name: "Aki", category_id: "cat_1", category_name: "Bug" }),
  task({ assignee_user_id: "usr_2", assignee_name: "Mika" }),
];
const people = { all: "Anyone", me: "Me", none: "Unassigned" };
const either = { all: "All", none: "None" };

describe("the choices of the task filters", () => {
  it("offer the fixed choices, then each person the tasks are assigned to once, by name", () => {
    expect(assigneeChoices(tasks, "all", people)).toEqual([
      { value: "all", label: "Anyone" },
      { value: "me", label: "Me" },
      { value: "none", label: "Unassigned" },
      { value: "usr_1", label: "Aki", named: true },
      { value: "usr_2", label: "Mika", named: true },
    ]);
  });

  it("keep a choice from a link that no task here has any more", () => {
    expect(assigneeChoices(tasks, "usr_9", people).at(-1)).toEqual({ value: "usr_9", label: "usr_9" });
    expect(categoryChoices([], "cat_9", either)).toEqual([
      { value: "all", label: "All" },
      { value: "none", label: "None" },
      { value: "cat_9", label: "cat_9" },
    ]);
  });

  it("leave a filter out where the tasks have nothing to choose and nothing is chosen", () => {
    expect(milestoneChoices([], "all", either)).toBeNull();
    expect(categoryChoices([], "all", either)).toBeNull();
    expect(milestoneChoices(tasks, "all", either)).toEqual([
      { value: "all", label: "All" },
      { value: "none", label: "None" },
      { value: "mil_1", label: "Beta", named: true },
    ]);
  });
});
