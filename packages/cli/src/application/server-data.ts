import { CliError } from "./errors.ts";
import { type ApiClient, apiPath } from "./ports.ts";

/**
 * What the CLI reads from `/api/cli` (docs/api-cli.md), checked for the shape commands rely on: the fields they use
 * are there with the right type, the rest of the server's JSON is passed on untouched. These are checks of the wire,
 * not business rules: what makes a value valid is the server's.
 */
type ServerRecord = Readonly<Record<string, unknown>>;

export type Project = ServerRecord & { id: string; workspaceId: string; name: string };
export type Task = ServerRecord & { id: string; projectId: string; title: string };
export type TaskStatus = ServerRecord & { id: string; name: string };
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

/** Who the token acts as (`GET /me`): the token's user, its organization, and what the token may do. */
export interface Identity {
  user: { id: string; name: string; email: string };
  /** The token's organization; `name` and `role` are null when the server does not give them. */
  organization: { id: string; name: string | null; role: string | null } | null;
  /** `projectIds` null: every project the user can open. Null when the server gives no token part. */
  token: { id: string; accessLevel: string; projectIds: string[] | null } | null;
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/** The token's user, organization and scope (`GET /me`, docs/api-cli.md). Never holds the token. */
export async function readMe(api: ApiClient, signal: AbortSignal): Promise<Identity> {
  const { body } = await api.request({ method: "GET", path: "/me", signal });
  const me = recordWith<ServerRecord & { id: string; email: string }>(body, "the user", ["id", "email"]);
  const user = { id: me.id, name: optionalString(me.name) ?? me.email, email: me.email };
  let token: Identity["token"] = null;
  if (me.token !== undefined && me.token !== null) {
    const raw = recordWith<ServerRecord & { id: string; workspaceId: string; accessLevel: string }>(
      me.token,
      "the token",
      ["id", "workspaceId", "accessLevel"],
    );
    const ids = raw.projectIds;
    if (ids !== null && !(Array.isArray(ids) && ids.every((id) => typeof id === "string"))) {
      throw unexpected("the token's projectIds is not a list of ids");
    }
    token = { id: raw.id, accessLevel: raw.accessLevel, projectIds: ids };
  }
  const workspaces = Array.isArray(me.workspaces) ? me.workspaces.filter(isRecord) : [];
  const workspaceId = token ? (me.token as { workspaceId: string }).workspaceId : optionalString(workspaces[0]?.id);
  const workspace = workspaces.find((candidate) => candidate.id === workspaceId);
  const organization = workspaceId
    ? { id: workspaceId, name: optionalString(workspace?.name), role: optionalString(workspace?.role) }
    : null;
  return { user, organization, token };
}

/** The projects the token's user can open, in the token's organization and projects (`GET /projects`). */
export async function listProjects(api: ApiClient, signal: AbortSignal): Promise<Project[]> {
  const { body } = await api.request({ method: "GET", path: "/projects", signal });
  return listOf<Project>(body, "the project list", ["id", "workspaceId", "name"], 10_000);
}

/** One project (`GET /projects/:id`): its key and organization name a task by its number. */
export async function readProject(api: ApiClient, projectId: string, signal: AbortSignal): Promise<Project> {
  const { body } = await api.request({ method: "GET", path: apiPath("projects", projectId), signal });
  return recordWith<Project>(body, "the project", ["id", "workspaceId", "name"]);
}

/** A project's statuses (`GET /projects/:id/statuses`), in the server's order. */
export async function listStatuses(api: ApiClient, projectId: string, signal: AbortSignal): Promise<TaskStatus[]> {
  const { body } = await api.request({ method: "GET", path: apiPath("projects", projectId, "statuses"), signal });
  return listOf<TaskStatus>(body, "the status list", ["id", "name"], 1_000);
}

/** One task whole, with its description (`GET /tasks/:id`). */
export async function readTask(api: ApiClient, taskId: string, signal: AbortSignal): Promise<Task> {
  const { body } = await api.request({ method: "GET", path: apiPath("tasks", taskId), signal });
  return recordWith<Task>(body, "the task", taskFields);
}

/** One task by its key, `PRO-12` (`GET /workspaces/:id/tasks/:key`); the server reads the key. */
export async function readTaskByKey(
  api: ApiClient,
  workspaceId: string,
  key: string,
  signal: AbortSignal,
): Promise<Task> {
  const { body } = await api.request({ method: "GET", path: apiPath("workspaces", workspaceId, "tasks", key), signal });
  return recordWith<Task>(body, "the task", taskFields);
}

/** A new task in a project (`POST /projects/:id/tasks`): sent once, never retried; the server checks the fields. */
export async function createTask(
  api: ApiClient,
  projectId: string,
  body: Readonly<Record<string, unknown>>,
  signal: AbortSignal,
): Promise<Task> {
  const path = apiPath("projects", projectId, "tasks");
  const response = await api.request({ method: "POST", path, body, signal });
  return recordWith<Task>(response.body, "the new task", taskFields);
}

/**
 * A change of a task (`PATCH /tasks/:id`) made against `expectedVersion`, the version it was read at: when someone
 * changed it since, the server refuses it (409 `task_version_conflict`, exit 6) and nothing is written.
 */
export async function updateTask(
  api: ApiClient,
  taskId: string,
  body: Readonly<Record<string, unknown>>,
  signal: AbortSignal,
): Promise<Task> {
  const response = await api.request({ method: "PATCH", path: apiPath("tasks", taskId), body, signal });
  return recordWith<Task>(response.body, "the changed task", taskFields);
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
    if (comments.length > maxItems) return { comments: comments.slice(0, maxItems), truncated: true };
    if (items.length < pageSize) return { comments, truncated: false };
    if (comments.length >= maxItems) return { comments: comments.slice(0, maxItems), truncated: true };
    before = last;
  }
  return { comments: comments.slice(0, maxItems), truncated: true };
}

