import type {
  AccessUser,
  Attachment,
  InboxNotification,
  Project,
  ProjectMember,
  ProjectRole,
  Task,
  TaskStatusDefinition,
  Workspace,
} from "@/shared/api";

/** Sample data for the catalogue (Storybook) and its play tests: one organization, its projects and tasks. */
const createdAt = "2026-11-02T09:00:00.000Z";

export const me: AccessUser = { id: "user-mia", email: "mia@example.com", name: "Mia Chen", group: null };

export const workspace: Workspace = { id: "ws-acme", name: "Acme", my_role: "member" };

const project = (id: string, name: string, key: string, role: ProjectRole, color: string): Project => ({
  id,
  workspace_id: workspace.id,
  workspace_name: workspace.name,
  name,
  slug: id,
  key,
  icon: null,
  color,
  description: null,
  status: "active",
  starts_on: "2026-11-01",
  due_on: "2027-03-31",
  github_repository_url: null,
  my_role: role,
});

/** One project per role of the signed-in person: admin, editor and viewer. */
export const projects = [
  project("website", "Website relaunch", "WEB", "admin", "blue"),
  project("mobile", "Mobile app", "APP", "editor", "teal"),
  project("finance", "Finance reporting", "FIN", "viewer", "amber"),
];

const status = (id: string, name: string, color: string, position: number, done = false): TaskStatusDefinition => ({
  id,
  project_id: "",
  name,
  color,
  position,
  is_done: done ? 1 : 0,
  is_archived: id === "archived" ? 1 : 0,
  is_review: id === "review" ? 1 : 0,
  created_at: createdAt,
  updated_at: createdAt,
});

/** The default statuses, as every new project has them. */
export const statuses = [
  status("todo", "Todo", "#64748b", 1),
  status("in_progress", "In Progress", "#2563eb", 2),
  status("review", "Review", "#d97706", 3),
  status("done", "Done", "#16a34a", 4, true),
  status("archived", "Archived", "#6b7280", 5),
];

const member = (id: string, name: string, role: ProjectRole): ProjectMember => ({
  user_id: id,
  email: `${name.split(" ")[0]?.toLowerCase()}@example.com`,
  name,
  role,
  workspace_role: "member",
  created_at: createdAt,
});

export const members = [
  member(me.id, me.name, "admin"),
  member("user-noah", "Noah Patel", "editor"),
  member("user-lena", "Lena Fischer", "editor"),
  member("user-kenji", "Kenji Sato", "viewer"),
];

export function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-214",
    project_id: "website",
    title: "Update the pricing table",
    description: null,
    status: "in_progress",
    priority: "high",
    assignee_user_id: "user-noah",
    assignee_name: "Noah Patel",
    parent_task_id: null,
    category_id: null,
    milestone_id: null,
    tags: [],
    starts_on: "2026-12-01",
    due_on: "2026-12-30",
    progress: 40,
    source: null,
    number: 214,
    task_key: "WEB-214",
    version: 3,
    created_at: createdAt,
    updated_at: createdAt,
    ...overrides,
  };
}

export const tasks = [
  task(),
  task({ id: "task-215", number: 215, task_key: "WEB-215", title: "Move the blog to the new design", status: "todo" }),
  task({
    id: "task-031",
    project_id: "mobile",
    number: 31,
    task_key: "APP-31",
    title: "Crash when opening a notification offline",
    priority: "urgent",
    assignee_user_id: me.id,
    assignee_name: me.name,
  }),
  task({
    id: "task-007",
    project_id: "finance",
    number: 7,
    task_key: "FIN-7",
    title: "Close November",
    status: "done",
  }),
];

export function notification(overrides: Partial<InboxNotification> = {}): InboxNotification {
  return {
    id: "notification-1",
    workspace_id: workspace.id,
    kind: "commented",
    project_id: "website",
    project_name: "Website relaunch",
    project_slug: "website",
    task_id: "task-214",
    task_title: "Update the pricing table",
    task_key: "WEB-214",
    comment_id: "comment-1",
    actor_user_id: "user-noah",
    actor_name: "Noah Patel",
    excerpt: "The legacy plan still shows the old prices. Can we hide it before the March billing run?",
    read_at: null,
    created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    ...overrides,
  };
}

/** A small image drawn inline, so the catalogue loads nothing from the network. */
const sampleImage = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#e2e5e9"/><rect x="40" y="40" width="560" height="60" rx="8" fill="#3f5e8c"/><rect x="40" y="130" width="260" height="230" rx="8" fill="#ffffff"/><rect x="340" y="130" width="260" height="230" rx="8" fill="#ffffff"/></svg>',
)}`;

export function attachment(overrides: Partial<Attachment> = {}): Attachment {
  return {
    id: "attachment-1",
    workspace_id: workspace.id,
    project_id: "website",
    object_key: "attachments/pricing-mockup.svg",
    filename: "pricing-mockup.svg",
    content_type: "image/svg+xml",
    byte_size: 48_200,
    attachable_type: "task",
    attachable_id: "task-214",
    created_by_user_id: me.id,
    created_at: createdAt,
    url: sampleImage,
    markdown: "![pricing-mockup.svg](/api/attachments/attachment-1)",
    ...overrides,
  };
}
