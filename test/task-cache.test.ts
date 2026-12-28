import { describe, expect, it, vi } from "vitest";
import {
  applySavedTasks,
  compareListedTasks,
  listedTask,
  taskKeys,
  withSavedRelatives,
  withSavedTasks,
  withSavedWorkspaceTasks,
} from "../apps/web/src/entities/task/api/task-cache";
import { createQueryClient } from "../apps/web/src/shared/api/query-client";
import type { Task, TaskRelatives } from "@/shared/api";

const task = (id: string, fields: Partial<Task> = {}): Task =>
  ({
    id,
    project_id: "prj_1",
    title: id,
    description: null,
    status: "todo",
    status_position: 0,
    priority: "medium",
    assignee_user_id: null,
    parent_task_id: null,
    category_id: null,
    milestone_id: null,
    tags: [],
    starts_on: null,
    due_on: null,
    progress: 0,
    source: null,
    created_at: "2026-12-01T00:00:00Z",
    version: 1,
    ...fields,
  }) as Task;

describe("listedTask", () => {
  it("leaves the description out, not even its start, as the list does", () => {
    const listed = listedTask(task("a", { description: "x".repeat(300), version: 2 }), task("a"));
    expect(listed.description).toBeNull();
    expect(listed).not.toHaveProperty("description_excerpt");
    expect(listed.version).toBe(2);
  });

  it("keeps what an answer leaves out (the demo echoes only the change)", () => {
    const held = task("a", { title: "Held", tags: ["kept"] });
    const listed = listedTask({ id: "a", status: "done", progress: 100 }, held);
    expect(listed).toMatchObject({ title: "Held", status: "done", progress: 100, tags: ["kept"] });
  });

  it("does not put an older version back over a newer one", () => {
    const held = task("a", { title: "Newer", version: 3 });
    expect(listedTask(task("a", { title: "Older", version: 2 }), held)).toBe(held);
  });
});

describe("withSavedTasks", () => {
  const list = [
    task("b", { status_position: 0, due_on: "2026-12-10" }),
    task("a", { status_position: 0 }),
    task("c", { status: "doing", status_position: 1 }),
  ];

  it("replaces a task and moves it where the list's order puts it now", () => {
    const next = withSavedTasks(list, [task("a", { status: "doing", status_position: 1, version: 2 })]);
    expect(next?.map((item) => item.id)).toEqual(["b", "a", "c"]);
    expect(next?.find((item) => item.id === "a")?.status).toBe("doing");
    // The others are the same objects: nothing else re-renders.
    expect(next?.[0]).toBe(list[0]);
  });

  it("adds a new task in order only when it was made", () => {
    const made = task("d", { status_position: 0, due_on: "2026-12-05" });
    expect(withSavedTasks(list, [made])?.map((item) => item.id)).toEqual(["b", "a", "c"]);
    expect(withSavedTasks(list, [made], true)?.map((item) => item.id)).toEqual(["d", "b", "a", "c"]);
  });

  it("leaves a list that is not loaded alone", () => {
    expect(withSavedTasks(undefined, [task("a")], true)).toBeUndefined();
  });

  it("orders as the server: status place, due date (none last), when made, id", () => {
    const sorted = [
      task("z", { status_position: null, created_at: "2026-01-01" }),
      task("y", { status_position: 0, due_on: null }),
      task("x", { status_position: 0, due_on: "2026-12-31" }),
      task("w", { status_position: 0, due_on: "2026-12-31", created_at: "2026-11-01T00:00:00Z" }),
    ].sort(compareListedTasks);
    expect(sorted.map((item) => item.id)).toEqual(["w", "x", "y", "z"]);
  });
});

