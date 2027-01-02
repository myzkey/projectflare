import type { ProjectRole, WorkspaceRole } from "@projectflare/core/domain/access";
import type { AutomationCondition as CoreAutomationCondition } from "@projectflare/core/domain/automation";
import type { RecurrenceRunStatus } from "@projectflare/core/domain/recurrence";
import type { SavedViewLayout } from "@projectflare/core/domain/saved-view";
import type { SystemUpdateStatus } from "@projectflare/core/domain/system-update";
import type { TaskPriority } from "@projectflare/core/domain/task";
import type { ChangeContext } from "@projectflare/core/domain/task-history";

// The closed unions come from core so that a new member there reaches the screens; the object shapes below are the
// JSON the API returns and are kept by hand.
export type { ProjectRole, RecurrenceRunStatus, SavedViewLayout, SystemUpdateStatus, TaskPriority, WorkspaceRole };

export type AccessUser = {
  id: string;
  email: string;
  name: string;
  group: string | null;
  /** The organizations the user belongs to; empty until someone invites them. */
  workspaces?: { id: string; role: WorkspaceRole }[];
};

export type Workspace = {
  id: string;
  name: string;
  /** The signed-in user's role in this organization. */
  my_role?: WorkspaceRole | null;
};

export type WorkspaceMember = {
  user_id: string;
  email: string;
  name: string | null;
  role: WorkspaceRole;
  created_at: string;
};

/** One person of the organization: their role, and the projects they are in (among those the viewer can see). */
export type MemberProfile = {
  member: WorkspaceMember;
  projects: {
    project_id: string;
    name: string;
    slug: string;
    role: ProjectRole;
    /** An organization admin, so an admin of every project. */
    via_workspace: boolean;
    open_task_count: number;
  }[];
};

export type ProjectMember = {
  user_id: string;
  email: string;
  name: string | null;
  role: ProjectRole;
  workspace_role: WorkspaceRole;
  created_at: string;
};

export type Invitation = {
  id: string;
  workspace_id: string;
  workspace_name?: string;
  email: string;
  role: "admin" | "member";
  project_id: string | null;
  project_name?: string | null;
  project_role: ProjectRole | null;
  invited_by_name?: string | null;
  expires_at: string;
  created_at: string;
};

export type InvitationResult = {
  /** "added": the person was already in the organization and joined the project directly. */
  status: "invited" | "added";
  invitation: Invitation | null;
  /** The link to share by hand when the email was not sent. */
  invite_url: string | null;
  email_sent: boolean;
};

export type InvitationPreview = Pick<
  Invitation,
  | "workspace_name"
  | "project_name"
  | "email"
  | "role"
  | "project_role"
  | "invited_by_name"
  | "expires_at"
  | "project_id"
> & {
  /** The signed-in user already joined with this invitation (signing in accepts it). */
  joined: boolean;
};

export type Project = {
  id: string;
  workspace_id: string;
  workspace_name?: string;
  name: string;
  /** The project's name in URLs (/projects/:slug). */
  slug: string;
  /** The start of its tasks' keys (PF-142): 2–6 uppercase letters or digits, unique in the organization. */
  key?: string | null;
  /** One emoji that marks the project, or null. */
  icon?: string | null;
  /** blue, teal, violet, amber, rose or green; null: the colour that follows from its id. */
  color?: string | null;
  description: string | null;
  status: string;
  starts_on: string | null;
  due_on: string | null;
  github_repository_url: string | null;
  /** The signed-in user's role in this project (organization admins are admins everywhere). */
  my_role?: ProjectRole | null;
};

export type TaskStatus = string;

export type TaskStatusDefinition = {
  id: string;
  project_id: string;
  name: string;
  color: string;
  position: number;
  is_done: number;
  is_archived: number;
  /** 1: a task in it waits for review (the task list's "Review" filter). */
  is_review: number;
  created_at: string;
  updated_at: string;
};

