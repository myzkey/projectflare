import { describe, expect, it } from "vitest";
import { statusChange } from "../apps/web/src/entities/task/model/status-change";
import type { Task, TaskStatusDefinition } from "../packages/admin/src/types";
import { progressAfterStatusChange } from "../packages/core/src/domain/task";

// One rule (core `progressAfterStatusChange`): into a done status completes a task, out of one reopens it.
const statuses = [
  { id: "todo", isDone: false },
  { id: "doing", isDone: false },
  { id: "done", isDone: true },
  { id: "shipped", isDone: true },
];

describe("progressAfterStatusChange", () => {
  it("completes a task moved into a done status", () => {
    expect(progressAfterStatusChange({ status: "todo", progress: 40 }, "done", statuses)).toBe(100);
    expect(progressAfterStatusChange({ status: "done", progress: 100 }, "shipped", statuses)).toBe(100);
  });

  it("reopens a completed task moved out of a done status, and leaves a partial one", () => {
    expect(progressAfterStatusChange({ status: "done", progress: 100 }, "todo", statuses)).toBe(0);
    expect(progressAfterStatusChange({ status: "done", progress: 80 }, "todo", statuses)).toBeNull();
  });

  it("leaves the progress between open statuses, for the same status and for an unknown one", () => {
    expect(progressAfterStatusChange({ status: "todo", progress: 100 }, "doing", statuses)).toBeNull();
    expect(progressAfterStatusChange({ status: "done", progress: 100 }, "done", statuses)).toBeNull();
    expect(progressAfterStatusChange({ status: "todo", progress: 30 }, "removed", statuses)).toBeNull();
    expect(progressAfterStatusChange({ status: "removed", progress: 100 }, "todo", statuses)).toBeNull();
  });
});

describe("the web app's status change", () => {
  const definitions = statuses.map(
    ({ id, isDone }) => ({ id, name: id, is_done: isDone ? 1 : 0, is_archived: 0 }) as TaskStatusDefinition,
  );
  const task = (status: string, progress: number) => ({ id: "t1", status, progress }) as Task;

  it("sends the progress core gives, and none when core leaves it", () => {
    expect(statusChange(task("todo", 40), "done", definitions)).toEqual({ status: "done", progress: 100 });
    expect(statusChange(task("done", 100), "todo", definitions)).toEqual({ status: "todo", progress: 0 });
    expect(statusChange(task("done", 80), "todo", definitions)).toEqual({ status: "todo" });
    expect(statusChange(task("todo", 40), "doing", definitions)).toEqual({ status: "doing" });
    expect(statusChange(task("done", 100), "done", definitions)).toEqual({ status: "done" });
  });
});