describe("withSavedWorkspaceTasks", () => {
  it("replaces the saved tasks a list across projects has, and leaves counts alone", () => {
    const data = { tasks: [task("a"), task("b")], truncated: false };
    const next = withSavedWorkspaceTasks(data, [task("a", { title: "Renamed", version: 2 })]);
    expect(next.tasks.map((item) => item.title)).toEqual(["Renamed", "b"]);
    expect(next.tasks[1]).toBe(data.tasks[1]);
    const figures = [{ projectId: "prj_1", open: 2, overdue: 0 }];
    expect(withSavedWorkspaceTasks(figures, [task("a")])).toBe(figures);
    expect(withSavedWorkspaceTasks(data, [task("other")])).toBe(data);
  });
});

describe("applySavedTasks", () => {
  const keys = {
    list: taskKeys.list("prj_1"),
    detail: taskKeys.detail("prj_1", "a"),
    timeline: [...taskKeys.timeline("prj_1", "a"), 20],
    dependencies: taskKeys.dependencies("prj_1"),
    statuses: taskKeys.statuses("prj_1"),
    metrics: ["projects", "prj_1", "metrics", 30],
    milestones: ["projects", "prj_1", "milestones"],
    categories: ["projects", "prj_1", "categories"],
    myTasks: ["workspace-tasks", "ws_1", "me", "open", null],
    figures: ["workspace-tasks", "ws_1", "figures", "2026-12-28"],
  };

  function arrange() {
    const queryClient = createQueryClient(new EventTarget());
    queryClient.setQueryData(keys.list, [task("a"), task("b")]);
    queryClient.setQueryData(keys.detail, task("a", { description: "Whole" }));
    queryClient.setQueryData(keys.myTasks, { tasks: [task("a")], truncated: false });
    queryClient.setQueryData(keys.figures, [{ projectId: "prj_1", open: 2, overdue: 0 }]);
    for (const key of [
      keys.timeline,
      keys.dependencies,
      keys.statuses,
      keys.metrics,
      keys.milestones,
      keys.categories,
    ]) {
      queryClient.setQueryData(key, []);
    }
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const invalidated = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated ?? false;
    /** How the lists across projects (the sidebar's counts, "my open tasks") were invalidated: read now or later. */
    const workspaceRefetch = () =>
      invalidate.mock.calls.find(([filters]) => filters?.queryKey?.[0] === "workspace-tasks")?.[0]?.refetchType;
    return { queryClient, invalidated, workspaceRefetch };
  }

  it("takes a changed task in without reading the project's list again", () => {
    const { queryClient, invalidated, workspaceRefetch } = arrange();
    const saved = task("a", { priority: "high", description: "Whole", version: 2 });
    applySavedTasks(queryClient, "prj_1", [saved], { fields: { priority: "high" } });

    expect(queryClient.getQueryData<Task[]>(keys.list)?.[0]).toMatchObject({ priority: "high", description: null });
    expect(queryClient.getQueryData<Task>(keys.detail)).toMatchObject({ priority: "high", description: "Whole" });
    expect(queryClient.getQueryData<{ tasks: Task[] }>(keys.myTasks)?.tasks[0]?.priority).toBe("high");
    expect(invalidated(keys.list)).toBe(false);
    expect(invalidated(keys.detail)).toBe(false);
    expect(invalidated(keys.statuses)).toBe(false);
    expect(invalidated(keys.dependencies)).toBe(false);
    // Its history changed; totals are read again when next shown.
    expect(invalidated(keys.timeline)).toBe(true);
    expect(invalidated(keys.metrics)).toBe(true);
    expect(invalidated(keys.milestones)).toBe(true);
    // A priority moves no task in or out of the sidebar's counts: not read now.
    expect(invalidated(keys.figures)).toBe(true);
    expect(workspaceRefetch()).toBe("none");
  });

  it("reads the sidebar's counts again when a status changes; a new title needs no new dependencies", () => {
    const { queryClient, invalidated, workspaceRefetch } = arrange();
    applySavedTasks(queryClient, "prj_1", [task("a", { status: "done", version: 2 })], { fields: { status: "done" } });
    expect(workspaceRefetch()).toBe("active");
    expect(invalidated(keys.dependencies)).toBe(false);
    // The dependencies carry no titles: the app shows them from the list, which took the new one in.
    applySavedTasks(queryClient, "prj_1", [task("a", { title: "Renamed", version: 3 })], {
      fields: { title: "Renamed" },
    });
    expect(invalidated(keys.dependencies)).toBe(false);
    expect(queryClient.getQueryData<Task[]>(keys.list)?.[0]?.title).toBe("Renamed");
  });

  it("adds a new task to the list and its own read, and reads the categories a name may have made", () => {
    const { queryClient, invalidated, workspaceRefetch } = arrange();
    const made = task("n", { title: "New", description: "Body", task_key: "ONE-9", status_position: 0 });
    applySavedTasks(queryClient, "prj_1", [made], {
      fields: { title: "New", categoryName: "Design", milestoneName: "" },
      created: true,
    });
    expect(queryClient.getQueryData<Task[]>(keys.list)?.map((item) => item.id)).toEqual(["a", "b", "n"]);
    expect(queryClient.getQueryData<Task>(taskKeys.detail("prj_1", "n"))?.description).toBe("Body");
    expect(invalidated(keys.categories)).toBe(true);
    expect(invalidated(keys.timeline)).toBe(false);
    expect(workspaceRefetch()).toBe("active");
  });

  it("reloads the project as before when the answer is not a whole task (the demo echoes the change)", async () => {
    const { queryClient, invalidated } = arrange();
    const reload = applySavedTasks(queryClient, "prj_1", [{ id: "a", status: "done" }], { fields: { status: "done" } });
    expect(reload).toBeInstanceOf(Promise);
    await reload;
    // Not merged into the list: the reload brings the task as it is.
    expect(queryClient.getQueryData<Task[]>(keys.list)?.[0]?.status).toBe("todo");
    expect(invalidated(keys.list)).toBe(true);
    expect(invalidated(keys.figures)).toBe(true);
  });
});