export type Task = {
  id: string;
  project_id: string;
  title: string;
  /** Null in a project's task list (not even its start is there): the whole description comes with `api.task(id)`. */
  description: string | null;
  status: TaskStatus;
  /**
   * The status's name, colour, place and flags, and below the category's and milestone's names and the assignee's:
   * not in a project's task list (`api.tasks`), which names them by id only (see docs/limits.md); the assignee's name
   * is there only for one who is not among the project's members.
   */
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
  github_issue_url?: string | null;
  completed_at?: string | null;
  created_at?: string;
  updated_at?: string;
  /** Its number within the project. */
  number?: number | null;
  /** How people refer to it: the project's key and its number, e.g. "PF-142". */
  /** Raised by every change; send it back as expectedVersion to refuse a change if the task changed since. */
  version?: number;
  task_key?: string | null;
};

/** A task as a reference to it in a document shows it (GET /api/workspaces/:id/tasks/by-key). */
export type ReferencedTask = Pick<
  Task,
  "id" | "project_id" | "task_key" | "title" | "status" | "status_name" | "status_is_done"
>;

/** What changed in a project's task list since a cursor (GET /api/projects/:projectId/tasks?changedSince=). */
export type TaskChanges = { reset: true } | { reset: false; cursor: string; tasks: Task[] };

/**
 * The tasks around a task (`api.taskRelatives`), for its page opened without the project's list: the tasks it is
 * inside (outermost first), its subtasks in the list's order, and the tasks of its dependencies on either side, as the
 * list gives them (without descriptions).
 */
export type TaskRelatives = {
  ancestors: TaskAncestor[];
  children: Task[];
  waits_for: Task[];
  blocks: Task[];
};

/** A task another one is inside, as the breadcrumb above its title names it. */
export type TaskAncestor = { id: string; task_key: string | null; title: string };

export type TaskDependency = {
  task_id: string;
  depends_on_task_id: string;
  task_title?: string;
  depends_on_title?: string;
};

/** A dependency as the project's chart reads it (`?fields=edges`): the two tasks, without their titles. */
export type TaskDependencyEdge = Pick<TaskDependency, "task_id" | "depends_on_task_id">;

export type TaskComment = {
  id: string;
  task_id: string;
  /** Who wrote it; null for comments brought in from elsewhere (e.g. GitHub) or by a removed user. */
  author_user_id?: string | null;
  author_name?: string | null;
  body: string;
  created_at: string;
  /** Differs from created_at once the comment has been edited. */
  updated_at?: string;
  /** Each reaction given, in the server's order (`+1`, `-1`, `laugh`, `hooray`, `confused`, `heart`, `rocket`, `eyes`). */
  reactions?: CommentReaction[];
};

/** A reaction on a comment: how many gave it, and who, in the order they did. */
export type CommentReaction = { content: string; count: number; users: { id: string; name: string | null }[] };

/** An organization's own emoji (a stamp): given as a reaction by `reaction` (`custom:<id>`), shown by `image_url`. */
export type CustomEmoji = {
  id: string;
  workspace_id: string;
  name: string;
  reaction: string;
  image_url: string;
  content_type: string;
  byte_size: number;
  created_by_user_id: string | null;
  created_by_name: string | null;
  created_at: string;
};

export type Attachment = {
  id: string;
  workspace_id: string;
  project_id: string;
  object_key: string;
  filename: string;
  content_type: string;
  byte_size: number;
  attachable_type: "task" | "wiki_page";
  attachable_id: string;
  created_by_user_id: string | null;
  created_at: string;
  url: string;
  markdown: string;
};

export type WikiPage = {
  id: string;
  project_id: string;
  /** The page it sits under in the wiki's tree; null at the top. */
  parent_page_id?: string | null;
  title: string;
  slug: string;
  body_markdown: string;
  updated_at: string;
  /** Sent back as expected_revision when saving, so a newer edit is never overwritten. */
  revision?: number;
  /** Its place among the pages under the same parent (the list comes in this order). */
  position?: number;
};

