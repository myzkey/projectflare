/**
 * The flows that change tasks for every way in (REST, MCP, webhooks, automations): save the change with its
 * history, then ask for the work that follows it. Reading a request's body (camelCase or snake_case, demo data)
 * is the caller's; who may make the change is checked before these run.
 */
import type { ChangeContext } from "../../domain/task-history";
import type { Task } from "../../domain/task";
import type { TaskComment } from "../../domain/task-collaboration";
import { ApplicationError } from "../../domain/errors";
import type {
  BulkTaskUpdatePorts,
  CommentFlowPorts,
  TaskCreateRequest,
  TaskFlowPorts,
  TaskReferences,
  TaskUpdateRequest,
} from "../../ports/task-flow";
import { checkDate } from "../../domain/input-checks";
import { parseMilestoneName } from "../../domain/milestone";
import { findByName } from "../../domain/names";
import type { CalendarDate, Name } from "../../domain/values";
import { parseCategoryName } from "../../domain/task-category";
import { notifyCommentUseCase } from "./manage-inbox";
import { assignableUserIdUseCase } from "./manage-members";
import { notifyProjectUseCase } from "./manage-notifications";
import { createTaskCommentUseCase } from "./manage-task-collaboration";
import { createTaskWithHistoryUseCase, type NamedTaskReferences, updateTaskWithHistoryUseCase } from "./manage-tasks";

/** The assignee as given, if they are a member of the project (400 assignee_not_member otherwise); none: null. */
async function assignee(projectId: string, userId: string | null | undefined, ports: TaskFlowPorts) {
  if (!ports.members) return userId || null;
  return assignableUserIdUseCase(projectId, userId, { members: ports.members });
}

/**
 * The category and milestone a request names, checked as their own routes check them (a task cannot make a longer
 * one): blank or left out names none.
 */
function namesOf(request: { categoryName?: unknown; milestoneName?: unknown }) {
  const blank = (value: unknown) =>
    value === undefined || value === null || (typeof value === "string" && !value.trim());
  const options = (field: string) => ({ field, typeCode: "invalid_task_field" });
  return {
    category: blank(request.categoryName) ? null : parseCategoryName(request.categoryName, options("categoryName")),
    milestone: blank(request.milestoneName)
      ? null
      : parseMilestoneName(request.milestoneName, options("milestoneName")),
  };
}

/**
 * The id of the project's category with this name (`findByName`: case aside, the exact spelling first), made under
 * the name as typed when the project has none. Only the use case decides which one a name means.
 */
async function categoryIdNamed(projectId: string, name: Name, references: TaskReferences) {
  const found = findByName(await references.categories(projectId), name);
  return found ? found.id : references.categoryIdByName(projectId, name);
}

/** The same for a milestone; `dueOn` is given only to one that is made. */
async function milestoneIdNamed(projectId: string, name: Name, dueOn: CalendarDate | null, references: TaskReferences) {
  const found = findByName(await references.milestones(projectId), name);
  return found ? found.id : references.milestoneIdByName(projectId, name, dueOn);
}

export async function createTaskFlowUseCase(
  request: TaskCreateRequest,
  ports: TaskFlowPorts,
  context?: ChangeContext,
): Promise<Task> {
  const { categoryName: _category, milestoneName: _milestone, milestoneDueOn, ...input } = request;
  const { projectId } = input;
  const names = namesOf(request);
  const dueOn = checkDate(milestoneDueOn, "milestoneDueOn") || null;
  const assigneeUserId = await assignee(projectId, input.assigneeUserId, ports);
  // Found or made only once the whole task has passed its checks: a refused task makes neither.
  const { category, milestone } = names;
  const named: NamedTaskReferences = {
    categoryId: !input.categoryId && category ? (id) => categoryIdNamed(id, category, ports.references) : undefined,
    milestoneId:
      !input.milestoneId && milestone ? (id) => milestoneIdNamed(id, milestone, dueOn, ports.references) : undefined,
  };
  const { task, events } = await createTaskWithHistoryUseCase({ ...input, assigneeUserId }, ports, context, {
    named,
  });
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
  const { categoryName: _category, milestoneName: _milestone, ...input } = request;
  const names = namesOf(request);
  const byCategoryName = Object.hasOwn(request, "categoryName") && !Object.hasOwn(request, "categoryId");
  const byMilestoneName = Object.hasOwn(request, "milestoneName") && !Object.hasOwn(request, "milestoneId");
  const hasAssignee = Object.hasOwn(request, "assigneeUserId");
  const projectId = hasAssignee ? ((await ports.references.projectOfTask(taskId)) ?? undefined) : undefined;
  const patch: TaskUpdateRequest = { ...input };
  // The assignee is a project member, given by id; null unassigns.
  if (hasAssignee) patch.assigneeUserId = projectId ? await assignee(projectId, input.assigneeUserId, ports) : null;
  // By name: found or made once the change has passed its checks; a blank name clears it.
  const { category, milestone } = names;
  const named: NamedTaskReferences = {
    categoryId: byCategoryName
      ? async (id) => (category ? categoryIdNamed(id, category, ports.references) : null)
      : undefined,
    milestoneId: byMilestoneName
      ? async (id) => (milestone ? milestoneIdNamed(id, milestone, null, ports.references) : null)
      : undefined,
  };
  const { task, events } = await updateTaskWithHistoryUseCase(taskId, patch, ports, context, named);
  await ports.followUps.request(events);
  return task;
}

/** The most tasks that one bulk change may touch. */
export const bulkTaskLimit = 100;

/**
 * Applies one change to several tasks of a project. The ids are the distinct non-empty strings given (1 to
 * `bulkTaskLimit`); every task must belong to the project (404 task_not_found otherwise: the caller's role was
 * checked in this project only) before any is changed. Each task is then changed as on its own, in the order given.
 * One version cannot be every task's: an `expectedVersion` in the change is dropped, and each task is changed as it
 * is. Not atomic: a task that fails stops the rest.
 */
export async function bulkUpdateTasksUseCase<T>(
  input: { projectId: string; taskIds: unknown; patch: TaskUpdateRequest | null },
  ports: BulkTaskUpdatePorts<T>,
): Promise<T[]> {
  const taskIds = Array.isArray(input.taskIds)
    ? [...new Set(input.taskIds.filter((id): id is string => typeof id === "string" && id !== ""))]
    : [];
  if (!taskIds.length) throw new ApplicationError("task_ids_required", 400);
  if (taskIds.length > bulkTaskLimit) throw new ApplicationError("too_many_tasks", 400, { limit: bulkTaskLimit });
  if (!input.patch) throw new ApplicationError("task_patch_required", 400);
  if (ports.projectsOfTasks) {
    const owners = await ports.projectsOfTasks(taskIds);
    if (taskIds.some((id) => owners.get(id) !== input.projectId)) throw new ApplicationError("task_not_found", 404);
  }
  const request: TaskUpdateRequest = { ...input.patch, expectedVersion: null };
  const tasks: T[] = [];
  for (const taskId of taskIds) tasks.push(await ports.updateTask(taskId, { ...request }));
  return tasks;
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