describe("the tasks around a task, read without the list", () => {
  const key = taskKeys.relatives("prj_1", "p");
  const relatives = () => ({
    ancestors: [{ id: "g", task_key: "PF-1", title: "Grandparent" }],
    children: [task("c1", { parent_task_id: "p" }), task("c2", { parent_task_id: "p" })],
    waits_for: [task("w")],
    blocks: [],
  });

  it("takes a saved subtask, dependency or ancestor in place, as the list would", () => {
    const data = relatives();
    expect(withSavedRelatives(data, [task("other")])).toBe(data);
    const next = withSavedRelatives(data, [
      task("c1", { parent_task_id: "p", status: "done", description: "Whole", version: 2 }),
      task("w", { title: "Renamed", version: 2 }),
      task("g", { title: "Moved up", task_key: "PF-1", version: 2 }),
    ]);
    expect(next?.children[0]).toMatchObject({ id: "c1", status: "done", description: null });
    expect(next?.waits_for[0]?.title).toBe("Renamed");
    expect(next?.ancestors).toEqual([{ id: "g", task_key: "PF-1", title: "Moved up" }]);
  });

  it("is updated by a change and read again when a task gets another parent or a subtask is made", () => {
    const queryClient = createQueryClient(new EventTarget());
    queryClient.setQueryData(key, relatives());
    const invalidated = () => queryClient.getQueryState(key)?.isInvalidated ?? false;

    applySavedTasks(queryClient, "prj_1", [task("c2", { parent_task_id: "p", priority: "high", version: 2 })], {
      fields: { priority: "high" },
    });
    expect(queryClient.getQueryData<TaskRelatives>(key)?.children[1]?.priority).toBe("high");
    expect(invalidated()).toBe(false);

    applySavedTasks(queryClient, "prj_1", [task("c2", { parent_task_id: null, version: 3 })], {
      fields: { parentTaskId: null },
    });
    expect(invalidated()).toBe(true);

    queryClient.setQueryData(key, relatives());
    applySavedTasks(queryClient, "prj_1", [task("c3", { parent_task_id: "p" })], {
      fields: { title: "c3", parentTaskId: "p" },
      created: true,
    });
    expect(invalidated()).toBe(true);
  });
});