/**
 * A page in the list of pages (the tree, its filter, the breadcrumbs, the editor's parent picker): its id, parent,
 * title and revision, in the tree's order. Its slug, body and the rest come with the page itself.
 */
export type WikiPageSummary = Pick<WikiPage, "id" | "parent_page_id" | "title" | "revision">;

export type WikiRevision = {
  id: string;
  wiki_page_id: string;
  author_name?: string | null;
  created_at: string;
  /** Only when one revision is read: the list leaves bodies out. */
  body_markdown?: string;
  title?: string | null;
  revision_number?: number | null;
  restored_from_revision_id?: string | null;
};

export type GitHubRepository = {
  id: string;
  project_id: string | null;
  owner: string;
  name: string;
  repository_url: string;
};

/** An organization's own GitHub webhook URL; `secret` only in the answer that made it. */
export type GitHubWebhook = {
  id: string | null;
  path: string | null;
  url: string | null;
  configured: boolean;
  created_at: string | null;
  secret?: string;
};

export type GitHubEvent = {
  id: string;
  event_type: string;
  status: string;
  created_at: string;
};

export type WebhookEndpoint = {
  id: string;
  name: string;
  endpoint_url?: string;
  token?: string;
};

export type NotificationChannel = {
  id: string;
  name: string;
  channel_type: string;
  /** Its host only: the whole URL is a secret and is not given out again. */
  target_url: string;
};

export type Notification = {
  id: string;
  title: string;
  body: string;
  source: string;
  read_at: string | null;
  created_at: string;
};

/** Something in the signed-in person's inbox: a task assigned to them, a comment on it, or a mention. */
export type InboxNotification = {
  id: string;
  workspace_id: string;
  kind: "assigned" | "commented" | "mentioned";
  project_id: string;
  project_name: string | null;
  project_slug: string | null;
  task_id: string;
  task_title: string | null;
  /** PF-142; null while the project has no key. */
  task_key: string | null;
  comment_id: string | null;
  /** Who did it; null for an automation. */
  actor_user_id: string | null;
  actor_name: string | null;
  /** The start of the comment ("commented", "mentioned"). */
  excerpt: string | null;
  read_at: string | null;
  created_at: string;
};

export type InboxPage = { items: InboxNotification[]; unread_count: number; has_more: boolean };

export type PluginCapability =
  | "tasks:read"
  | "tasks:write"
  | "projects:read"
  | "notifications:write"
  | "webhooks:receive"
  | "network:request"
  | "storage:kv"
  | "hooks.lifecycle:register"
  | "hooks.tasks:register"
  | "routes:register";

export type PluginDescriptor = {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  entrypoint: string;
  capabilities: PluginCapability[];
  hooks?: string[];
  routes?: Array<{
    name: string;
    method: "GET" | "POST";
    description: string;
  }>;
  storage?: Array<{
    name: string;
    indexes?: string[];
  }>;
};

export type InstalledPlugin = {
  workspace_id: string;
  plugin_id: string;
  version: string;
  enabled: number;
  capabilities_json: string;
  settings_json: string | null;
  installed_at: string;
  updated_at: string;
  descriptor: PluginDescriptor | null;
};

/** A token for the Remote MCP endpoint. The secret itself is returned once, when it is created. */
export type ApiToken = {
  id: string;
  workspace_id: string;
  user_id: string;
  name: string;
  token_prefix: string;
  access_level: "read" | "write";
  /** `ai_activity`: only reports AI Activity to its projects. */
  purpose: "general" | "ai_activity";
  project_ids: string[] | null;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
};

export type CreatedApiToken = { token: string; api_token: ApiToken };

/** Whether a project shares AI Activity: off until a project admin turns it on. */
export type AiActivitySettings = {
  project_id: string;
  enabled: boolean;
  updated_by_user_id: string | null;
  updated_at: string | null;
};

/** One run of an AI tool in a project, as its client reported it (docs/ai-activity.md). */
export type AiSession = {
  id: string;
  project_id: string;
  actor_user_id: string;
  tool: string;
  title: string | null;
  state: "active" | "idle" | "ended";
  started_at: string;
  /** When the server took the session's last newer report. */
  last_seen_at: string;
  ended_at: string | null;
};

