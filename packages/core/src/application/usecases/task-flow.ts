/**
 * The flows that change tasks for every way in (REST, MCP, webhooks, automations): save the change with its
 * history, then ask for the work that follows it. Reading a request's body (camelCase or snake_case, demo data)
 * is the caller's; who may make the change is checked before these run.
 */
import type { ChangeContext } from "../../domain/task-history";
import type { Task } from "../../domain/task";
import type { TaskComment } from "../../domain/task-collaboration";
import type { CommentFlowPorts, TaskCreateRequest, TaskFlowPorts, TaskUpdateRequest } from "../../ports/task-flow";
import { notifyCommentUseCase } from "./manage-inbox";
import { assignableUserIdUseCase } from "./manage-members";
import { notifyProjectUseCase } from "./manage-notifications";
import { createTaskCommentUseCase } from "./manage-task-collaboration";
import { createTaskWithHistoryUseCase, updateTaskWithHistoryUseCase } from "./manage-tasks";

/** The assignee as given, if they are a member of the project (400 assignee_not_member otherwise); none: null. */
async function assignee(projectId: string, userId: string | null | undefined, ports: TaskFlowPorts) {
  if (!ports.members) return userId || null;
  return assignableUserIdUseCase(projectId, userId, { members: ports.members });
}

export async function createTaskFlowUseCase(
  request: TaskCreateRequest,
  ports: TaskFlowPorts,
  context?: ChangeContext,
): Promise<Task> {
  const { categoryName, milestoneName, milestoneDueOn, ...input } = request;
  const { projectId } = input;
  const categoryId = input.categoryId || (await ports.references.categoryIdByName(projectId, categoryName));
  const milestoneId =
    input.milestoneId || (await ports.references.milestoneIdByName(projectId, milestoneName, milestoneDueOn));
  const assigneeUserId = await assignee(projectId, input.assigneeUserId, ports);
  const { task, events } = await createTaskWithHistoryUseCase(
    { ...input, categoryId, milestoneId, assigneeUserId },
    ports,
    context,
  );
  // Saved with the record of its follow-up work: a failure there does not fail the change.
  await ports.followUps.request(events);
  return task;
}

export async function updateTaskFlowUseCase(
  taskId: string,
  request: TaskUpdateRequest,
  ports: TaskFlowPorts,
  context?: ChangeContext,
): Promise<Task> {
  const { categoryName, milestoneName, ...input } = request;
  const byCategoryName = Object.hasOwn(request, "categoryName") && !Object.hasOwn(request, "categoryId");
  const byMilestoneName = Object.hasOwn(request, "milestoneName") && !Object.hasOwn(request, "milestoneId");
  const hasAssignee = Object.hasOwn(request, "assigneeUserId");
  const projectId =
    byCategoryName || byMilestoneName || hasAssignee
      ? ((await ports.references.projectOfTask(taskId)) ?? undefined)
      : undefined;
  const patch: TaskUpdateRequest = { ...input };
  // The assignee is a project member, given by id; null unassigns.
  if (hasAssignee) patch.assigneeUserId = projectId ? await assignee(projectId, input.assigneeUserId, ports) : null;
  if (byCategoryName) {
    patch.categoryId = projectId ? await ports.references.categoryIdByName(projectId, categoryName) : null;
  }
  if (byMilestoneName) {
    patch.milestoneId = projectId ? await ports.references.milestoneIdByName(projectId, milestoneName, null) : null;
  }
  const { task, events } = await updateTaskWithHistoryUseCase(taskId, patch, ports, context);
  await ports.followUps.request(events);
  return task;
}

/**
 * Adds a comment, then tells the people it mentions and the assignee (their inboxes) and the project's channels.
 * The comment is saved first: an inbox that cannot be written is logged, not reported.
 */
export async function createTaskCommentFlowUseCase(
  input: { taskId: string; author: { id: string; name: string }; body?: string | null },
  ports: CommentFlowPorts,
): Promise<TaskComment> {
  const { comment, notificationTarget } = await createTaskCommentUseCase(
    { taskId: input.taskId, authorUserId: input.author.id, authorName: input.author.name, body: input.body },
    ports,
  );
  if (!ports.notify) return comment;
  await notifyCommentUseCase(
    { taskId: input.taskId, commentId: comment.id, authorUserId: input.author.id, body: comment.body },
    ports.notify.inbox,
  ).catch((error: unknown) => ports.log.error(error));
  if (notificationTarget) {
    await notifyProjectUseCase(
      notificationTarget.project_id,
      {
        title: "Task comment added",
        body: `${input.author.name} commented on ${notificationTarget.title}.`,
        source: "app",
      },
      ports.notify.project,
    );
  }
  return comment;
}
