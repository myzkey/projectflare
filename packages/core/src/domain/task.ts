import { ApplicationError } from "./errors";
import type { TaskStatusDefinition } from "./task-status";
import { type CalendarDate, type Integer, parseBoolean, parseInteger, parseName } from "./values";

export {
  defaultTaskStatusColor,
  defaultTaskStatuses,
  isReviewStatus,
  type NewTaskStatus,
  type TaskStatusDefinition,
} from "./task-status";

export type TaskStatus = string;

export type TaskPriority = "low" | "medium" | "high" | "urgent";

/** Every priority, lowest first. */
export const taskPriorities = ["low", "medium", "high", "urgent"] as const satisfies readonly TaskPriority[];

/** What makes a status finish or put away a task. */
export type TaskStatusFlags = { isDone: boolean; isArchived: boolean };

/**
 * Whether a task is open: the one definition of "open task" every list, count and scan uses (my tasks, the
 * projects' open and overdue counts, a member's open tasks, the overdue automation scan, the period report,
 * `skip_if_open` of a recurrence). A task is open when its status is neither done nor archived. A task whose
 * status is no longer defined (`status` null: the project deleted it) is open, as the board shows it.
 *
 * A repository that filters or counts open tasks in its query implements exactly this: the task's status joined by
 * (project, id) with a LEFT JOIN, and `status IS NULL OR (is_done = 0 AND is_archived = 0)`.
 */
export function isOpenTask(status: TaskStatusFlags | null | undefined): boolean {
  return !status || (!status.isDone && !status.isArchived);
}

/** `isOpenTask` for a task given the project's statuses (a status not among them is no longer defined). */
export function isOpenTaskIn(task: { status: TaskStatus }, statuses: readonly (TaskStatusFlags & { id: string })[]) {
  return isOpenTask(statuses.find((status) => status.id === task.status) ?? null);
}

/**
 * A project's statuses have names of their own (the database keeps them unique): another status by the same name,
 * whatever its case, is refused with an error the screen can explain, rather than failing as it is written.
 */
export function checkTaskStatusName(statuses: TaskStatusDefinition[], name: string, statusId: string | null) {
  const taken = statuses.some(
    (status) => status.id !== statusId && status.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );
  if (taken) throw new ApplicationError("task_status_name_taken", 409);
}

/** The most statuses a project has (its board's columns). */
export const maxTaskStatusesPerProject = 50;

export const taskStatusLimitReached = () =>
  new ApplicationError("task_status_limit_reached", 409, {
    limit: "taskStatusesPerProject",
    max: maxTaskStatusesPerProject,
  });
/** The longest status name, in characters. */
export const taskStatusNameMaxLength = 60;

export const parseTaskStatusName = (value: unknown) =>
  parseName(value, { field: "name", max: taskStatusNameMaxLength });
/** A flag sent as true or false; left out (or null) keeps `fallback`. */
export const parseTaskStatusFlag = (value: unknown, field: string, fallback: boolean): boolean =>
  value === undefined || value === null ? fallback : parseBoolean(value, { field });

/**
 * Whether a task is overdue: open (`isOpenTask`, given its status's flags; null when no longer defined) and due
 * (a YYYY-MM-DD calendar day) before `today` (YYYY-MM-DD). Calendar days compare as strings, in no time zone.
 */
export function isOverdue(dueOn: string | null, today: string, status: TaskStatusFlags | null): boolean {
  return dueOn !== null && dueOn < today && isOpenTask(status);
}

/**
 * The progress a status change gives a task, or null when it leaves the progress as it is: moving into a done status
 * completes the task (100), and moving out of one reopens it (a progress of 100 goes back to 0). An update that sets
 * the progress itself keeps its own.
 */
export function progressAfterStatusChange(
  task: { status: TaskStatus; progress: number },
  nextStatus: TaskStatus,
  statuses: readonly { id: string; isDone: boolean }[],
): number | null {
  if (nextStatus === task.status) return null;
  const isDone = (id: string) => Boolean(statuses.find((status) => status.id === id)?.isDone);
  if (isDone(nextStatus)) return 100;
  if (isDone(task.status) && task.progress === 100) return 0;
  return null;
}

/**
 * A task as the domain sees it: plain values, real booleans and dates as CalendarDate, independent of how a database
 * stores it (the repositories map their rows to it) or how HTTP and MCP show it (a presenter gives today's JSON).
 *
 * The fields marked "read with the task" come from what the task points at (its status, assignee, category,
 * milestone): a repository fills them when it reads a task (null when the thing pointed at is gone), a task made by
 * `createTask` and not yet read back leaves them out (undefined).
 */