/** A summary of a stretch of an AI session's work. */
export type AiActivity = {
  id: string;
  session_id: string;
  kind: "implementation" | "investigation" | "review" | "testing" | "documentation" | "other";
  title: string;
  summary: string;
  outcome: string | null;
  started_at: string;
  ended_at: string;
  /** The tasks linked to it by hand (#99), in a session's list of activities. */
  tasks?: AiLinkedTask[];
};

/** A task linked to an AI activity. */
export type AiLinkedTask = { id: string; number: number | null; title: string };

/** An activity linked to a task, with its session (GET /api/tasks/:taskId/ai-activities). */
export type AiTaskActivity = AiActivity & { session: AiSession };

/** A page of a keyset list: `next_cursor` goes back as `cursor`. */
export type CursorPage<T> = { items: T[]; has_more: boolean; next_cursor: string | null };

/** What a project's sessions are filtered by: a blank value filters nothing. */
export type AiSessionQuery = { userId?: string; state?: string; tool?: string; from?: string; to?: string };

/** One recorded change of a task field ("created" for the creation). */
/** A point the project works toward, with its due date (YYYY-MM-DD or null) and how far its tasks are. */
export type Milestone = {
  id: string;
  project_id: string;
  name: string;
  due_on: string | null;
  task_count?: number;
  done_count?: number;
};

/** A kind of work in a project (design, build, docs), with its colour and how many tasks are in it. */
export type TaskCategory = {
  id: string;
  project_id: string;
  name: string;
  color: string;
  task_count?: number;
};

/** Starting values for the new task form, kept per project (`/api/projects/:projectId/task-templates`). */
export type TaskTemplate = {
  id: string;
  project_id: string;
  name: string;
  title: string;
  description: string;
  priority: string | null;
  category_id: string | null;
  category_name?: string | null;
  tags: string[];
  position: number;
};

/**
 * What a write sends (camelCase: the server reads these names). A field left out keeps its value, null clears it.
 */
export type ProjectBody = {
  name?: string;
  slug?: string;
  description?: string;
  startsOn?: string | null;
  dueOn?: string | null;
  members?: { userId: string; role: string }[];
};

/** A new task, or a change of one: the same fields. */
export type TaskBody = {
  title?: string;
  description?: string | null;
  status?: string;
  priority?: string;
  /** A project member's id, or null for unassigned. */
  assigneeUserId?: string | null;
  startsOn?: string | null;
  dueOn?: string | null;
  progress?: number;
  parentTaskId?: string | null;
  categoryId?: string | null;
  /** A category by name: made when the project has none by that name (categoryId wins when both are sent). */
  categoryName?: string | null;
  milestoneId?: string | null;
  milestoneName?: string | null;
  tags?: string | string[];
};

/** A change of a task, refused (409 task_version_conflict) when the task is no longer at `expectedVersion`. */
export type TaskUpdateBody = TaskBody & { expectedVersion?: number };

/** A status's flags take true or false, or 0 or 1 as the API gives them. */
export type TaskStatusBody = {
  name?: string;
  color?: string;
  position?: number;
  isDone?: boolean | number;
  isArchived?: boolean | number;
  isReview?: boolean | number;
};

/** A new wiki page, or a new revision of one (`expectedRevision`: the revision it was edited from). */
export type WikiPageBody = {
  title?: string;
  slug?: string;
  bodyMarkdown?: string;
  /** "" puts the page at the top; left out (a change) keeps it where it is. */
  parentPageId?: string | null;
  expectedRevision?: number;
};

export type GitHubRepositoryBody = { projectId: string; owner: string; name: string; repositoryUrl: string };

export type WebhookEndpointBody = { name: string; source?: string; defaultPriority?: string };

export type NotificationChannelBody = { name: string; channelType: string; targetUrl: string };

