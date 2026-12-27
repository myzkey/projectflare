import { type CalendarDate, type Integer, parseInteger } from "./values";

export type TaskStatus = string;

export type TaskPriority = "low" | "medium" | "high" | "urgent";

/** Every priority, lowest first. */
export const taskPriorities = ["low", "medium", "high", "urgent"] as const satisfies readonly TaskPriority[];

/**
 * A status as the project defines it (a column of its board): plain values and real booleans, independent of how a
 * database stores it (the repositories map their rows to it) or how HTTP and MCP show it (a presenter gives today's
 * JSON). `isDone`: a task in it is finished; `isArchived`: a task in it is put away.
 */
export type TaskStatusDefinition = {
  id: string;
  projectId: string;
  name: string;
  color: string;
  position: number;
  isDone: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
};

/** A status a new project starts with: its id within the project, how it shows, its place and what it means. */
export type NewTaskStatus = Pick<TaskStatusDefinition, "id" | "name" | "color" | "position" | "isDone" | "isArchived">;

/**
 * The statuses every new project starts with, in board order: three open ones, Done (finishes a task) and Archived
 * (puts it away). A project may rename, recolour, reorder or add to them afterwards.
 */
export function defaultTaskStatuses(): NewTaskStatus[] {
  return [
    { id: "todo", name: "Todo", color: "#64748b", position: 1, isDone: false, isArchived: false },
    { id: "in_progress", name: "In Progress", color: "#2563eb", position: 2, isDone: false, isArchived: false },
    { id: "review", name: "Review", color: "#d97706", position: 3, isDone: false, isArchived: false },
    { id: "done", name: "Done", color: "#16a34a", position: 4, isDone: true, isArchived: false },
    { id: "archived", name: "Archived", color: "#6b7280", position: 5, isDone: false, isArchived: true },
  ];
}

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
  /** Null in a project's task list (see descriptionExcerpt): only a task read on its own carries it. */
  description: string | null;
  /** In a project's task list: the start of the description (taskDescriptionExcerptLength characters), or null. */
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
export type TaskFieldName = keyof typeof taskFieldKeys;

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
