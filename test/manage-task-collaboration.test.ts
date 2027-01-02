import { describe, expect, it, vi } from "vitest";
import {
  createTaskDependencyUseCase,
  listTaskCommentsUseCase,
} from "../packages/core/src/application/usecases/manage-task-collaboration";
import { ApplicationError } from "../packages/core/src/domain/errors";
import type { TaskComment } from "../packages/core/src/domain/task-collaboration";
import type { TaskCollaborationUseCasePorts } from "../packages/core/src/ports/task-collaboration";

function createPorts() {
  const comments: TaskComment[] = Array.from({ length: 75 }, (_, index) => ({
    id: `comment_${index}`,
    taskId: "task_1",
    authorUserId: "user_1",
    authorName: "Local",
    body: `Comment ${index}`,
    createdAt: `2026-06-11T00:${String(index).padStart(2, "0")}:00.000Z`,
    updatedAt: `2026-06-11T00:${String(index).padStart(2, "0")}:00.000Z`,
  }));

  const ports: TaskCollaborationUseCasePorts = {
    ids: { create: vi.fn(() => "comment_new") },
    clock: { now: vi.fn(() => "2026-06-11T00:00:00.000Z") },
    collaboration: {
      listProjectDependencies: vi.fn(async () => []),
      listProjectDependencyEdges: vi.fn(async () => []),
      listTaskDependencies: vi.fn(async () => []),
      listDependenciesAround: vi.fn(async () => []),
      dependencyVersion: vi.fn(async () => 0),
      createDependency: vi.fn(async () => true),
      findTaskProjectId: vi.fn(async (taskId: string) => (taskId.startsWith("foreign") ? "project_2" : "project_1")),
      listComments: vi.fn(async (_taskId, options) => comments.slice(0, options.limit)),
      createComment: vi.fn(async () => undefined),
      findComment: vi.fn(async () => null),
      updateComment: vi.fn(async () => undefined),
      addCommentReaction: vi.fn(async () => undefined),
      removeCommentReaction: vi.fn(async () => undefined),
      findTaskWorkspaceId: vi.fn(async () => null),
      findTaskNotificationTarget: vi.fn(async () => null),
    },
    customEmojis: { findById: vi.fn(async () => null) },
  };

  return ports;
}

describe("task collaboration use cases", () => {
  it("defaults comment listing to the latest 20 entries", async () => {
    const ports = createPorts();

    const comments = await listTaskCommentsUseCase({ taskId: "task_1" }, ports);

    expect(comments).toHaveLength(20);
    expect(ports.collaboration.listComments).toHaveBeenCalledWith("task_1", { limit: 20, before: null });
  });

  it("caps requested comment listing at 50 entries", async () => {
    const ports = createPorts();

    const comments = await listTaskCommentsUseCase({ taskId: "task_1", limit: 100 }, ports);

    expect(comments).toHaveLength(50);
    expect(ports.collaboration.listComments).toHaveBeenCalledWith("task_1", { limit: 50, before: null });
  });
});

describe("task dependency isolation", () => {
  it("refuses a dependency on a task of another project", async () => {
    const ports = createPorts();

    await expect(
      createTaskDependencyUseCase({ taskId: "task_1", dependsOnTaskId: "foreign_task" }, ports),
    ).rejects.toEqual(new ApplicationError("dependency_must_be_in_same_project", 400));
    expect(ports.collaboration.createDependency).not.toHaveBeenCalled();
  });

  it("answers 400 for a task depended on that the body names and no project holds, 404 for the task in the URL", async () => {
    const ports = createPorts();
    vi.mocked(ports.collaboration.findTaskProjectId).mockImplementation(async (taskId: string) =>
      taskId.startsWith("gone") ? null : "project_1",
    );

    await expect(
      createTaskDependencyUseCase({ taskId: "task_1", dependsOnTaskId: "gone_task" }, ports),
    ).rejects.toEqual(new ApplicationError("task_not_found", 400));
    await expect(
      createTaskDependencyUseCase({ taskId: "gone_task", dependsOnTaskId: "task_1" }, ports),
    ).rejects.toEqual(new ApplicationError("task_not_found", 404));
    expect(ports.collaboration.createDependency).not.toHaveBeenCalled();
  });
});

describe("dependencies checked against a list that changed meanwhile", () => {
  it("writes a dependency only at the version its checks read, and checks again when it moved", async () => {
    const ports = createPorts();
    // Another request linked task_2 on task_1 between this one's read and its write.
    const lists = [[], [{ taskId: "task_2", dependsOnTaskId: "task_1", createdAt: "x" }]];
    let version = 4;
    ports.collaboration.dependencyVersion = vi.fn(async () => version);
    ports.collaboration.listProjectDependencies = vi.fn(async () => lists.shift() ?? []);
    // The other request's write raised the version first: this one's is refused.
    const first = vi.fn(async (_dependency: unknown, _guard?: { projectId: string; version: number }) => {
      version = 5;
      return false;
    });
    ports.collaboration.createDependency = first;

    await expect(createTaskDependencyUseCase({ taskId: "task_1", dependsOnTaskId: "task_2" }, ports)).rejects.toEqual(
      new ApplicationError("dependency_cycle", 400),
    );
    expect(first).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledWith(expect.objectContaining({ taskId: "task_1" }), {
      projectId: "project_1",
      version: 4,
    });
  });

  it("gives up with 409 conflict when the list keeps moving", async () => {
    const ports = createPorts();
    ports.collaboration.createDependency = vi.fn(async () => false);
    await expect(createTaskDependencyUseCase({ taskId: "task_1", dependsOnTaskId: "task_2" }, ports)).rejects.toEqual(
      new ApplicationError("conflict", 409),
    );
    expect(ports.collaboration.createDependency).toHaveBeenCalledTimes(3);
  });
});