export type InstallPluginBody = { pluginId: string; approvedCapabilities: PluginCapability[] };

export type TaskTemplateBody = {
  name?: string;
  title?: string;
  description?: string;
  priority?: string | null;
  category_id?: string | null;
  tags?: string[];
};

/** A recurrence's rule (docs/recurring-tasks.md). Weekdays are ISO numbers, 1 (Monday) to 7 (Sunday). */
export type RecurrenceRule =
  | { version?: 1; freq: "daily"; interval: number }
  | { version?: 1; freq: "weekly"; interval: number; weekdays: number[] }
  | { version?: 1; freq: "monthly"; interval: number; day: number }
  | { version?: 1; freq: "monthly"; interval: number; week: 1 | 2 | 3 | 4 | -1; weekday: number };

export type RecurrenceRun = {
  id: string;
  recurrence_id: string;
  /** The occurrence's local date (YYYY-MM-DD). */
  occurrence_date: string;
  status: RecurrenceRunStatus;
  task_id: string | null;
  attempts: number;
  error: string | null;
  created_at: string;
  updated_at: string;
};

/** A task made from a template on a schedule. */
export type Recurrence = {
  id: string;
  project_id: string;
  template_id: string | null;
  template_name: string | null;
  assignee_user_id: string | null;
  milestone_id: string | null;
  rule: RecurrenceRule;
  timezone: string;
  starts_on: string;
  ends_on: string | null;
  due_offset_days: number;
  start_on_occurrence: boolean;
  skip_if_open: boolean;
  /** When the next task is made (UTC); null once it has ended. */
  next_run_at: string | null;
  paused_at: string | null;
  paused_reason: "user" | "template_deleted" | null;
  created_at: string;
  updated_at: string;
  last_run: RecurrenceRun | null;
};

export type RecurrenceBody = {
  template_id?: string;
  rule?: RecurrenceRule;
  timezone?: string;
  starts_on?: string;
  ends_on?: string | null;
  due_offset_days?: number;
  start_on_occurrence?: boolean;
  skip_if_open?: boolean;
  assignee_user_id?: string | null;
  milestone_id?: string | null;
};

/** The recurrence a task was made by, for its details. */
export type TaskRecurrenceSource = { id: string; template_name: string | null; occurrence_date: string };

/** A task as a project report lists it; `status` is its status at the end of the period. */
export type ReportTask = {
  id: string;
  task_key: string | null;
  title: string;
  status: string;
  assignee_name: string | null;
  due_on: string | null;
};

/** What happened in a project in a period (`GET /api/projects/:projectId/report`). */
export type ProjectReport = {
  from: string;
  to: string;
  created: ReportTask[];
  completed: Array<ReportTask & { completed_at: string }>;
  transitions: Array<{ status: string; count: number }>;
  open_with_due_date: ReportTask[];
  flow: {
    completed_count: number;
    median_lead_time_hours: number | null;
    median_cycle_time_hours: number | null;
    rework_count: number;
  };
  /** More than 50,000 status changes: the period's newest were used. */
  truncated?: boolean;
};

/** A view's query (filters, search, sort, grouping, scale), versioned. */
export type SavedViewState = { version: number; params: Record<string, string> };

/** A named task list, board or Gantt view. `owner_user_id` null: shared with the project. */
export type SavedView = {
  id: string;
  project_id: string;
  owner_user_id: string | null;
  name: string;
  layout: SavedViewLayout;
  state: SavedViewState;
  position: number;
};

export type SavedViewBody = {
  name?: string;
  layout?: SavedViewLayout;
  state?: SavedViewState;
  shared?: boolean;
};

/** What a project export holds (`POST /api/projects/:projectId/export`). */
export type ProjectExportManifest = {
  format: string;
  format_version: number;
  app_version: string;
  schema_migration: string | null;
  exported_at: string;
  project_id: string;
  kinds: string[];
  counts: Record<string, number>;
};

/** One page of an export's rows of a kind; `next` is where the following page starts (null at the end). */
export type ProjectExportPage = { rows: Array<Record<string, unknown>>; next: string | null };

