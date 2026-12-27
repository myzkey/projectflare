import { checkTextFields } from "../../domain/input-checks";
import { ApplicationError } from "../../domain/errors";
import { parseId } from "../../domain/values";
import type { TaskComment, TaskDependency } from "../../domain/task-collaboration";
import type { Cursor } from "../../ports/pagination";
import type { TaskCollaborationUseCasePorts } from "../../ports/task-collaboration";

export async function listProjectDependenciesUseCase(
  projectId: string,
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskDependency[]> {
  return ports.collaboration.listProjectDependencies(projectId);
}

export async function listTaskDependenciesUseCase(
  taskId: string,
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskDependency[]> {
  return ports.collaboration.listTaskDependencies(taskId);
}

/** The most dependencies between the tasks of one project. */
export const maxDependenciesPerProject = 5_000;

export async function createTaskDependencyUseCase(
  input: { taskId: string; dependsOnTaskId?: unknown },
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskDependency> {
  if (input.dependsOnTaskId === undefined || input.dependsOnTaskId === null) {
    throw new ApplicationError("depends_on_task_id_required", 400);
  }
  const dependsOnTaskId = parseId(input.dependsOnTaskId, {
    field: "dependsOnTaskId",
    codes: { required: "depends_on_task_id_required" },
  });
  if (dependsOnTaskId === input.taskId) throw new ApplicationError("task_cannot_depend_on_itself", 400);
  // Access was checked on the task: the task it depends on must be in the same project, or the link would leak it.
  const [projectId, dependsOnProjectId] = await Promise.all([
    ports.collaboration.findTaskProjectId(input.taskId),
    ports.collaboration.findTaskProjectId(dependsOnTaskId),
  ]);
  if (projectId !== null || dependsOnProjectId !== null) {
    if (!dependsOnProjectId) throw new ApplicationError("task_not_found", 404);
    if (projectId !== dependsOnProjectId) throw new ApplicationError("dependency_must_be_in_same_project", 400);
  }
  if (projectId) {
    const dependencies = await ports.collaboration.listProjectDependencies(projectId);
    const exists = dependencies.some(
      (item) => item.task_id === input.taskId && item.depends_on_task_id === dependsOnTaskId,
    );
    if (!exists && dependencies.length >= maxDependenciesPerProject) {
      throw new ApplicationError("dependency_limit_reached", 409, {
        limit: "dependenciesPerProject",
        max: maxDependenciesPerProject,
      });
    }
    if (dependsOnTask(dependencies, dependsOnTaskId, input.taskId)) {
      throw new ApplicationError("dependency_cycle", 400);
    }
  }

  const dependency: TaskDependency = {
    task_id: input.taskId,
    depends_on_task_id: dependsOnTaskId,
    created_at: ports.clock.now(),
  };

  await ports.collaboration.createDependency(dependency);
  return dependency;
}

/** Whether `from` already depends on `target`, directly or through other tasks: a link back would close a loop. */
function dependsOnTask(dependencies: TaskDependency[], from: string, target: string): boolean {
  const next = new Map<string, string[]>();
  for (const { task_id, depends_on_task_id } of dependencies) {
    next.set(task_id, [...(next.get(task_id) ?? []), depends_on_task_id]);
  }
  const seen = new Set<string>([from]);
  const queue = [from];
  while (queue.length) {
    for (const id of next.get(queue.pop() as string) ?? []) {
      if (id === target) return true;
      if (!seen.has(id)) {
        seen.add(id);
        queue.push(id);
      }
    }
  }
  return false;
}

export async function listTaskCommentsUseCase(
  input: { taskId: string; limit?: number | null; before?: Cursor | null },
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskComment[]> {
  const limit = normalizeCommentLimit(input.limit);
  return ports.collaboration.listComments(input.taskId, { limit, before: input.before ?? null });
}

function normalizeCommentLimit(limit?: number | null) {
  if (!limit || Number.isNaN(limit)) return 20;
  return Math.min(Math.max(Math.floor(limit), 1), 50);
}

/** The longest comment, in characters. */
const commentBodyLimit = 100_000;

export async function createTaskCommentUseCase(
  input: { taskId: string; authorUserId: string; authorName: string; body?: string | null },
  ports: TaskCollaborationUseCasePorts,
): Promise<{ comment: TaskComment; notificationTarget: { project_id: string; title: string } | null }> {
  checkTextFields(input, { body: commentBodyLimit });
  const body = input.body?.trim() || "";
  if (!body) throw new ApplicationError("comment_body_required", 400);

  const comment: TaskComment = {
    id: ports.ids.create(),
    task_id: input.taskId,
    author_user_id: input.authorUserId,
    author_name: input.authorName,
    body,
    created_at: ports.clock.now(),
    updated_at: ports.clock.now(),
  };

  await ports.collaboration.createComment(comment);
  const notificationTarget = await ports.collaboration.findTaskNotificationTarget(input.taskId);
  return { comment, notificationTarget };
}

/**
 * Changes a comment's text. Only its author may, and only on the task it was written on; it is marked edited by
 * `updated_at`. Mentions added by the edit are not notified again.
 */
export async function updateTaskCommentUseCase(
  input: { taskId: string; commentId: string; userId: string; body?: string | null },
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskComment> {
  const comment = await ports.collaboration.findComment(input.commentId);
  if (!comment || comment.task_id !== input.taskId) throw new ApplicationError("comment_not_found", 404);
  if (comment.author_user_id !== input.userId) throw new ApplicationError("comment_not_yours", 403);
  checkTextFields(input, { body: commentBodyLimit });
  const body = input.body?.trim() || "";
  if (!body) throw new ApplicationError("comment_body_required", 400);
  if (body === comment.body) return comment;
  const updatedAt = ports.clock.now();
  await ports.collaboration.updateComment(comment.id, body, updatedAt);
  return { ...comment, body, updated_at: updatedAt };
}
