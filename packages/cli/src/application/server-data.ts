import { CliError } from "./errors.ts";
import { type ApiClient, apiPath } from "./ports.ts";

/**
 * What the CLI reads from `/api/cli` (docs/api-cli.md), checked for the shape commands rely on: the fields they use
 * are there with the right type, the rest of the server's JSON is passed on untouched. These are checks of the wire,
 * not business rules: what makes a value valid is the server's.
 */
export type ServerRecord = Readonly<Record<string, unknown>>;

export type Project = ServerRecord & { id: string; workspaceId: string; name: string };
export type Task = ServerRecord & { id: string; projectId: string; title: string };
export type TaskComment = ServerRecord & { id: string; createdAt: string };

function unexpected(what: string): CliError {
  return new CliError("invalid_response", `The server's answer is not what the CLI expects: ${what}.`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function recordWith<T extends ServerRecord>(value: unknown, what: string, fields: readonly string[]): T {
  if (!isRecord(value)) throw unexpected(`${what} is not an object`);
  for (const field of fields) {
    if (typeof value[field] !== "string" || value[field] === "") throw unexpected(`${what} has no ${field}`);
  }
  return value as T;
}

function listOf<T extends ServerRecord>(value: unknown, what: string, fields: readonly string[], max: number): T[] {
  if (!Array.isArray(value)) throw unexpected(`${what} is not a list`);
  if (value.length > max) throw unexpected(`${what} has more than ${max} items`);
  return value.map((item, index) => recordWith<T>(item, `${what}[${index}]`, fields));
}

/** The projects the token's user can open, in the token's organization and projects (`GET /projects`). */
export async function listProjects(api: ApiClient, signal: AbortSignal): Promise<Project[]> {
  const { body } = await api.request({ method: "GET", path: "/projects", signal });
  return listOf<Project>(body, "the project list", ["id", "workspaceId", "name"], 10_000);
}

/** The server's own bound on a project's tasks (docs/limits.md); a longer list is not one the CLI trusts. */
const maxTasks = 10_000;

export interface TaskList {
  tasks: Task[];
  /** Pass it as `since` next time to read only what changed; null when the server gave none. */
  cursor: string | null;
  /** True when these are the changes since the cursor given, false when this is the whole list. */
  changesOnly: boolean;
}

/**
 * A project's tasks (`GET /projects/:id/tasks`, without descriptions). The server gives the whole list in one answer,
 * with `x-task-cursor`; with `since` (that cursor) it gives only the tasks written since and the next cursor, or
 * `{ reset: true }` when the list must be read whole again, which this then does. At most 10,000 tasks.
 */
export async function readTaskList(
  api: ApiClient,
  projectId: string,
  options: { since?: string | null; signal: AbortSignal },
): Promise<TaskList> {
  const path = apiPath("projects", projectId, "tasks");
  const { signal } = options;
  if (options.since) {
    const { body } = await api.request({ method: "GET", path, query: { changedSince: options.since }, signal });
    if (!isRecord(body) || typeof body.reset !== "boolean") throw unexpected("the task changes have no reset");
    if (!body.reset) {
      if (typeof body.cursor !== "string" || !body.cursor) throw unexpected("the task changes have no cursor");
      return {
        tasks: listOf<Task>(body.tasks, "the task changes", taskFields, maxTasks),
        cursor: body.cursor,
        changesOnly: true,
      };
    }
  }
  const response = await api.request({ method: "GET", path, signal });
  const tasks = listOf<Task>(response.body, "the task list", taskFields, maxTasks);
  return { tasks, cursor: response.header("x-task-cursor") || null, changesOnly: false };
}

const taskFields = ["id", "projectId", "title"] as const;

export interface CommentPage {
  /** Newest first. */
  comments: TaskComment[];
  /** True when `maxItems` were read and older comments may follow. */
  truncated: boolean;
}

/**
 * A task's comments, newest first, page by page (`?limit=&before=<createdAt>&beforeId=<id>` of the last one), until
 * a page is short or `maxItems` (default 200, at most 1,000) are read. Pages are 50, the server's largest.
 */
export async function listTaskComments(
  api: ApiClient,
  taskId: string,
  options: { maxItems?: number; signal: AbortSignal },
): Promise<CommentPage> {
  const pageSize = 50;
  const maxItems = Math.min(Math.max(Math.floor(options.maxItems ?? 200), 1), 1_000);
  const path = apiPath("tasks", taskId, "comments");
  const comments: TaskComment[] = [];
  let before: TaskComment | undefined;
  for (let page = 0; page < Math.ceil(maxItems / pageSize) + 1; page++) {
    const query = before ? { limit: pageSize, before: before.createdAt, beforeId: before.id } : { limit: pageSize };
    const { body } = await api.request({ method: "GET", path, query, signal: options.signal });
    const items = listOf<TaskComment>(body, "the comment page", ["id", "createdAt"], pageSize);
    const last = items.at(-1);
    // A cursor that does not move would page forever.
    if (before && last && last.id === before.id) throw unexpected("the comment pages do not advance");
    comments.push(...items);
    if (items.length < pageSize) return { comments, truncated: false };
    if (comments.length >= maxItems) return { comments: comments.slice(0, maxItems), truncated: true };
    before = last;
  }
  return { comments: comments.slice(0, maxItems), truncated: true };
}
