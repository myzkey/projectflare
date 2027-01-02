import { ApplicationError, commentNotFound, taskNotFound } from "../../domain/errors";
import { customEmojiIdOf } from "../../domain/custom-emoji";
import { invalid, listLimit, parseId } from "../../domain/values";
import {
  parseCommentBody,
  parseCommentReaction,
  type TaskComment,
  type TaskDependency,
  type TaskDependencyEdge,
} from "../../domain/task-collaboration";
import { encodeCursor, newestFirstCursorKey, type SearchPage } from "../../domain/task-query";
import type { Cursor } from "../../ports/pagination";
import type { TaskCollaborationUseCasePorts, TaskNotificationTarget } from "../../ports/task-collaboration";

export async function listProjectDependenciesUseCase(
  projectId: string,
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskDependency[]> {
  return ports.collaboration.listProjectDependencies(projectId);
}

/** The project's dependencies without their tasks' titles: for clients that have the tasks already (the chart). */
export async function listProjectDependencyEdgesUseCase(
  projectId: string,
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskDependencyEdge[]> {
  return ports.collaboration.listProjectDependencyEdges(projectId);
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
  // Every task is in a project: one without was deleted since its access was checked.
  if (!projectId) throw taskNotFound();
  // The task depended on comes in the body: a missing one is a bad request, as for any id a body refers to.
  if (!dependsOnProjectId) throw new ApplicationError("task_not_found", 400);
  if (projectId !== dependsOnProjectId) throw new ApplicationError("dependency_must_be_in_same_project", 400);
  const dependency: TaskDependency = {
    taskId: input.taskId,
    dependsOnTaskId,
    createdAt: ports.clock.now(),
  };
  // The checks are made against the project's dependencies as of a version, and the dependency is written only if
  // it is still that one: two links checked at once (A on B, B on A) cannot both be written. The one that loses
  // checks again against the list that now holds the other.
  for (let attempt = 1; ; attempt++) {
    const version = await ports.collaboration.dependencyVersion(projectId);
    const dependencies = await ports.collaboration.listProjectDependencies(projectId);
    const exists = dependencies.some(
      (item) => item.taskId === input.taskId && item.dependsOnTaskId === dependsOnTaskId,
    );
    if (exists) return dependency;
    if (dependencies.length >= maxDependenciesPerProject) {
      throw new ApplicationError("dependency_limit_reached", 409, {
        limit: "dependenciesPerProject",
        max: maxDependenciesPerProject,
      });
    }
    if (dependsOnTask(dependencies, dependsOnTaskId, input.taskId)) {
      throw new ApplicationError("dependency_cycle", 400);
    }
    if (await ports.collaboration.createDependency(dependency, { projectId, version })) return dependency;
    if (attempt >= dependencyWriteAttempts) throw new ApplicationError("conflict", 409);
  }
}

/** How many times a dependency whose project's list changed while it was checked is checked again. */
const dependencyWriteAttempts = 3;

/** Whether `from` already depends on `target`, directly or through other tasks: a link back would close a loop. */
function dependsOnTask(dependencies: TaskDependency[], from: string, target: string): boolean {
  const next = new Map<string, string[]>();
  for (const { taskId, dependsOnTaskId } of dependencies) {
    next.set(taskId, [...(next.get(taskId) ?? []), dependsOnTaskId]);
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
  input: { taskId: string; limit?: unknown; before?: Cursor | null },
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskComment[]> {
  const limit = commentLimit(input.limit);
  return ports.collaboration.listComments(input.taskId, { limit, before: input.before ?? null });
}

/**
 * A page of a task's comments, newest first, for a client that pages by an opaque cursor (MCP): at most `limit`
 * (default 20, at most 50), after the comment `cursor` names, with the cursor of the next page when there are more.
 * The same comments, in the same order, as `listTaskCommentsUseCase` with `before`.
 */
export async function pageTaskCommentsUseCase(
  input: { taskId: string; limit?: unknown; cursor?: unknown },
  ports: TaskCollaborationUseCasePorts,
): Promise<SearchPage<TaskComment>> {
  const limit = commentLimit(input.limit);
  const before = newestFirstCursorKey(input.cursor);
  const found = await ports.collaboration.listComments(input.taskId, { limit: limit + 1, before });
  const items = found.slice(0, limit);
  const last = items.at(-1);
  const hasMore = found.length > limit && last !== undefined;
  return { items, hasMore, nextCursor: hasMore ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null };
}

/** A page of comments: 20 unless `limit` asks for 1 to 50. */
function commentLimit(limit: unknown) {
  return listLimit(limit, 20, 50);
}

export async function createTaskCommentUseCase(
  input: { taskId: string; authorUserId: string; authorName: string; body?: unknown },
  ports: TaskCollaborationUseCasePorts,
): Promise<{ comment: TaskComment; notificationTarget: TaskNotificationTarget | null }> {
  const body = parseCommentBody(input.body);

  const now = ports.clock.now();
  const comment: TaskComment = {
    id: ports.ids.create(),
    taskId: input.taskId,
    authorUserId: input.authorUserId,
    authorName: input.authorName,
    body,
    createdAt: now,
    updatedAt: now,
    reactions: [],
  };

  await ports.collaboration.createComment(comment);
  const notificationTarget = await ports.collaboration.findTaskNotificationTarget(input.taskId);
  return { comment, notificationTarget };
}

/**
 * Changes a comment's text. Only its author may, and only on the task it was written on; it is marked edited by
 * `updatedAt`. Mentions added by the edit are not notified again.
 */
export async function updateTaskCommentUseCase(
  input: { taskId: string; commentId: string; userId: string; body?: unknown },
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskComment> {
  const comment = await ports.collaboration.findComment(input.commentId);
  if (!comment || comment.taskId !== input.taskId) throw commentNotFound();
  if (comment.authorUserId !== input.userId) throw new ApplicationError("comment_not_yours", 403);
  const body = parseCommentBody(input.body);
  if (body === comment.body) return comment;
  const updatedAt = ports.clock.now();
  await ports.collaboration.updateComment(comment.id, body, updatedAt);
  return { ...comment, body, updatedAt };
}

/**
 * Gives (`react`) or takes back the user's reaction to a comment on the task, and answers the comment with its
 * reactions as they are now. An organization's emoji must be one of the task's organization (`invalid_reaction`). Giving one twice, or taking back one never given, changes nothing. Anyone who may
 * comment may react (the route's rule); reactions notify no one.
 */
export async function reactToTaskCommentUseCase(
  input: { taskId: string; commentId: string; userId: string; content?: unknown; react: boolean },
  ports: TaskCollaborationUseCasePorts,
): Promise<TaskComment> {
  const content = parseCommentReaction(input.content);
  const comment = await ports.collaboration.findComment(input.commentId);
  if (!comment || comment.taskId !== input.taskId) throw commentNotFound();
  const reaction = { commentId: comment.id, userId: input.userId, content };
  if (input.react) {
    // An organization's emoji: only one of the comment's organization.
    const customEmojiId = customEmojiIdOf(content);
    if (customEmojiId) {
      const [emoji, workspaceId] = await Promise.all([
        ports.customEmojis.findById(customEmojiId),
        ports.collaboration.findTaskWorkspaceId(comment.taskId),
      ]);
      if (!emoji || emoji.workspaceId !== workspaceId) invalid("invalid_reaction", "content");
    }
    await ports.collaboration.addCommentReaction({ ...reaction, customEmojiId, createdAt: ports.clock.now() });
  } else {
    await ports.collaboration.removeCommentReaction(reaction);
  }
  return (await ports.collaboration.findComment(comment.id)) ?? comment;
}