/** A new comment on a task (`POST /tasks/:id/comments`, `{ body }` in Markdown): sent once, never retried. */
export async function createTaskComment(
  api: ApiClient,
  taskId: string,
  body: string,
  signal: AbortSignal,
): Promise<TaskComment> {
  const path = apiPath("tasks", taskId, "comments");
  const response = await api.request({ method: "POST", path, body: { body }, signal });
  return recordWith<TaskComment>(response.body, "the new comment", ["id", "createdAt"]);
}

export type WikiPage = ServerRecord & { id: string; projectId: string; title: string };

/** A page of wiki search results: `nextCursor` goes back as `cursor` while `hasMore`. */
export interface WikiSearchPage {
  items: WikiPage[];
  hasMore: boolean;
  nextCursor: string | null;
}

/** The server's largest search page (docs/api-cli.md). */
export const wikiSearchMax = 200;

/**
 * One page of the project's wiki pages whose title or body holds `query` (`GET /projects/:id/wiki/search`), each
 * with an `excerpt` of its body; every page without a query. One request: the next page is the caller's to ask for.
 */
export async function searchWiki(
  api: ApiClient,
  projectId: string,
  options: { query?: string; limit: number; cursor?: string; signal: AbortSignal },
): Promise<WikiSearchPage> {
  const query = {
    limit: options.limit,
    ...(options.query ? { query: options.query } : {}),
    ...(options.cursor ? { cursor: options.cursor } : {}),
  };
  const path = apiPath("projects", projectId, "wiki", "search");
  const { body } = await api.request({ method: "GET", path, query, signal: options.signal });
  if (!isRecord(body)) throw unexpected("the wiki search is not an object");
  const items = listOf<WikiPage>(body.items, "the wiki search", ["id", "projectId", "title"], wikiSearchMax);
  if (typeof body.hasMore !== "boolean") throw unexpected("the wiki search has no hasMore");
  const nextCursor = typeof body.nextCursor === "string" && body.nextCursor ? body.nextCursor : null;
  if (body.hasMore && !nextCursor) throw unexpected("the wiki search has more but no cursor");
  if (nextCursor !== null && nextCursor === options.cursor) throw unexpected("the wiki search does not advance");
  return { items, hasMore: body.hasMore, nextCursor };
}

/** One wiki page whole, with `bodyMarkdown` (`GET /wiki/:id`). */
export async function readWikiPage(api: ApiClient, pageId: string, signal: AbortSignal): Promise<WikiPage> {
  const { body } = await api.request({ method: "GET", path: apiPath("wiki", pageId), signal });
  return recordWith<WikiPage>(body, "the wiki page", ["id", "projectId", "title"]);
}
