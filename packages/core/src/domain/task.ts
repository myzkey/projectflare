import { type Integer, parseInteger } from "./values";

export type TaskStatus = string;

export type TaskPriority = "low" | "medium" | "high" | "urgent";

/** Every priority, lowest first. */
export const taskPriorities = ["low", "medium", "high", "urgent"] as const satisfies readonly TaskPriority[];

export type TaskStatusDefinition = {
  id: string;
  project_id: string;
  name: string;
  color: string;
  position: number;
  is_done: number;
  is_archived: number;
  created_at: string;
  updated_at: string;
};

/** A status a new project starts with: its id within the project, how it shows, its place and what it means. */
export type NewTaskStatus = Pick<
  TaskStatusDefinition,
  "id" | "name" | "color" | "position" | "is_done" | "is_archived"
>;

/**
 * The statuses every new project starts with, in board order: three open ones, Done (finishes a task) and Archived
 * (puts it away). A project may rename, recolour, reorder or add to them afterwards.
 */
export function defaultTaskStatuses(): NewTaskStatus[] {
  return [
    { id: "todo", name: "Todo", color: "#64748b", position: 1, is_done: 0, is_archived: 0 },
    { id: "in_progress", name: "In Progress", color: "#2563eb", position: 2, is_done: 0, is_archived: 0 },
    { id: "review", name: "Review", color: "#d97706", position: 3, is_done: 0, is_archived: 0 },
    { id: "done", name: "Done", color: "#16a34a", position: 4, is_done: 1, is_archived: 0 },
    { id: "archived", name: "Archived", color: "#6b7280", position: 5, is_done: 0, is_archived: 1 },
  ];
}

/** What makes a status finish or put away a task: 0/1 as stored, or booleans. */
export type TaskStatusFlags = { is_done: number | boolean; is_archived: number | boolean };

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
  return !status || (!Number(status.is_done) && !Number(status.is_archived));
}

/** `isOpenTask` for a task given the project's statuses (a status not among them is no longer defined). */
export function isOpenTaskIn(task: { status: TaskStatus }, statuses: readonly (TaskStatusFlags & { id: string })[]) {
  return isOpenTask(statuses.find((status) => status.id === task.status) ?? null);
}

export type Task = {
  id: string;
  project_id: string;
  title: string;
  /** Null in a project's task list (see description_excerpt): only a task read on its own carries it. */
  description: string | null;
  /** In a project's task list: the start of the description (taskDescriptionExcerptLength characters), or null. */
  description_excerpt?: string | null;
  status: TaskStatus;
  status_name?: string | null;
  status_color?: string | null;
  status_position?: number | null;
  status_is_done?: number | null;
  status_is_archived?: number | null;
  priority: TaskPriority;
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
  /** When it last entered a done status. */
  completed_at?: string | null;
  /** Its number within the project, counted from 1 (see task_key). */
  number?: number | null;
  /** Raised by every update; an update applies only to the version it read (optimistic concurrency). */
  version?: number;
  /** The project's key and the task's number, e.g. "PF-142": how people refer to it. */
  task_key?: string | null;
};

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
  startsOn?: string | null;
  dueOn?: string | null;
  progress?: number | null;
  source?: string | null;
  externalUrl?: string | null;
  githubIssueUrl?: string | null;
  backlogIssueUrl?: string | null;
  now: string;
}): Task {
  return {
    id: input.id,
    project_id: input.projectId,
    title: input.title?.trim() || "Untitled task",
    description: input.description || null,
    status: input.status || "todo",
    priority: normalizePriority(input.priority),
    assignee_user_id: input.assigneeUserId || null,
    parent_task_id: input.parentTaskId || null,
    category_id: input.categoryId || null,
    milestone_id: input.milestoneId || null,
    tags: normalizeTags(input.tags),
    starts_on: input.startsOn || null,
    due_on: input.dueOn || null,
    progress: clamp(input.progress ?? 0, 0, 100),
    source: input.source || "app",
    external_url: input.externalUrl || null,
    github_issue_url: input.githubIssueUrl || null,
    backlog_issue_url: input.backlogIssueUrl || null,
    created_at: input.now,
    updated_at: input.now,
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
