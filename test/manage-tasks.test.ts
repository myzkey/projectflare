import { describe, expect, it, vi } from "vitest";
import {
  createProjectTaskUseCase,
  createTaskStatusUseCase,
  updateTaskStatusUseCase,
  updateTaskUseCase,
} from "../packages/core/src/application/usecases/manage-tasks";
import { ApplicationError } from "../packages/core/src/domain/errors";
import { maxTaskStatusesPerProject, type Task } from "../packages/core/src/domain/task";
import type { TaskUpdatePatch, TaskUseCasePorts } from "../packages/core/src/ports/tasks";

function createPorts(seedTasks: Task[] = []) {
  const tasks = new Map(seedTasks.map((task) => [task.id, task]));

  const ports: TaskUseCasePorts = {
    ids: {
      create: vi.fn(() => "task_new"),
    },
    clock: {
      now: vi.fn(() => "2026-06-11T00:00:00.000Z"),
    },
    tasks: {
      listByProjectId: vi.fn(async (projectId) => [...tasks.values()].filter((task) => task.projectId === projectId)),
      taskChangeState: vi.fn(async () => null),
      listChangedSince: vi.fn(async () => []),
      // As the SQL repository: only the project's tasks above and below the ones asked for.
      treeAround: vi.fn(async (projectId, from) => {
        const own = [...tasks.values()].filter((task) => task.projectId === projectId);
        const walk = (start: string[], next: (task: Task) => Task[]) => {
          const seen = new Map<string, Task>();
          const queue = own.filter((task) => start.includes(task.id));
          for (let task = queue.shift(); task; task = queue.shift()) {
            if (seen.has(task.id)) continue;
            seen.set(task.id, task);
            queue.push(...next(task));
          }
          return [...seen.values()];
        };
        const up = walk(from.ancestorsOf, (task) => own.filter((item) => item.id === task.parentTaskId));
        const down = walk(from.descendantsOf, (task) => own.filter((item) => item.parentTaskId === task.id));
        return [...new Map([...up, ...down].map((task) => [task.id, task])).values()];
      }),
      listAround: vi.fn(async (projectId, { ids, childrenOf }) =>
        [...tasks.values()].filter(
          (task) => task.projectId === projectId && (ids.includes(task.id) || task.parentTaskId === childrenOf),
        ),
      ),
      figuresByProject: vi.fn(async () => []),
      search: vi.fn(async () => []),
      listByProjectIds: vi.fn(async (projectIds, filter) =>
        [...tasks.values()]
          .filter((task) => projectIds.includes(task.projectId))
          .filter((task) => !filter.assigneeUserId || task.assigneeUserId === filter.assigneeUserId)
          .slice(0, filter.limit),
      ),
      findById: vi.fn(async (id) => tasks.get(id) ?? null),
      findByKey: vi.fn(async () => null),
      findByKeys: vi.fn(async () => []),
      count: vi.fn(async (projectId) => [...tasks.values()].filter((task) => task.projectId === projectId).length),
      create: vi.fn(async (task) => {
        tasks.set(task.id, task);
        return { ok: true } as const;
      }),
      treeVersion: vi.fn(async () => 0),
      // Ids ending in "_other" belong to another project.
      taxonomyBelongsToProject: vi.fn(async (_kind, id: string) => !id.endsWith("_other")),
      update: vi.fn(async (id, patch: Partial<TaskUpdatePatch>, _events, guard) => {
        const existing = tasks.get(id);
        if (!existing || Number(existing.version ?? 1) !== guard.version) return false;
        tasks.set(id, { ...existing, ...patch, version: guard.version + 1 });
        return true;
      }),
      listStatuses: vi.fn(async (projectId) => [
        {
          id: "todo",
          projectId: projectId,
          name: "Todo",
          color: "#64748b",
          position: 1,
          isDone: false,
          isArchived: false,
          isReview: false,
          createdAt: "2026-06-11T00:00:00.000Z",
          updatedAt: "2026-06-11T00:00:00.000Z",
        },
        {
          id: "review",
          projectId: projectId,
          name: "Review",
          color: "#d97706",
          position: 2,
          isDone: false,
          isArchived: false,
          isReview: false,
          createdAt: "2026-06-11T00:00:00.000Z",
          updatedAt: "2026-06-11T00:00:00.000Z",
        },
        {
          id: "done",
          projectId: projectId,
          name: "Done",
          color: "#16a34a",
          position: 3,
          isDone: true,
          isArchived: false,
          isReview: false,
          createdAt: "2026-06-11T00:00:00.000Z",
          updatedAt: "2026-06-11T00:00:00.000Z",
        },
      ]),
      createStatus: vi.fn(async () => true),
      updateStatus: vi.fn(async () => undefined),
    },
  };

  return { ports, tasks };
}