/** One entry of a task's timeline: a comment, or one recorded change. `at` is an ISO time. */
export type TaskTimelineItem =
  | { kind: "comment"; at: string; comment: TaskComment }
  | { kind: "event"; at: string; event: TaskEvent };

export type TaskEvent = {
  id: string;
  task_id: string;
  project_id: string;
  field: string;
  old_value: unknown;
  new_value: unknown;
  actor_user_id: string | null;
  actor_name?: string | null;
  actor_type: ChangeContext["actorType"];
  source: ChangeContext["source"];
  operation_id: string;
  automation_depth: number;
  occurred_at: string;
};

export type ProjectMetrics = {
  days: number;
  since: string;
  completed_count: number;
  median_lead_time_hours: number | null;
  median_cycle_time_hours: number | null;
  rework_count: number;
  hours_in_status: Record<string, number>;
  throughput: { date: string; completed: number }[];
  /** More than 50,000 status changes in the window: the newest were used. */
  truncated?: boolean;
};

export type AutomationTrigger =
  | { type: "task.created" }
  | { type: "task.status_changed"; from?: string; to?: string }
  | { type: "task.field_changed"; field: string }
  | { type: "task.overdue" };

export type AutomationCondition = {
  field: CoreAutomationCondition["field"];
  op: CoreAutomationCondition["op"];
  value?: string | string[] | null;
};

export type AutomationAction =
  | { type: "set_status"; status: string }
  | { type: "assign"; user_id: string | null }
  | { type: "set_priority"; priority: string }
  | { type: "set_due"; in_days: number }
  | { type: "notify"; title: string; body: string }
  | { type: "webhook"; url: string };

export type AutomationRule = {
  id: string;
  project_id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  cascade: boolean;
};

export type AutomationRun = {
  id: string;
  rule_id: string;
  rule_name: string;
  task_id: string | null;
  trigger_key: string;
  status: "running" | "succeeded" | "failed" | "skipped";
  attempts: number;
  error: string | null;
  started_at: string;
  finished_at: string | null;
};

export type SystemUpdate = {
  id: string;
  tag: string;
  commit_sha: string;
  from_build: string | null;
  status: SystemUpdateStatus;
  requested_by_user_id: string | null;
  hook_build_uuid: string | null;
  build_uuid: string | null;
  error: string | null;
  requested_at: string;
  started_at: string | null;
  finished_at: string | null;
};

export type SystemDeployment = {
  id: string;
  tag: string | null;
  commit_sha: string;
  version_id: string | null;
  source: "update" | "push";
  update_id: string | null;
  build_uuid: string | null;
  deployed_at: string;
};

export type Release = {
  tag: string;
  commit_sha: string;
  name: string | null;
  notes: string | null;
  url: string | null;
  published_at: string | null;
};

/** What is known about the official metadata of the latest release (docs/contracts/README.md). */
export type ReleaseMetadataStatus =
  | "ok"
  | "missing"
  | "unavailable"
  | "invalid"
  | "unsupported_schema"
  | "mismatch"
  | "not_stable";

export type SecurityFix = {
  id: string;
  severity: "low" | "moderate" | "high" | "critical";
  fixed_in: string;
  introduced_in: string | null;
  url: string;
};

/** What the official metadata says about the running version; "unknown" (security: null) whenever it cannot say. */
export type ReleaseAssessment = {
  version: string | null;
  support: "supported" | "unsupported" | "unknown";
  security_fixes: SecurityFix[] | null;
  direct_upgrade: "verified" | "unverified" | "unknown";
};

