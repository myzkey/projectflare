import type {
  AccessUser,
  AnnouncementList,
  AiActivity,
  AiActivitySettings,
  AiSession,
  AiSessionQuery,
  AiTaskActivity,
  ApiToken,
  CursorPage,
  CustomEmoji,
  Attachment,
  AutomationRule,
  AutomationRun,
  CreatedApiToken,
  GitHubEvent,
  GitHubRepository,
  GitHubWebhook,
  InboxNotification,
  InboxPage,
  InstalledPlugin,
  Invitation,
  InvitationPreview,
  InvitationResult,
  MemberProfile,
  Notification,
  NotificationChannel,
  OnboardingState,
  PluginDescriptor,
  Project,
  ProjectMember,
  ProjectMetrics,
  ProjectRole,
  ProjectTaskFigures,
  SystemUpdateOverview,
  VersionReportOverview,
  ReferencedTask,
  Task,
  TaskComment,
  TaskDependency,
  TaskDependencyEdge,
  TaskEvent,
  TaskRelatives,
  TaskTimelineItem,
  ProjectExportManifest,
  Milestone,
  TaskCategory,
  TaskChanges,
  TaskTemplate,
  TaskTemplateBody,
  TaskBody,
  TaskUpdateBody,
  TaskStatusBody,
  ProjectBody,
  WikiPageBody,
  GitHubRepositoryBody,
  WebhookEndpointBody,
  NotificationChannelBody,
  InstallPluginBody,
  Recurrence,
  RecurrenceBody,
  RecurrenceRule,
  RecurrenceRun,
  TaskRecurrenceSource,
  ProjectExportPage,
  TaskImportResult,
  TaskImportRow,
  TaskStatusDefinition,
  WebhookEndpoint,
  WikiPage,
  WikiPageSummary,
  WikiRevision,
  Workspace,
  WorkspaceMember,
  WorkspaceRole,
  SavedView,
  SavedViewBody,
  ProjectReport,
} from "./types";

/** A failed API call. `code` is the server's error code, e.g. "forbidden" or "last_owner". */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    path: string,
    /** The rest of the error body (snake_case), e.g. the current revision on a 409. */
    readonly details: Record<string, unknown> = {},
  ) {
    super(`Request failed: ${path} (${code})`);
  }
}

/**
 * The key of a failure's message among a namespace's `errors`: the failure's code when `codes` lists it (the codes
 * the namespace has words for), "failed" for anything else.
 */
export function knownErrorKey<const Code extends string>(
  codes: readonly Code[],
  failure: unknown,
): `errors.${Code | "failed"}` {
  const code = failure instanceof ApiError ? failure.code : null;
  return `errors.${codes.find((known) => known === code) ?? "failed"}`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  return (await requestWithHeaders<T>(path, init)).body;
}

/**
 * A request's JSON answer with the answer's headers. A request that reaches no server (offline, the connection cut)
 * fails as `network_error`, status 0: fetch's own text for it differs by browser ("Failed to fetch", "Load failed")
 * and says nothing to the reader. A cancelled request keeps its own error.
 */
async function requestWithHeaders<T>(
  path: string,
  init?: RequestInit,
  /** "asSent" keeps the answer's own keys, for an answer that is shown or copied as the API gives it. */
  keys: "snake" | "asSent" = "snake",
): Promise<{ body: T; headers: Headers }> {
  const response = await fetch(path, init).catch((error: unknown) => {
    throw error instanceof TypeError ? new ApiError("network_error", 0, path) : error;
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ({ error?: string } & Record<string, unknown>) | null;
    const { error, ...details } = (snakeCaseKeys(body ?? {}) ?? {}) as { error?: string } & Record<string, unknown>;
    throw new ApiError(error ?? "request_failed", response.status, path, details);
  }
  if (response.status === 204) return { body: undefined as T, headers: response.headers };
  const body = await response.json();
  return { body: (keys === "asSent" ? body : snakeCaseKeys(body)) as T, headers: response.headers };
}

function deleteJson<T>(path: string): Promise<T> {
  return requestJson<T>(path, { method: "DELETE" });
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(camelCaseKeys(body)),
  });
}

function putJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(camelCaseKeys(body)),
  });
}

function patchJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(camelCaseKeys(body)),
  });
}

async function postForm<T>(path: string, body: FormData): Promise<T> {
  return requestJson<T>(path, {
    method: "POST",
    body,
  });
}

function camelCaseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelCaseKeys);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [toCamelCase(key), camelCaseKeys(child)]));
}

/**
 * Renames camelCase keys to snake_case, deeply: every answer goes through it (a project's list can hold 10,000 tasks),
 * so it uses plain loops and remembers converted keys, as the server's rename does (presentation/http/responses.ts).
 */
function snakeCaseKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (let index = 0; index < value.length; index++) out.push(snakeCaseKeys(value[index]));
    return out;
  }
  if (!isPlainObject(value)) return value;
  const out: Record<string, unknown> = {};
  const keys = Object.keys(value);
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index]!;
    const renamed = toSnakeCase(key);
    const child = snakeCaseKeys(value[key]);
    // "__proto__" has no capital to rename: it stays a key of its own, as JSON.parse made it, not the prototype.
    if (renamed === "__proto__")
      Object.defineProperty(out, renamed, { value: child, enumerable: true, writable: true, configurable: true });
    else out[renamed] = child;
  }
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}

function toCamelCase(key: string): string {
  return key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

// Keys come mostly from field names, but nested JSON (a view's state, a plugin's settings) can carry any key: bound
// the cache.
const snakeCaseCacheLimit = 4096;
const snakeCaseCache = new Map<string, string>();

/** Same result as key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`): A–Z only, each after an underscore. */
function toSnakeCase(key: string): string {
  const cached = snakeCaseCache.get(key);
  if (cached !== undefined) return cached;
  let result = "";
  let start = 0;
  for (let index = 0; index < key.length; index++) {
    const code = key.charCodeAt(index);
    if (code >= 65 && code <= 90) {
      result += `${key.slice(start, index)}_${String.fromCharCode(code + 32)}`;
      start = index + 1;
    }
  }
  result = start === 0 ? key : result + key.slice(start);
  if (snakeCaseCache.size >= snakeCaseCacheLimit) snakeCaseCache.clear();
  snakeCaseCache.set(key, result);
  return result;
}

/** Identifies the last item already shown; the server returns items older than it. */
export type PageCursor = { createdAt: string; id: string };

function pageQuery(limit: number, before?: PageCursor | null) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (before) {
    params.set("before", before.createdAt);
    params.set("beforeId", before.id);
  }
  return params.toString();
}

export type Page<T> = { items: T[]; hasMore: boolean };

/**
 * Loads one page of a newest-first list. It asks for one extra item to know whether more remain.
 * Pass the last item already shown to get the page after it.
 */
export async function loadPage<T extends { id: string; created_at: string }>(
  fetchPage: (limit: number, before: PageCursor | null) => Promise<T[]>,
  pageSize: number,
  after?: T | null,
): Promise<Page<T>> {
  const items = await fetchPage(pageSize + 1, after ? { createdAt: after.created_at, id: after.id } : null);
  return { items: items.slice(0, pageSize), hasMore: items.length > pageSize };
}

