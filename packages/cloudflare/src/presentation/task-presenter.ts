/**
 * How HTTP and MCP show a task and its project's statuses: core's Task and TaskStatusDefinition entities as the JSON
 * clients have always read (snake_case keys, a status's flags as 0/1). The one place that knows this shape; the
 * automation webhook body uses it too. MCP and webhooks send
 * these keys as they are; HTTP's `json()` turns every key into camelCase on the way out, as it does for every answer.
 */
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { TaskRelatives } from "@projectflare/core/application/usecases/manage-tasks";
import type { Task, TaskStatusDefinition } from "@projectflare/core/domain/task";

/** A task as JSON. A field the task does not carry (undefined: not read with it) is left out, as before. */
export type TaskJson = {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  description_excerpt?: string | null;
  status: string;
  status_name?: string | null;
  status_color?: string | null;
  status_position?: number | null;
  status_is_done?: 0 | 1 | null;
  status_is_archived?: 0 | 1 | null;
  priority: string;
  assignee_user_id: string | null;
  assignee_name?: string | null;
  parent_task_id: string | null;
  category_id: string | null;
  category_name?: string | null;
  category_color?: string | null;
  milestone_id: string | null;
  milestone_name?: string | null;
  milestone_due_on?: string | null;
  tags: string[];
  starts_on: string | null;
  due_on: string | null;
  progress: number;
  source: string | null;
  external_url: string | null;
  github_issue_url: string | null;
  backlog_issue_url: string | null;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
  number?: number | null;
  version?: number;
  task_key?: string | null;
};

/** A flag as 0/1, as the JSON has always carried it; null and undefined stay. */
function flag(value: boolean | null | undefined): 0 | 1 | null | undefined {
  return value === undefined || value === null ? value : value ? 1 : 0;
}

/**
 * Only the keys whose value is defined (a field the task does not carry is not in the JSON) and not in `omit`. A
 * plain loop: it runs for every task of a project's list.
 */
function defined<T extends Record<string, unknown>>(value: T, omit?: ReadonlySet<string>): T {
  const out: Record<string, unknown> = {};
  for (const key in value) {
    const field = value[key];
    if (field !== undefined && !omit?.has(key)) out[key] = field;
  }
  return out as T;
}

export function presentTask(task: Task): TaskJson {
  return defined(taskFields(task));
}

/** What a task reference in a document shows (GET /api/workspaces/:id/tasks/by-key): no more than that. */
export type TaskReferenceJson = Pick<
  TaskJson,
  "id" | "project_id" | "title" | "status" | "status_name" | "status_is_done"
> & {
  task_key: string | null;
};

export function presentTaskReference(task: Task): TaskReferenceJson {
  return {
    id: task.id,
    project_id: task.projectId,
    task_key: task.taskKey ?? null,
    title: task.title,
    status: task.status,
    status_name: task.statusName ?? null,
    status_is_done: flag(task.statusIsDone) ?? null,
  };
}

function taskFields(task: Task): TaskJson {
  return {
    id: task.id,
    project_id: task.projectId,
    title: task.title,
    description: task.description,
    description_excerpt: task.descriptionExcerpt,
    status: task.status,
    status_name: task.statusName,
    status_color: task.statusColor,
    status_position: task.statusPosition,
    status_is_done: flag(task.statusIsDone),
    status_is_archived: flag(task.statusIsArchived),
    priority: task.priority,
    assignee_user_id: task.assigneeUserId,
    assignee_name: task.assigneeName,
    parent_task_id: task.parentTaskId,
    category_id: task.categoryId,
    category_name: task.categoryName,
    category_color: task.categoryColor,
    milestone_id: task.milestoneId,
    milestone_name: task.milestoneName,
    milestone_due_on: task.milestoneDueOn,
    tags: task.tags,
    starts_on: task.startsOn,
    due_on: task.dueOn,
    progress: task.progress,
    source: task.source,
    external_url: task.externalUrl,
    github_issue_url: task.githubIssueUrl,
    backlog_issue_url: task.backlogIssueUrl,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
    completed_at: task.completedAt,
    number: task.number,
    version: task.version,
    task_key: task.taskKey,
  };
}

export function presentTasks(tasks: Task[]): TaskJson[] {
  return tasks.map(presentTask);
}

