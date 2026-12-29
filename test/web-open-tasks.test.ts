import { describe, expect, it } from "vitest";
import { isOpenTask } from "../apps/web/src/entities/task/model/open-task";
import { countTasks, createTaskClassifier } from "../apps/web/src/entities/task/model/task-filters";
import { memberLoad } from "../apps/web/src/pages/overview/model/overview-figures";
import type { Task, TaskStatusDefinition } from "../packages/admin/src/types";

// The web app counts open, overdue and at-risk tasks by core's one definition (`isOpenTask`): a task is open when
// its status is neither done nor archived, and a task whose status the project deleted is open.
const status = (id: string, is_done = 0, is_archived = 0) =>
  ({ id, name: id, is_done, is_archived }) as TaskStatusDefinition;
const statuses = [status("todo"), status("done", 1), status("archived", 0, 1)];
const task = (id: string, fields: Partial<Task> = {}) =>
  ({ id, status: "todo", due_on: null, assignee_user_id: null, assignee_name: null, ...fields }) as Task;

describe("open tasks in the web app", () => {
  it("reads the status flags joined onto a task", () => {
    expect(isOpenTask({ status_is_done: 0, status_is_archived: 0 })).toBe(true);
    expect(isOpenTask({ status_is_done: 1, status_is_archived: 0 })).toBe(false);
    expect(isOpenTask({ status_is_done: 0, status_is_archived: 1 })).toBe(false);
    // The project deleted the status: the join finds none, and the task is open.
    expect(isOpenTask({ status_is_done: null, status_is_archived: null })).toBe(true);
    expect(isOpenTask({})).toBe(true);
  });

  it("classifies a project's tasks the same way: archived is neither open nor overdue, a deleted status is open", () => {
    const { matches, dueState } = createTaskClassifier(statuses, new Date(2026, 11, 22));
    const tasks = [
      task("late", { due_on: "2026-12-01" }),
      task("done", { status: "done", due_on: "2026-12-01" }),
      task("archived", { status: "archived", due_on: "2026-12-01" }),
      task("deleted", { status: "gone", due_on: "2026-12-01" }),
    ];
    expect(tasks.filter(matches.open).map((item) => item.id)).toEqual(["late", "deleted"]);
    expect(tasks.filter(matches.overdue).map((item) => item.id)).toEqual(["late", "deleted"]);
    expect(dueState(tasks[2] as Task)).toBe("normal");
    expect(countTasks(tasks, matches)).toMatchObject({ all: 4, open: 2, overdue: 2, done: 1 });
  });

  it("leaves archived tasks out of a member's open and overdue load", () => {
    const { matches } = createTaskClassifier(statuses, new Date(2026, 11, 22));
    const load = memberLoad(
      [
        task("a", { assignee_user_id: "u1", due_on: "2026-12-01" }),
        task("b", { assignee_user_id: "u1", status: "archived", due_on: "2026-12-01" }),
        task("c", { assignee_user_id: "u1", status: "done", due_on: "2026-12-01" }),
        task("d", { assignee_user_id: "u1", status: "gone" }),
      ],
      matches.open,
      matches.overdue,
    );
    expect(load).toMatchObject([{ userId: "u1", open: 2, overdue: 1, share: 100 }]);
  });

  it("filters review by the status's flag only, never by its name", () => {
    const flagged = (id: string, name: string, is_review: number) =>
      ({ id, name, is_done: 0, is_archived: 0, is_review }) as TaskStatusDefinition;
    const { matches } = createTaskClassifier(
      [
        // The project's review status, renamed: still the review filter's.
        flagged("review", "Prüfung", 1),
        flagged("st_notes", "Review notes", 0),
        flagged("st_qa", "QA", 1),
      ],
      new Date(2026, 11, 22),
    );
    const tasks = [
      task("renamed", { status: "review" }),
      task("notes", { status: "st_notes" }),
      task("qa", { status: "st_qa" }),
    ];
    expect(tasks.filter(matches.review).map((one) => one.id)).toEqual(["renamed", "qa"]);
  });
});
