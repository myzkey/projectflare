/**
 * The keys of what is loaded for a project: `["projects", projectId, <segment>, ...]`. Each slice owns its queries, but
 * a change in one makes another's data stale (a comment changes the task's timeline, a task change the metrics), so
 * the segment names are in one table that every slice imports. A segment renamed here is renamed everywhere; a name
 * typed by hand would leave an invalidation that matches nothing.
 */
export const projectSegment = {
  tasks: "tasks",
  statuses: "statuses",
  /** One task read on its own (with its description). */
  task: "task",
  taskTimeline: "task-timeline",
  /** The tasks around one (its ancestors, subtasks and dependencies' tasks). */
  taskRelatives: "task-relatives",
  dependencies: "dependencies",
  recurrences: "recurrences",
  taskTemplates: "task-templates",
  categories: "categories",
  milestones: "milestones",
  members: "members",
  notifications: "notifications",
  metrics: "metrics",
  report: "report",
  views: "views",
  wiki: "wiki",
  automations: "automations",
  automationRuns: "automation-runs",
  githubEvents: "github-events",
  webhookEndpoints: "webhook-endpoints",
  notificationChannels: "notification-channels",
  aiActivity: "ai-activity",
} as const;

export type ProjectSegment = (typeof projectSegment)[keyof typeof projectSegment];

/** What is loaded for any project starts with this key. */
export const projectsKey = ["projects"] as const;

/** Everything loaded for a project starts with this key. */
export const projectKey = (projectId: string | null) => [...projectsKey, projectId] as const;

/** One kind of data of a project; a query adds what tells its reads apart (a task id, a period). */
export const projectQueryKey = <S extends ProjectSegment>(projectId: string | null, segment: S) =>
  [...projectKey(projectId), segment] as const;

/** The segment of a project query key (undefined: not a project's key). */
export const projectSegmentOf = (queryKey: readonly unknown[]) =>
  queryKey[0] === projectsKey[0] ? queryKey[2] : undefined;

/** A task's comments and changes together; a read adds how many it asked for. */
export const taskTimelineKey = (projectId: string | null, taskId: string | null) =>
  [...projectQueryKey(projectId, projectSegment.taskTimeline), taskId] as const;

/**
 * The keys of what is loaded for an organization: `["workspaces", workspaceId, <segment>, ...]`, the segments in one
 * table as a project's are. A change to the organization's people invalidates everything under workspaceKey().
 */
export const workspaceSegment = {
  projects: "projects",
  members: "members",
  invitations: "invitations",
  announcements: "announcements",
  apiTokens: "api-tokens",
  onboarding: "onboarding",
  inbox: "inbox",
  githubRepositories: "github-repositories",
  githubWebhook: "github-webhook",
  customEmojis: "custom-emojis",
  plugins: "plugins",
} as const;

type WorkspaceSegment = (typeof workspaceSegment)[keyof typeof workspaceSegment];

/** Everything loaded for an organization starts with this key. */
export const workspaceKey = (workspaceId: string | null) => ["workspaces", workspaceId] as const;

/** One kind of data of an organization. */
export const workspaceQueryKey = <S extends WorkspaceSegment>(workspaceId: string | null, segment: S) =>
  [...workspaceKey(workspaceId), segment] as const;

/** The signed-in user and their organization. */
export const sessionKey = ["session"] as const;

/**
 * Every read of tasks across projects: the lists, the sidebar's figures and the tasks a document's references name.
 * A task change takes the saved task into them and marks them stale (entities/task/api/task-cache.ts).
 */
export const workspaceTasksKey = ["workspace-tasks"] as const;

/** The tasks a document's references (PF-12) name, by their keys in the organization (sorted, each once). */
export const referencedTasksKey = (workspaceId: string | null, keys: readonly string[]) =>
  [...workspaceTasksKey, workspaceId, "by-key", keys.join(",")] as const;