export const api = {
  me: () => requestJson<AccessUser>("/api/me"),
  updateMe: (body: { name: string }) => patchJson<AccessUser>("/api/me", body),
  workspaces: () => requestJson<Workspace[]>("/api/workspaces"),
  workspace: (workspaceId: string) => requestJson<Workspace>(`/api/workspaces/${workspaceId}`),
  updateWorkspace: (workspaceId: string, body: { name: string }) =>
    patchJson<Workspace>(`/api/workspaces/${workspaceId}`, body),
  /** Open and overdue tasks of each project the caller can open; `today` is their date (YYYY-MM-DD). */
  projectTaskFigures: (workspaceId: string, today: string) =>
    requestJson<ProjectTaskFigures[]>(`/api/workspaces/${workspaceId}/task-figures?today=${encodeURIComponent(today)}`),
  /**
   * Tasks across the projects the caller can see: assignee "me" (default), "any" or a user id; status "open" or
   * "all". Without their descriptions (null): a project's own list has them.
   */
  workspaceTasks: (
    workspaceId: string,
    filter: { assignee?: string; status?: "open" | "all"; limit?: number } = {},
  ) => {
    const params = new URLSearchParams();
    if (filter.assignee) params.set("assignee", filter.assignee);
    if (filter.status) params.set("status", filter.status);
    if (filter.limit) params.set("limit", String(filter.limit));
    const query = params.size ? `?${params}` : "";
    return requestJson<{ tasks: Task[]; truncated: boolean }>(`/api/workspaces/${workspaceId}/tasks${query}`);
  },
  workspaceMembers: (workspaceId: string) => requestJson<WorkspaceMember[]>(`/api/workspaces/${workspaceId}/members`),
  workspaceMember: (workspaceId: string, userId: string) =>
    requestJson<MemberProfile>(`/api/workspaces/${workspaceId}/members/${encodeURIComponent(userId)}`),
  changeWorkspaceRole: (workspaceId: string, userId: string, role: WorkspaceRole) =>
    patchJson<WorkspaceMember>(`/api/workspaces/${workspaceId}/members/${encodeURIComponent(userId)}`, { role }),
  removeWorkspaceMember: (workspaceId: string, userId: string) =>
    deleteJson<void>(`/api/workspaces/${workspaceId}/members/${encodeURIComponent(userId)}`),
  /** The signed-in person leaves the organization (refused with `last_owner` for its only owner). */
  leaveWorkspace: (workspaceId: string) => postJson<void>(`/api/workspaces/${workspaceId}/leave`, {}),
  invitations: (workspaceId: string) => requestJson<Invitation[]>(`/api/workspaces/${workspaceId}/invitations`),
  invite: (
    workspaceId: string,
    body: { email: string; role: "admin" | "member"; projectId?: string | null; projectRole?: ProjectRole | null },
  ) => postJson<InvitationResult>(`/api/workspaces/${workspaceId}/invitations`, body),
  resendInvitation: (invitationId: string) =>
    postJson<InvitationResult>(`/api/invitations/${encodeURIComponent(invitationId)}/resend`, {}),
  revokeInvitation: (invitationId: string) => deleteJson<void>(`/api/invitations/${encodeURIComponent(invitationId)}`),
  invitationPreview: (token: string) => requestJson<InvitationPreview>(`/api/invite/${encodeURIComponent(token)}`),
  acceptInvitation: (token: string) =>
    postJson<{ workspace_id: string; project_id: string | null }>(
      `/api/invite/${encodeURIComponent(token)}/accept`,
      {},
    ),
  /**
   * Changes the project's name, key, description or period; dates given as null are cleared. A new key renames
   * the keys of all its tasks.
   */
  updateProject: (
    projectId: string,
    body: {
      name?: string;
      key?: string;
      icon?: string | null;
      color?: string | null;
      description?: string;
      startsOn?: string | null;
      dueOn?: string | null;
    },
  ) => patchJson<Project>(`/api/projects/${projectId}`, body),
  projectMembers: (projectId: string) => requestJson<ProjectMember[]>(`/api/projects/${projectId}/members`),
  addProjectMember: (projectId: string, userId: string, role: ProjectRole) =>
    postJson<ProjectMember[]>(`/api/projects/${projectId}/members`, { userId, role }),
  changeProjectRole: (projectId: string, userId: string, role: ProjectRole) =>
    patchJson<ProjectMember[]>(`/api/projects/${projectId}/members/${encodeURIComponent(userId)}`, { role }),
  removeProjectMember: (projectId: string, userId: string) =>
    deleteJson<ProjectMember[]>(`/api/projects/${projectId}/members/${encodeURIComponent(userId)}`),
  projects: (workspaceId: string) => requestJson<Project[]>(`/api/workspaces/${workspaceId}/projects`),
  createProject: (workspaceId: string, body: ProjectBody & { name: string }) =>
    postJson<Project>(`/api/workspaces/${workspaceId}/projects`, body),
  /**
   * The project's tasks without their descriptions (null), and the cursor their changes can be read from with
   * taskChanges (null: read the list whole again).
   */
  tasks: async (projectId: string): Promise<{ tasks: Task[]; cursor: string | null }> => {
    const { body, headers } = await requestWithHeaders<Task[]>(`/api/projects/${projectId}/tasks`);
    return { tasks: body, cursor: headers.get("x-task-cursor") };
  },
  /** The project's tasks written since `cursor`, and the next cursor; `reset`: read the list whole instead. */
  taskChanges: (projectId: string, cursor: string) =>
    requestJson<TaskChanges>(`/api/projects/${projectId}/tasks?changedSince=${encodeURIComponent(cursor)}`),
  /** One task, with its whole description. */
  task: (taskId: string) => requestJson<Task>(`/api/tasks/${taskId}`),
  /** The tasks around a task: what its page shows of the others without reading the project's list. */
  taskRelatives: (taskId: string) => requestJson<TaskRelatives>(`/api/tasks/${taskId}/relatives`),
  createTask: (projectId: string, body: TaskBody) => postJson<Task>(`/api/projects/${projectId}/tasks`, body),
  updateTask: (taskId: string, body: TaskUpdateBody) => patchJson<Task>(`/api/tasks/${taskId}`, body),
  /** One change to several tasks of a project (at most 100). */
  updateTasks: (projectId: string, taskIds: string[], patch: TaskBody) =>
    patchJson<Task[]>(`/api/projects/${projectId}/tasks`, { taskIds, patch }),
  /** The project's milestones, by due date (undated last), with their tasks counted. */
  milestones: (projectId: string) => requestJson<Milestone[]>(`/api/projects/${projectId}/milestones`),
  createMilestone: (projectId: string, body: { name: string; dueOn: string | null }) =>
    postJson<Milestone>(`/api/projects/${projectId}/milestones`, body),
  /** Renames a milestone or changes its date (null clears it); what is left out stays. */
  updateMilestone: (projectId: string, milestoneId: string, body: { name?: string; dueOn?: string | null }) =>
    patchJson<Milestone>(`/api/projects/${projectId}/milestones/${milestoneId}`, body),
  /** Removes a milestone; its tasks stay, in no milestone. */
  deleteMilestone: (projectId: string, milestoneId: string) =>
    deleteJson<void>(`/api/projects/${projectId}/milestones/${milestoneId}`),
  /** The project's task categories, by name, with their tasks counted. */
  categories: (projectId: string) => requestJson<TaskCategory[]>(`/api/projects/${projectId}/categories`),
  createCategory: (projectId: string, body: { name: string; color?: string }) =>
    postJson<TaskCategory>(`/api/projects/${projectId}/categories`, body),
  /** Renames a category or changes its colour; what is left out stays. */
  updateCategory: (projectId: string, categoryId: string, body: { name?: string; color?: string }) =>
    patchJson<TaskCategory>(`/api/projects/${projectId}/categories/${categoryId}`, body),
  /** Removes a category; its tasks stay, in no category. */
  deleteCategory: (projectId: string, categoryId: string) =>
    deleteJson<void>(`/api/projects/${projectId}/categories/${categoryId}`),
  /** The project's task templates, in their order. */
  taskTemplates: (projectId: string) => requestJson<TaskTemplate[]>(`/api/projects/${projectId}/task-templates`),
  createTaskTemplate: (projectId: string, body: TaskTemplateBody & { name: string }) =>
    postJson<TaskTemplate>(`/api/projects/${projectId}/task-templates`, body),
  /** Changes a template; what is left out stays. */
  updateTaskTemplate: (projectId: string, templateId: string, body: TaskTemplateBody) =>
    patchJson<TaskTemplate>(`/api/projects/${projectId}/task-templates/${templateId}`, body),
  deleteTaskTemplate: (projectId: string, templateId: string) =>
    deleteJson<void>(`/api/projects/${projectId}/task-templates/${templateId}`),
  /** Puts the templates in this order (every one of them, once). */
  reorderTaskTemplates: (projectId: string, ids: string[]) =>
    putJson<TaskTemplate[]>(`/api/projects/${projectId}/task-templates/order`, { ids }),
  /** The project's recurring tasks, each with its latest run. */
  recurrences: (projectId: string) => requestJson<Recurrence[]>(`/api/projects/${projectId}/recurrences`),
  createRecurrence: (
    projectId: string,
    body: RecurrenceBody & { template_id: string; rule: RecurrenceRule; timezone: string },
  ) => postJson<Recurrence>(`/api/projects/${projectId}/recurrences`, body),
  /** Changes a recurrence; what is left out stays. */
  updateRecurrence: (projectId: string, recurrenceId: string, body: RecurrenceBody) =>
    patchJson<Recurrence>(`/api/projects/${projectId}/recurrences/${recurrenceId}`, body),
  deleteRecurrence: (projectId: string, recurrenceId: string) =>
    deleteJson<void>(`/api/projects/${projectId}/recurrences/${recurrenceId}`),
  pauseRecurrence: (projectId: string, recurrenceId: string) =>
    postJson<Recurrence>(`/api/projects/${projectId}/recurrences/${recurrenceId}/pause`, {}),
  resumeRecurrence: (projectId: string, recurrenceId: string) =>
    postJson<Recurrence>(`/api/projects/${projectId}/recurrences/${recurrenceId}/resume`, {}),
  /** A recurrence's latest runs, newest first. */
  recurrenceRuns: (projectId: string, recurrenceId: string) =>
    requestJson<RecurrenceRun[]>(`/api/projects/${projectId}/recurrences/${recurrenceId}/runs`),
  /** The recurrence that made a task, or null. */
  taskRecurrence: (taskId: string) => requestJson<TaskRecurrenceSource | null>(`/api/tasks/${taskId}/recurrence`),
  /**
   * What happened in the period [from, to) (ISO times): new, completed, moves, open tasks with due dates (those due
   * before the day `dueBefore`), flow.
   */
  projectReport: (projectId: string, from: string, to: string, dueBefore: string) =>
    requestJson<ProjectReport>(`/api/projects/${projectId}/report?${new URLSearchParams({ from, to, dueBefore })}`),
  /** The project's views that the user may open: their own and the shared ones, each group in its order. */
  savedViews: (projectId: string) => requestJson<SavedView[]>(`/api/projects/${projectId}/views`),
  createSavedView: (
    projectId: string,
    body: SavedViewBody & Required<Pick<SavedViewBody, "name" | "layout" | "state">>,
  ) => postJson<SavedView>(`/api/projects/${projectId}/views`, body),
  /** Changes a view; what is left out stays. `shared` moves it between one's own and the shared ones. */
  updateSavedView: (projectId: string, viewId: string, body: SavedViewBody) =>
    patchJson<SavedView>(`/api/projects/${projectId}/views/${viewId}`, body),
  deleteSavedView: (projectId: string, viewId: string) =>
    deleteJson<void>(`/api/projects/${projectId}/views/${viewId}`),
  /** Puts one's own views (or the shared ones) in this order: every one of the group, once. */
  reorderSavedViews: (projectId: string, shared: boolean, ids: string[]) =>
    putJson<SavedView[]>(`/api/projects/${projectId}/views/order`, { shared, ids }),
  /** What a project export holds: format, versions, the kinds of rows and their counts. Project admins only. */
  projectExport: (projectId: string) => postJson<ProjectExportManifest>(`/api/projects/${projectId}/export`, {}),
  /** One page of a project export's rows of a kind. */
  projectExportRows: (projectId: string, kind: string, after: string | null, limit = 500) =>
    requestJson<ProjectExportPage>(
      `/api/projects/${projectId}/export/rows?${new URLSearchParams({ kind, limit: String(limit), ...(after ? { after } : {}) })}`,
    ),
  /** The task's comments and changes in one list, newest first: the newest `limit` of both. */
  taskTimeline: (taskId: string, limit = 30) =>
    requestJson<TaskTimelineItem[]>(`/api/tasks/${taskId}/timeline?limit=${limit}`),
  taskHistory: (taskId: string, limit = 50, before?: string | null) =>
    requestJson<TaskEvent[]>(
      `/api/tasks/${taskId}/history?${new URLSearchParams({ limit: String(limit), ...(before ? { before } : {}) })}`,
    ),
  projectMetrics: (projectId: string, days = 30) =>
    requestJson<ProjectMetrics>(`/api/projects/${projectId}/metrics?days=${days}`),
  automations: (projectId: string) => requestJson<AutomationRule[]>(`/api/projects/${projectId}/automations`),
  createAutomation: (projectId: string, body: Omit<AutomationRule, "id" | "project_id">) =>
    postJson<AutomationRule>(`/api/projects/${projectId}/automations`, body),
  updateAutomation: (projectId: string, ruleId: string, body: Omit<AutomationRule, "id" | "project_id">) =>
    patchJson<AutomationRule>(`/api/projects/${projectId}/automations/${encodeURIComponent(ruleId)}`, body),
  deleteAutomation: (projectId: string, ruleId: string) =>
    deleteJson<{ ok: true }>(`/api/projects/${projectId}/automations/${encodeURIComponent(ruleId)}`),
  automationRuns: (projectId: string, limit = 50) =>
    requestJson<AutomationRun[]>(`/api/projects/${projectId}/automation-runs?limit=${limit}`),
  /** Runs a failed run again (its finished actions are skipped): queued, or run at once without a queue. */
  retryAutomationRun: (projectId: string, runId: string) =>
    postJson<{ queued: boolean; status: AutomationRun["status"] }>(
      `/api/projects/${projectId}/automation-runs/${encodeURIComponent(runId)}/retry`,
      {},
    ),
  importTasks: (projectId: string, body: { import_id: string; dry_run: boolean; rows: TaskImportRow[] }) =>
    postJson<TaskImportResult>(`/api/projects/${projectId}/tasks/import`, body),
  finishTaskImport: (
    projectId: string,
    body: {
      import_id: string;
      file_name: string;
      skipped: number;
      failed: number;
      new_categories: string[];
      new_milestones: string[];
    },
  ) => postJson<{ created: number }>(`/api/projects/${projectId}/tasks/import/finish`, body),
  taskStatuses: (projectId: string) => requestJson<TaskStatusDefinition[]>(`/api/projects/${projectId}/statuses`),
  createTaskStatus: (projectId: string, body: TaskStatusBody & { name: string }) =>
    postJson<TaskStatusDefinition>(`/api/projects/${projectId}/statuses`, body),
  updateTaskStatus: (projectId: string, statusId: string, body: TaskStatusBody) =>
    patchJson<TaskStatusDefinition>(`/api/projects/${projectId}/statuses/${encodeURIComponent(statusId)}`, body),
  /** The project's dependencies, without the tasks' titles: the app shows those from its list of the tasks. */
  projectDependencies: (projectId: string) =>
    requestJson<TaskDependencyEdge[]>(`/api/projects/${projectId}/dependencies?fields=edges`),
  createDependency: (taskId: string, dependsOnTaskId: string) =>
    postJson<TaskDependency>(`/api/tasks/${taskId}/dependencies`, { dependsOnTaskId }),
  comments: (taskId: string, limit = 20, before?: PageCursor | null) =>
    requestJson<TaskComment[]>(`/api/tasks/${taskId}/comments?${pageQuery(limit, before)}`),
  createComment: (taskId: string, body: string) => postJson<TaskComment>(`/api/tasks/${taskId}/comments`, { body }),
  /** Changes the text of a comment the user wrote. */
  updateComment: (taskId: string, commentId: string, body: string) =>
    patchJson<TaskComment>(`/api/tasks/${taskId}/comments/${encodeURIComponent(commentId)}`, { body }),
  /** Gives (`give`) or takes back the user's reaction to a comment; answers the comment with its reactions. */
  reactToComment: (taskId: string, commentId: string, content: string, give: boolean) => {
    const path = `/api/tasks/${taskId}/comments/${encodeURIComponent(commentId)}/reactions/${encodeURIComponent(content)}`;
    return give ? putJson<TaskComment>(path, {}) : deleteJson<TaskComment>(path);
  },
  /** The organization's own emoji, by name. */
  customEmojis: (workspaceId: string) => requestJson<CustomEmoji[]>(`/api/workspaces/${workspaceId}/custom-emojis`),
  /** Adds one: `name` and `file` (PNG, GIF, WebP or JPEG, at most 256 KB). */
  createCustomEmoji: (workspaceId: string, body: FormData) =>
    postForm<CustomEmoji>(`/api/workspaces/${workspaceId}/custom-emojis`, body),
  /** Its uploader or an admin; the reactions it was given go with it. */
  deleteCustomEmoji: (workspaceId: string, emojiId: string) =>
    deleteJson<CustomEmoji>(`/api/workspaces/${workspaceId}/custom-emojis/${encodeURIComponent(emojiId)}`),
  taskAttachments: (taskId: string) => requestJson<Attachment[]>(`/api/tasks/${taskId}/attachments`),
  uploadTaskAttachment: (taskId: string, body: FormData) =>
    postForm<Attachment>(`/api/tasks/${taskId}/attachments`, body),
  /** The pages as the tree lists them (id, parent, title, revision): the rest of a page comes with `wikiPage`. */
  wikiPageSummaries: (projectId: string) => requestJson<WikiPageSummary[]>(`/api/projects/${projectId}/wiki`),
  wikiPage: (pageId: string) => requestJson<WikiPage>(`/api/wiki/${pageId}`),
  saveWikiPage: (projectId: string, pageId: string | null, body: WikiPageBody) =>
    pageId
      ? patchJson<WikiPage>(`/api/wiki/${pageId}`, body)
      : postJson<WikiPage>(`/api/projects/${projectId}/wiki`, body),
  /** Puts a page under another page of its project (or at the top, null), before a page there (or at the end). */
  moveWikiPage: (pageId: string, parentPageId: string | null, beforePageId: string | null = null) =>
    patchJson<WikiPage>(`/api/wiki/${pageId}/parent`, { parentPageId, beforePageId }),
  /** The page's newest revisions (at most 50), newest first, without bodies: read one with `wikiRevision`. */
  wikiRevisions: (pageId: string) => requestJson<WikiRevision[]>(`/api/wiki/${pageId}/revisions`),
  wikiRevision: (pageId: string, revisionId: string) =>
    requestJson<WikiRevision>(`/api/wiki/${pageId}/revisions/${encodeURIComponent(revisionId)}`),
  restoreWikiRevision: (pageId: string, revisionId: string, expectedRevision: number) =>
    postJson<WikiPage>(`/api/wiki/${pageId}/revisions/${encodeURIComponent(revisionId)}/restore`, {
      expectedRevision,
    }),
  wikiAttachments: (pageId: string) => requestJson<Attachment[]>(`/api/wiki/${pageId}/attachments`),
  uploadWikiAttachment: (pageId: string, body: FormData) =>
    postForm<Attachment>(`/api/wiki/${pageId}/attachments`, body),
  githubRepositories: (workspaceId: string) =>
    requestJson<GitHubRepository[]>(`/api/workspaces/${workspaceId}/github/repositories`),
  createGitHubRepository: (workspaceId: string, body: GitHubRepositoryBody) =>
    postJson<GitHubRepository>(`/api/workspaces/${workspaceId}/github/repositories`, body),
  /** Releases the organization's record of a repository: another organization may then link it. */
  deleteGitHubRepository: (workspaceId: string, repositoryId: string) =>
    deleteJson<{ deleted: true }>(
      `/api/workspaces/${workspaceId}/github/repositories/${encodeURIComponent(repositoryId)}`,
    ),
  githubWebhook: (workspaceId: string) => requestJson<GitHubWebhook>(`/api/workspaces/${workspaceId}/github/webhook`),
  /** Makes the organization's webhook secret, or a new one in place of the old; returned this once. */
  rotateGitHubWebhookSecret: (workspaceId: string) =>
    postJson<GitHubWebhook>(`/api/workspaces/${workspaceId}/github/webhook`, {}),
  githubEvents: (projectId: string) => requestJson<GitHubEvent[]>(`/api/projects/${projectId}/github/events`),
  webhookEndpoints: (projectId: string) =>
    requestJson<WebhookEndpoint[]>(`/api/projects/${projectId}/webhook-endpoints`),
  createWebhookEndpoint: (projectId: string, body: WebhookEndpointBody) =>
    postJson<WebhookEndpoint>(`/api/projects/${projectId}/webhook-endpoints`, body),
  deleteWebhookEndpoint: (projectId: string, endpointId: string) =>
    deleteJson<{ ok: true }>(`/api/projects/${projectId}/webhook-endpoints/${endpointId}`),
  notificationChannels: (projectId: string) =>
    requestJson<NotificationChannel[]>(`/api/projects/${projectId}/notification-channels`),
  createNotificationChannel: (projectId: string, body: NotificationChannelBody) =>
    postJson<NotificationChannel>(`/api/projects/${projectId}/notification-channels`, body),
  deleteNotificationChannel: (projectId: string, channelId: string) =>
    deleteJson<{ ok: true }>(`/api/projects/${projectId}/notification-channels/${channelId}`),
  notifications: (projectId: string, limit = 30, before?: PageCursor | null) =>
    requestJson<Notification[]>(`/api/projects/${projectId}/notifications?${pageQuery(limit, before)}`),
  /** The signed-in person's inbox in the organization, newest first; `unread` keeps only unread ones. */
  inbox: (workspaceId: string, limit = 30, before?: PageCursor | null, unread = false) =>
    requestJson<InboxPage>(
      `/api/workspaces/${workspaceId}/inbox?${pageQuery(limit, before)}${unread ? "&unread=1" : ""}`,
    ),
  /** The announcements tab: the organization's announcements and the updates of ProjectFlare. */
  announcements: (workspaceId: string) => requestJson<AnnouncementList>(`/api/workspaces/${workspaceId}/announcements`),
  /** Marks the given items read, or all of them without ids. */
  markAnnouncementsRead: (workspaceId: string, itemIds?: string[]) =>
    postJson<AnnouncementList>(`/api/workspaces/${workspaceId}/announcements/read`, itemIds ? { itemIds } : {}),
  createAnnouncement: (workspaceId: string, body: { title: string; body: string }) =>
    postJson<AnnouncementList>(`/api/workspaces/${workspaceId}/announcements`, body),
  deleteAnnouncement: (workspaceId: string, announcementId: string) =>
    deleteJson<AnnouncementList>(`/api/workspaces/${workspaceId}/announcements/${encodeURIComponent(announcementId)}`),
  inboxUnreadCount: (workspaceId: string) =>
    requestJson<{ count: number }>(`/api/workspaces/${workspaceId}/inbox/unread-count`),
  markInboxNotification: (notificationId: string, read = true) =>
    patchJson<InboxNotification>(`/api/inbox/${encodeURIComponent(notificationId)}`, { read }),
  markAllInboxRead: (workspaceId: string) =>
    postJson<{ updated: number }>(`/api/workspaces/${workspaceId}/inbox/read-all`, {}),
  /** A task by its key (PF-142), when the caller can see its project. */
  taskByKey: (workspaceId: string, key: string) =>
    requestJson<Task>(`/api/workspaces/${workspaceId}/tasks/${encodeURIComponent(key)}`),
  /** The tasks with these keys (at most 50) that the caller can see: what a document's task references show. */
  tasksByKey: (workspaceId: string, keys: readonly string[]) =>
    requestJson<{ tasks: ReferencedTask[] }>(
      `/api/workspaces/${workspaceId}/tasks/by-key?keys=${encodeURIComponent(keys.join(","))}`,
    ),
  pluginCatalog: () => requestJson<PluginDescriptor[]>("/api/plugins/catalog"),
  installedPlugins: (workspaceId: string) => requestJson<InstalledPlugin[]>(`/api/workspaces/${workspaceId}/plugins`),
  installPlugin: (workspaceId: string, body: InstallPluginBody) =>
    postJson<InstalledPlugin>(`/api/workspaces/${workspaceId}/plugins`, body),
  setPluginEnabled: (workspaceId: string, pluginId: string, enabled: boolean) =>
    patchJson<InstalledPlugin>(`/api/workspaces/${workspaceId}/plugins/${encodeURIComponent(pluginId)}`, { enabled }),
  apiTokens: (workspaceId: string) => requestJson<ApiToken[]>(`/api/workspaces/${workspaceId}/api-tokens`),
  createApiToken: (
    workspaceId: string,
    body: {
      name: string;
      access_level: "read" | "write";
      project_ids: string[] | null;
      expires_in_days: number;
      purpose?: "general" | "ai_activity";
    },
  ) => postJson<CreatedApiToken>(`/api/workspaces/${workspaceId}/api-tokens`, body),
  aiActivitySettings: (projectId: string) =>
    requestJson<AiActivitySettings>(`/api/projects/${projectId}/ai-activity/settings`),
  updateAiActivitySettings: (projectId: string, enabled: boolean) =>
    putJson<AiActivitySettings>(`/api/projects/${projectId}/ai-activity/settings`, { enabled }),
  aiSessions: (projectId: string, query: AiSessionQuery, cursor: string | null, limit = 30) => {
    const params = new URLSearchParams({ limit: String(limit) });
    for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
    if (cursor) params.set("cursor", cursor);
    return requestJson<CursorPage<AiSession>>(`/api/projects/${projectId}/ai-activity/sessions?${params}`);
  },
  /** Deleting AI Activity: one session (one's own, or any for the project's admins), one's own, or everyone's. */
  deleteAiSession: (projectId: string, sessionId: string) =>
    deleteJson<{ deleted: number }>(`/api/projects/${projectId}/ai-activity/sessions/${encodeURIComponent(sessionId)}`),
  deleteMyAiActivity: (projectId: string) =>
    deleteJson<{ deleted: number }>(`/api/projects/${projectId}/ai-activity/mine`),
  deleteAllAiActivity: (projectId: string) =>
    deleteJson<{ deleted: number }>(`/api/projects/${projectId}/ai-activity/sessions`),
  /** Links between activities and tasks of a project (#99): made and removed by hand. */
  linkAiActivityTask: (projectId: string, activityId: string, taskId: string) =>
    putJson<{ linked: boolean }>(
      `/api/projects/${projectId}/ai-activity/activities/${encodeURIComponent(activityId)}/tasks/${encodeURIComponent(taskId)}`,
      {},
    ),
  unlinkAiActivityTask: (projectId: string, activityId: string, taskId: string) =>
    deleteJson<void>(
      `/api/projects/${projectId}/ai-activity/activities/${encodeURIComponent(activityId)}/tasks/${encodeURIComponent(taskId)}`,
    ),
  taskAiActivities: (taskId: string) =>
    requestJson<{ items: AiTaskActivity[] }>(`/api/tasks/${encodeURIComponent(taskId)}/ai-activities`),
  aiActivities: (projectId: string, sessionId: string, cursor: string | null, limit = 20) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    return requestJson<CursorPage<AiActivity> & { session: AiSession }>(
      `/api/projects/${projectId}/ai-activity/sessions/${encodeURIComponent(sessionId)}/activities?${params}`,
    );
  },
  revokeApiToken: (tokenId: string) => deleteJson<ApiToken>(`/api/api-tokens/${encodeURIComponent(tokenId)}`),
  /** Updating the installation (admins of the organization it was set up with). */
  onboarding: (workspaceId: string) => requestJson<OnboardingState>(`/api/workspaces/${workspaceId}/onboarding`),
  completeOnboarding: (workspaceId: string) =>
    postJson<OnboardingState>(`/api/workspaces/${workspaceId}/onboarding/complete`, {}),
  dismissChecklist: (workspaceId: string) =>
    postJson<OnboardingState>(`/api/workspaces/${workspaceId}/onboarding/dismiss`, {}),
  markWelcomed: (workspaceId: string) =>
    postJson<OnboardingState>(`/api/workspaces/${workspaceId}/onboarding/welcome`, {}),
  removeSampleProject: (workspaceId: string) =>
    deleteJson<OnboardingState>(`/api/workspaces/${workspaceId}/sample-project`),
  systemUpdate: () => requestJson<SystemUpdateOverview>("/api/system/update"),
  /** The installation's diagnostics, for its admins: states, versions and counts, with the API's own keys. */
  systemDiagnostics: async () =>
    (await requestWithHeaders<unknown>("/api/system/diagnostics", undefined, "asSent")).body,
  checkSystemUpdate: () => postJson<SystemUpdateOverview>("/api/system/update/check", {}),
  requestSystemUpdate: (tag: string) => postJson<SystemUpdateOverview>("/api/system/update", { tag }),
  /** The opt-in version report (the installation's admins), with the API's own keys: its body is shown as sent. */
  versionReport: async () =>
    (await requestWithHeaders<VersionReportOverview>("/api/system/version-report", undefined, "asSent")).body,
  setVersionReport: async (enabled: boolean) =>
    (
      await requestWithHeaders<VersionReportOverview>(
        "/api/system/version-report",
        { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled }) },
        "asSent",
      )
    ).body,
  renewVersionReportId: async () =>
    (
      await requestWithHeaders<VersionReportOverview>(
        "/api/system/version-report/instance-id",
        { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
        "asSent",
      )
    ).body,
  /** A plugin's own route: its body is the plugin's, not typed here. */
  invokePluginRoute: (workspaceId: string, pluginId: string, routeName: string, body: unknown) =>
    postJson<unknown>(
      `/api/workspaces/${workspaceId}/plugins/${encodeURIComponent(pluginId)}/routes/${encodeURIComponent(routeName)}`,
      body,
    ),
};