/** GET /api/system/update: what runs, the latest release, and the update in progress. */
export type SystemUpdateOverview = {
  running: { version: string; build: string | null; tag: string | null; commit_sha: string | null };
  latest: Release | null;
  checked_at: string | null;
  check_error: string | null;
  /** False when the installation switched the check off (UPDATE_CHECK=off). */
  check_enabled: boolean;
  /** When `latest` was read from GitHub: older than `checked_at` after a check that failed. */
  release_checked_at: string | null;
  check_stale: boolean;
  metadata_status: ReleaseMetadataStatus | null;
  /** The official metadata of `latest`, only when valid for it. */
  metadata: {
    version: string;
    release_notes_url: string;
    support: { minimum_version: string | null };
    direct_upgrade: { status: "verified" | "unverified"; verified_from: string[]; minimum_version: string | null };
  } | null;
  assessment: ReleaseAssessment;
  update_available: boolean;
  hook_configured: boolean;
  /** "control_plane": a managed instance, updated by its provider and not from the app. */
  managed_by?: "control_plane" | null;
  active: SystemUpdate | null;
  updates: SystemUpdate[];
  deployments: SystemDeployment[];
};

/**
 * GET /api/system/version-report, with the API's own keys: `payload` is shown as the very body that is sent.
 * The opt-in version report: off until an admin of the installation says yes.
 */
export type VersionReportOverview = {
  /** Null: nobody chose yet, which is off. */
  choice: "on" | "off" | null;
  decidedAt: string | null;
  /** Why nothing can be sent whatever is chosen; a yes is not taken while one stands. */
  blockedBy:
    | "managed"
    | "forced_off"
    | "no_destination"
    | "invalid_destination"
    | "version"
    | "build"
    | "database"
    | "channel"
    | null;
  /** True only while reports are really sent. */
  sending: boolean;
  destination: string | null;
  instanceId: string | null;
  /** The body of the report; `instanceId` is null until the first yes makes one. Null when it cannot be built. */
  payload: {
    schemaVersion: 1;
    instanceId: string | null;
    version: string;
    build: string;
    database: "d1" | "postgresql";
    releaseChannel: "stable" | "edge";
  } | null;
  nextSendAt: string | null;
  lastAttemptAt: string | null;
  lastResult: "sent" | "rejected" | "redirected" | "rate_limited" | "unavailable" | "unreachable" | null;
  lastSentAt: string | null;
};

/** Where the organization and the signed-in member are in the first-run setup. */
export type OnboardingState = {
  /** The first owner went through the walk-through (or the organization was already in use). */
  onboarded: boolean;
  checklist_dismissed: boolean;
  /** The signed-in member saw the welcome. */
  welcomed: boolean;
  /** The sample project, while the organization still has it. */
  sample_project_id: string | null;
  steps: {
    project: boolean;
    invite: boolean;
    /** Null outside the installation's own organization, or for someone who cannot run updates. */
    updates: boolean | null;
  };
};

/** One item of the announcements tab (docs/announcements.md). */
export type AnnouncementItem = {
  /** An announcement's id; "release:<tag>" or "release-available:<tag>" for the updates of ProjectFlare. */
  id: string;
  kind: "announcement" | "release" | "releaseAvailable";
  /** The announcement's title, or the release's tag. */
  title: string;
  /** Markdown. */
  body: string;
  author_name: string | null;
  created_at: string;
  read: boolean;
  url: string | null;
};

export type AnnouncementList = { items: AnnouncementItem[]; unread_count: number };

/** A project's open tasks, counted: how many, and how many are past their due date. */
export type ProjectTaskFigures = { project_id: string; open: number; overdue: number };

/** One row of a CSV file, by field, as the import page sends it (docs/csv-import.md). */
export type TaskImportRow = {
  line: number;
  key?: string;
  title?: string;
  description?: string;
  status?: string;
  priority?: string;
  assignee?: string;
  category?: string;
  milestone?: string;
  tags?: string;
  starts_on?: string;
  due_on?: string;
};

export type TaskImportIssue = { field: string; code: string };

export type TaskImportResult = {
  rows: {
    line: number;
    result: "ok" | "error" | "skipped" | "warning";
    errors: TaskImportIssue[];
    warnings: TaskImportIssue[];
    task_id?: string;
  }[];
  new_categories: string[];
  new_milestones: string[];
};