export type Task = {
  id: string;
  projectId: string;
  title: string;
  /** Null in the lists of tasks (a project's, the search, across projects): only a task read on its own carries it. */
  description: string | null;
  /** In the search's results: the start of the description (taskDescriptionExcerptLength characters), or null. */
  descriptionExcerpt?: string | null;
  status: TaskStatus;
  /** Read with the task: its status as the project defines it (null: the project no longer has the status). */
  statusName?: string | null;
  statusColor?: string | null;
  statusPosition?: number | null;
  statusIsDone?: boolean | null;
  statusIsArchived?: boolean | null;
  priority: TaskPriority;
  assigneeUserId: string | null;
  /** Read with the task. */
  assigneeName?: string | null;
  parentTaskId: string | null;
  categoryId: string | null;
  /** Read with the task. */
  categoryName?: string | null;
  categoryColor?: string | null;
  milestoneId: string | null;
  /** Read with the task. */
  milestoneName?: string | null;
  milestoneDueOn?: CalendarDate | null;
  tags: string[];
  startsOn: CalendarDate | null;
  dueOn: CalendarDate | null;
  progress: number;
  source: string | null;
  externalUrl: string | null;
  githubIssueUrl: string | null;
  backlogIssueUrl: string | null;
  createdAt: string;
  updatedAt: string;
  /** When it last entered a done status. */
  completedAt?: string | null;
  /** Its number within the project, counted from 1 (see taskKey). */
  number?: number | null;
  /** Raised by every update; an update applies only to the version it read (optimistic concurrency). */
  version?: number;
  /** The project's key and the task's number, e.g. "PF-142": how people refer to it. */
  taskKey?: string | null;
};

/**
 * The task's fields under the names history events, automation conditions and notification templates use (stored in
 * rules and events, so they stay as they are): the Task property each one is.
 */
export const taskFieldKeys = {
  id: "id",
  title: "title",
  description: "description",
  status: "status",
  priority: "priority",
  assignee_user_id: "assigneeUserId",
  starts_on: "startsOn",
  due_on: "dueOn",
  progress: "progress",
  parent_task_id: "parentTaskId",
  category_id: "categoryId",
  milestone_id: "milestoneId",
  tags: "tags",
} as const satisfies Record<string, keyof Task>;

/** The highest version a task reaches: a PostgreSQL integer column's limit. */
export const maxTaskVersion = 2_147_483_647;

/**
 * The version an edit was made against (`expectedVersion`): a whole number from 1, or none (null: the change applies
 * to the task as it is). Left out, null and "" are none; a number sent as text ("3", from a form) is read as one.
 * Anything else is `400 invalid_expected_version`.
 */
export function parseTaskVersion(value: unknown): Integer | null {
  if (value === undefined || value === null || value === "") return null;
  const version = typeof value === "string" ? Number(value) : value;
  return parseInteger(version, {
    field: "expectedVersion",
    min: 1,
    max: maxTaskVersion,
    code: "invalid_expected_version",
  });
}

export function normalizePriority(value: unknown): TaskPriority {
  return value === "low" || value === "medium" || value === "high" || value === "urgent" ? value : "medium";
}

export function createTask(input: {
  id: string;
  projectId: string;
  title?: string | null;
  description?: string | null;
  status?: TaskStatus | null;
  priority?: unknown;
  assigneeUserId?: string | null;
  parentTaskId?: string | null;
  categoryId?: string | null;
  milestoneId?: string | null;
  tags?: unknown;
  startsOn?: CalendarDate | "" | null;
  dueOn?: CalendarDate | "" | null;
  progress?: number | null;
  source?: string | null;
  externalUrl?: string | null;
  githubIssueUrl?: string | null;
  backlogIssueUrl?: string | null;
  now: string;
}): Task {
  return {
    id: input.id,
    projectId: input.projectId,
    title: input.title?.trim() || "Untitled task",
    description: input.description || null,
    status: input.status || "todo",
    priority: normalizePriority(input.priority),
    assigneeUserId: input.assigneeUserId || null,
    parentTaskId: input.parentTaskId || null,
    categoryId: input.categoryId || null,
    milestoneId: input.milestoneId || null,
    tags: normalizeTags(input.tags),
    startsOn: input.startsOn || null,
    dueOn: input.dueOn || null,
    progress: clamp(input.progress ?? 0, 0, 100),
    source: input.source || "app",
    externalUrl: input.externalUrl || null,
    githubIssueUrl: input.githubIssueUrl || null,
    backlogIssueUrl: input.backlogIssueUrl || null,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/**
 * How many tags a task keeps (the first ones; more are dropped) and the longest tag in characters (a longer one is
 * refused: checkTaskValues for REST and MCP, a row error for an import, template_tag_too_long for a template).
 */
export const taskTagLimits = { count: 12, length: 50 } as const;

/** The tags as sent, a list or "a, b": trimmed, blanks dropped, before duplicates are removed or any is dropped. */
export function splitTags(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return raw.map((tag) => String(tag).trim()).filter(Boolean);
}

/** True when one of the tags (a list or "a, b") is longer than taskTagLimits.length. */
export function hasTooLongTag(value: unknown): boolean {
  return splitTags(value).some((tag) => tag.length > taskTagLimits.length);
}

export function normalizeTags(value: unknown): string[] {
  return [...new Set(splitTags(value))].slice(0, taskTagLimits.count);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}
