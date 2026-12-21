import { describe, expect, it } from "vitest";
import { groupTasksByDue } from "../apps/web/src/entities/task/model/due-groups";
import type { Task } from "../packages/admin/src/types";

const task = (id: string, due_on: string | null, done = false) =>
  ({ id, due_on, status_is_done: done ? 1 : 0 }) as unknown as Task;

describe("my tasks by due date", () => {
  it("sorts tasks of any project into overdue, today, the next 7 days, later, no date and done", () => {
    const now = new Date(2026, 11, 22, 15, 0);
    const groups = groupTasksByDue(
      [
        task("late", "2026-12-21"),
        task("today", "2026-12-22"),
        task("soon", "2026-12-29"),
        task("later", "2026-12-30"),
        task("undated", null),
        task("finished", "2026-12-01", true),
      ],
      now,
    );
    expect(groups.map(({ group, tasks }) => [group, tasks.map((item) => item.id)])).toEqual([
      ["overdue", ["late"]],
      ["today", ["today"]],
      ["week", ["soon"]],
      ["later", ["later"]],
      ["noDate", ["undated"]],
      ["done", ["finished"]],
    ]);
  });

  it("leaves out empty groups and keeps the tasks' order", () => {
    const groups = groupTasksByDue([task("b", "2027-02-01"), task("a", "2027-03-01")], new Date(2026, 11, 22));
    expect(groups).toHaveLength(1);
    expect(groups[0]?.tasks.map((item) => item.id)).toEqual(["b", "a"]);
  });
});