describe("task use cases", () => {
  it("normalizes task creation input before persistence", async () => {
    const { ports, tasks } = createPorts();

    const task = await createProjectTaskUseCase(
      {
        projectId: "project_1",
        title: "  Launch checklist  ",
        priority: "urgent",
        progress: 99.6,
        dueOn: "2026-07-01T09:00:00Z",
        categoryId: "cat_delivery",
        milestoneId: "ms_launch",
        tags: " launch, qa, launch ",
      },
      ports,
    );

    expect(task).toEqual(
      expect.objectContaining({
        id: "task_new",
        projectId: "project_1",
        title: "Launch checklist",
        priority: "urgent",
        progress: 100,
        dueOn: "2026-07-01",
        categoryId: "cat_delivery",
        milestoneId: "ms_launch",
        tags: ["launch", "qa"],
      }),
    );
    expect(tasks.get("task_new")).toEqual(task);
    // Out of range or not a value at all: refused, not quietly changed.
    await expect(
      createProjectTaskUseCase({ projectId: "project_1", title: "x", progress: 142 }, ports),
    ).rejects.toMatchObject({
      code: "invalid_progress",
      status: 400,
    });
    await expect(
      createProjectTaskUseCase({ projectId: "project_1", title: "x", dueOn: "2026-13-01" }, ports),
    ).rejects.toMatchObject({ code: "invalid_date", details: { field: "dueOn" } });
  });

  it("updates an existing task using validated fields", async () => {
    const existing: Task = {
      id: "task_1",
      projectId: "project_1",
      title: "Old title",
      description: null,
      status: "todo",
      priority: "medium",
      assigneeUserId: null,
      parentTaskId: null,
      categoryId: null,
      milestoneId: null,
      tags: [],
      startsOn: null,
      dueOn: null,
      progress: 0,
      source: "app",
      externalUrl: null,
      githubIssueUrl: null,
      backlogIssueUrl: null,
      createdAt: "2026-06-11T00:00:00.000Z",
      updatedAt: "2026-06-11T00:00:00.000Z",
    };
    const { ports } = createPorts([existing]);

    const task = await updateTaskUseCase(
      "task_1",
      {
        title: "  New title  ",
        status: "review",
        priority: "low",
        progress: 0,
      },
      ports,
    );

    expect(task).toEqual(
      expect.objectContaining({
        title: "New title",
        status: "review",
        priority: "low",
        progress: 0,
      }),
    );
    await expect(updateTaskUseCase("task_1", { priority: "invalid" }, ports)).rejects.toMatchObject({
      code: "invalid_priority",
    });
    await expect(updateTaskUseCase("task_1", { progress: -10 }, ports)).rejects.toMatchObject({
      code: "invalid_progress",
    });
  });

  it("completes a task moved into a done status", async () => {
    const existing = {
      id: "task_1",
      projectId: "project_1",
      title: "Ship",
      description: null,
      status: "review",
      priority: "medium",
      assigneeUserId: null,
      parentTaskId: null,
      categoryId: null,
      milestoneId: null,
      tags: [],
      startsOn: null,
      dueOn: null,
      progress: 40,
      source: "app",
      externalUrl: null,
      githubIssueUrl: null,
      backlogIssueUrl: null,
      createdAt: "2026-06-11T00:00:00.000Z",
      updatedAt: "2026-06-11T00:00:00.000Z",
    } satisfies Task;
    const { ports } = createPorts([existing]);

    expect(await updateTaskUseCase("task_1", { status: "done" }, ports)).toEqual(
      expect.objectContaining({ status: "done", progress: 100 }),
    );
    // Leaving the done status reopens the task: a progress of 100 goes back to 0.
    expect(await updateTaskUseCase("task_1", { status: "todo" }, ports)).toEqual(
      expect.objectContaining({ status: "todo", progress: 0 }),
    );
    // An explicit progress wins.
    expect(await updateTaskUseCase("task_1", { status: "done", progress: 80 }, ports)).toEqual(
      expect.objectContaining({ status: "done", progress: 80 }),
    );
  });

  it("refuses a status the project does not have, even a former built-in one", async () => {
    const { ports } = createPorts([
      {
        id: "task_1",
        projectId: "project_1",
        title: "Ship",
        description: null,
        status: "todo",
        priority: "medium",
        assigneeUserId: null,
        parentTaskId: null,
        categoryId: null,
        milestoneId: null,
        tags: [],
        startsOn: null,
        dueOn: null,
        progress: 0,
        source: "app",
        externalUrl: null,
        githubIssueUrl: null,
        backlogIssueUrl: null,
        createdAt: "2026-06-11T00:00:00.000Z",
        updatedAt: "2026-06-11T00:00:00.000Z",
      },
    ]);
    await expect(updateTaskUseCase("task_1", { status: "nope" }, ports)).rejects.toMatchObject({
      code: "task_status_not_found",
      status: 400,
    });
  });

  it("refuses a status name the project already has, whatever its case", async () => {
    const { ports } = createPorts();

    await expect(createTaskStatusUseCase({ projectId: "project_1", name: " done " }, ports)).rejects.toEqual(
      new ApplicationError("task_status_name_taken", 409),
    );
    await expect(
      updateTaskStatusUseCase({ projectId: "project_1", statusId: "todo", name: "Review" }, ports),
    ).rejects.toEqual(new ApplicationError("task_status_name_taken", 409));
    expect(ports.tasks.createStatus).not.toHaveBeenCalled();
    expect(ports.tasks.updateStatus).not.toHaveBeenCalled();

    // A status keeps its own name, and may change its case.
    await updateTaskStatusUseCase({ projectId: "project_1", statusId: "todo", name: "TODO", color: "#000000" }, ports);
    expect(ports.tasks.updateStatus).toHaveBeenCalledWith(
      "project_1",
      "todo",
      expect.objectContaining({ name: "TODO" }),
    );
    await createTaskStatusUseCase({ projectId: "project_1", name: "Blocked" }, ports);
    expect(ports.tasks.createStatus).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Blocked", position: 4 }),
      maxTaskStatusesPerProject,
    );
  });

  it("refuses a status the write finds over the limit (statuses made at the same time)", async () => {
    const { ports } = createPorts();
    ports.tasks.createStatus = vi.fn(async () => false);
    await expect(createTaskStatusUseCase({ projectId: "project_1", name: "Late" }, ports)).rejects.toEqual(
      new ApplicationError("task_status_limit_reached", 409, {
        limit: "taskStatusesPerProject",
        max: maxTaskStatusesPerProject,
      }),
    );
  });

  it("rejects missing tasks", async () => {
    const { ports } = createPorts();

    await expect(updateTaskUseCase("missing", { title: "Nope" }, ports)).rejects.toEqual(
      new ApplicationError("task_not_found", 404),
    );
  });

  it("creates a child task when the parent belongs to the same project", async () => {
    const parent = taskFixture({ id: "task_parent", projectId: "project_1" });
    const { ports, tasks } = createPorts([parent]);

    const task = await createProjectTaskUseCase(
      {
        projectId: "project_1",
        title: "Child task",
        parentTaskId: "task_parent",
      },
      ports,
    );

    expect(task.parentTaskId).toBe("task_parent");
    expect(tasks.get("task_new")?.parentTaskId).toBe("task_parent");
  });

  it("rejects a parent task from another project", async () => {
    const otherProjectParent = taskFixture({ id: "task_other", projectId: "project_2" });
    const { ports } = createPorts([otherProjectParent]);

    await expect(
      createProjectTaskUseCase(
        {
          projectId: "project_1",
          title: "Invalid child",
          parentTaskId: "task_other",
        },
        ports,
      ),
    ).rejects.toEqual(new ApplicationError("parent_task_not_found", 404));
  });

  it("rejects nesting deeper than three levels", async () => {
    const root = taskFixture({ id: "task_root", projectId: "project_1" });
    const child = taskFixture({ id: "task_child", projectId: "project_1", parentTaskId: "task_root" });
    const grandchild = taskFixture({ id: "task_grandchild", projectId: "project_1", parentTaskId: "task_child" });
    const { ports } = createPorts([root, child, grandchild]);

    await expect(
      createProjectTaskUseCase(
        {
          projectId: "project_1",
          title: "Too deep",
          parentTaskId: "task_grandchild",
        },
        ports,
      ),
    ).rejects.toEqual(new ApplicationError("task_nesting_limit_exceeded", 400));
  });

  it("rejects moving a task under one of its descendants", async () => {
    const root = taskFixture({ id: "task_root", projectId: "project_1" });
    const child = taskFixture({ id: "task_child", projectId: "project_1", parentTaskId: "task_root" });
    const { ports } = createPorts([root, child]);

    await expect(updateTaskUseCase("task_root", { parentTaskId: "task_child" }, ports)).rejects.toEqual(
      new ApplicationError("task_parent_cycle", 400),
    );
  });

  it("clears a parent task when updated with null", async () => {
    const root = taskFixture({ id: "task_root", projectId: "project_1" });
    const child = taskFixture({ id: "task_child", projectId: "project_1", parentTaskId: "task_root" });
    const { ports } = createPorts([root, child]);

    const updated = await updateTaskUseCase("task_child", { parentTaskId: null }, ports);

    expect(updated.parentTaskId).toBeNull();
  });

  it("updates taxonomy metadata independently from task hierarchy", async () => {
    const existing = taskFixture({ id: "task_1", projectId: "project_1" });
    const { ports } = createPorts([existing]);

    const updated = await updateTaskUseCase(
      "task_1",
      {
        assigneeUserId: "usr_owner",
        categoryId: "cat_product",
        milestoneId: "ms_beta",
        tags: ["frontend", "frontend", "qa"],
      },
      ports,
    );

    expect(updated).toEqual(
      expect.objectContaining({
        categoryId: "cat_product",
        assigneeUserId: "usr_owner",
        milestoneId: "ms_beta",
        tags: ["frontend", "qa"],
      }),
    );
  });
});