/**
 * A task as a task's relatives list it: without the links no view of a list reads (the task on its own has them),
 * with its status, category, milestone and assignee named (a few tasks; the project's whole list is ProjectTaskJson).
 */
export type ListedTaskJson = Omit<TaskJson, "external_url" | "backlog_issue_url">;

const unlistedFields: ReadonlySet<string> = new Set(["external_url", "backlog_issue_url"]);

function presentListedTasks(tasks: Task[]): ListedTaskJson[] {
  return tasks.map((task) => defined(taskFields(task), unlistedFields));
}

/** What a project's whole list leaves out besides the links: what its statuses, categories and milestones say. */
const referencedFields = [
  "status_name",
  "status_color",
  "status_position",
  "status_is_done",
  "status_is_archived",
  "category_name",
  "category_color",
  "milestone_name",
  "milestone_due_on",
] as const;

/**
 * A task in a project's whole list (GET /api/projects/:projectId/tasks): by the ids of its status (`status`),
 * category, milestone and assignee only. Their names, colours, places and flags were the same on every task (about
 * 230 B each); clients take them from the project's statuses, categories, milestones and members. Only the name of an
 * assignee who is no longer among the project's members stays (`assignee_name`): the members do not list them.
 */
export type ProjectTaskJson = Omit<ListedTaskJson, (typeof referencedFields)[number] | "assignee_name"> & {
  assignee_name?: string | null;
};

const unreferencedFields: ReadonlySet<string> = new Set([...unlistedFields, ...referencedFields, "assignee_name"]);

/** A project's whole list (see ProjectTaskJson); `memberIds`: the users the project's members list names. */
export function presentProjectTasks(tasks: Task[], memberIds: ReadonlySet<string>): ProjectTaskJson[] {
  return tasks.map((task) => {
    const json: ProjectTaskJson = defined(taskFields(task), unreferencedFields);
    if (task.assigneeUserId && !memberIds.has(task.assigneeUserId)) json.assignee_name = task.assigneeName ?? null;
    return json;
  });
}

/** A task another one is inside, as the breadcrumb above its title names it. */
export type TaskAncestorJson = { id: string; task_key: string | null; title: string };

/**
 * The tasks around a task (GET /api/tasks/:taskId/relatives): the tasks it is inside, outermost first, by id, key and
 * title; its subtasks and its dependencies' tasks as the project's list shows them.
 */
export function presentTaskRelatives(relatives: TaskRelatives) {
  return {
    ancestors: relatives.ancestors.map((task): TaskAncestorJson => ({
      id: task.id,
      task_key: task.taskKey ?? null,
      title: task.title,
    })),
    children: presentListedTasks(relatives.children),
    waits_for: presentListedTasks(relatives.waitsFor),
    blocks: presentListedTasks(relatives.blocks),
  };
}

/**
 * An error whose details carry a task (409 task_version_conflict gives the task as it is now) with that task as
 * JSON; any other error as it is.
 */
export function withPresentedTask(error: unknown): unknown {
  if (!(error instanceof ApplicationError)) return error;
  const task = error.details?.task as Task | undefined;
  if (!task || typeof task !== "object" || !("projectId" in task)) return error;
  return new ApplicationError(error.code, error.status, { ...error.details, task: presentTask(task) });
}

/** A project's status as JSON: snake_case keys, its flags as 0/1, as clients have always read it. */
export type TaskStatusJson = {
  id: string;
  project_id: string;
  name: string;
  color: string;
  position: number;
  is_done: 0 | 1;
  is_archived: 0 | 1;
  is_review: 0 | 1;
  created_at: string;
  updated_at: string;
};

export function presentTaskStatus(status: TaskStatusDefinition): TaskStatusJson {
  return {
    id: status.id,
    project_id: status.projectId,
    name: status.name,
    color: status.color,
    position: status.position,
    is_done: status.isDone ? 1 : 0,
    is_archived: status.isArchived ? 1 : 0,
    is_review: status.isReview ? 1 : 0,
    created_at: status.createdAt,
    updated_at: status.updatedAt,
  };
}

export function presentTaskStatuses(statuses: TaskStatusDefinition[]): TaskStatusJson[] {
  return statuses.map(presentTaskStatus);
}