function taskFixture(overrides: Partial<Task> = {}): Task {
  return {
    id: "task_1",
    projectId: "project_1",
    title: "Task",
    description: null,
    status: "todo",
    priority: "medium",
    assigneeUserId: null,
    parentTaskId: null,
    categoryId: null,
    milestoneId: null,
    tags: [],
    startsOn: null,
    dueOn: null,
    progress: 0,
    source: "app",
    externalUrl: null,
    githubIssueUrl: null,
    backlogIssueUrl: null,
    createdAt: "2026-06-11T00:00:00.000Z",
    updatedAt: "2026-06-11T00:00:00.000Z",
    ...overrides,
  };
}

describe("task taxonomy isolation", () => {
  it("refuses a category or milestone of another project", async () => {
    const { ports } = createPorts();

    await expect(
      createProjectTaskUseCase({ projectId: "project_1", title: "x", categoryId: "cat_other" }, ports),
    ).rejects.toEqual(new ApplicationError("task_category_not_found", 404));
    await expect(
      createProjectTaskUseCase({ projectId: "project_1", title: "x", milestoneId: "ms_other" }, ports),
    ).rejects.toEqual(new ApplicationError("task_milestone_not_found", 404));
    expect(ports.tasks.create).not.toHaveBeenCalled();
  });
});

describe("task status on update", () => {
  it("keeps the status when an update does not name one", async () => {
    const { ports, tasks } = createPorts([taskFixture({ id: "task_1", projectId: "project_1", status: "review" })]);

    await updateTaskUseCase("task_1", { title: "Renamed" }, ports);

    expect(tasks.get("task_1")).toMatchObject({ title: "Renamed", status: "review" });
  });
});
