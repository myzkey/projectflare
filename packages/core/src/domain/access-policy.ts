import type { ProjectResourceKind, ProjectRole } from "./access";

/**
 * Who may do what: every operation of the API (REST routes and MCP tools alike) and what it requires. An operation
 * missing here is refused, so a new one must say who may use it. The use cases check the finer rules (owners, the
 * last owner, whose a saved view is) themselves.
 *
 * Requests made with an API token can only do less than the user may:
 * - a read-only token does nothing that `writes` (and nothing that needs more than a project viewer): every
 *   operation that changes something either `writes` or is for editors or admins, whatever way in it has;
 * - a token never administers an organization or the installation, never leaves an organization for its user, and
 *   never makes organizations (`noToken`);
 * - a token reaches only its own organization, and only its projects when it names some (`tokenProjectAccessError`);
 * - a recording token (purpose `ai_activity`) does only `aiActivityReport` operations, and only they take one: it
 *   reads, lists and manages nothing else, and no other caller reports AI Activity.
 */
export type AccessRequirement =
  /** Any signed-in user; `writes`: a change, so not with a read-only token. */
  | { on: "user"; writes?: true }
  /** A member (or an admin) of the organization the operation names; `noToken`: never with a token. */
  | { on: "workspace"; role: "member" | "admin"; writes?: true; noToken?: true }
  /** The installation as a whole (updating it): the admins of the organization it was set up with. */
  | { on: "installation" }
  /** An admin of any organization, never with a token (making an organization). */
  | { on: "anyWorkspaceAdmin" }
  /** A role in the project the operation names; `writes` as above, for one's own things there. */
  | { on: "project"; role: ProjectRole; writes?: true }
  /** A role in the project that the task, wiki page or attachment the operation names belongs to. */
  | { on: ProjectResourceKind; role: ProjectRole }
  /** Reporting AI Activity to the project the operation names: a recording token for it, and an editor there. */
  | { on: "aiActivityReport" };

const user = { on: "user" } as const satisfies AccessRequirement;
const workspaceMember = { on: "workspace", role: "member" } as const satisfies AccessRequirement;
/** A member's own change in the organization. */
const workspaceMemberWrites = { on: "workspace", role: "member", writes: true } as const satisfies AccessRequirement;
/** A signed-in user's own change. */
const userWrites = { on: "user", writes: true } as const satisfies AccessRequirement;
const workspaceAdmin = { on: "workspace", role: "admin" } as const satisfies AccessRequirement;
const installation = { on: "installation" } as const satisfies AccessRequirement;
const project = (role: ProjectRole) => ({ on: "project", role }) as const satisfies AccessRequirement;
const task = (role: ProjectRole) => ({ on: "task", role }) as const satisfies AccessRequirement;
const wikiPage = (role: ProjectRole) => ({ on: "wiki_page", role }) as const satisfies AccessRequirement;

export const accessRequirements = {
  "profile.read": user,
  // Everyone may rename themselves, even before joining an organization.
  "profile.update": userWrites,
  "plugins.catalog": user,
  "workspaces.list": user,
  "projects.list": user,
  // Tokens belong to their creator; the use cases check ownership (admins may also revoke) and refuse tokens.
  "apiTokens.list": workspaceMember,
  "apiTokens.create": workspaceMemberWrites,
  "apiTokens.revoke": userWrites,
  "auditLog.read": workspaceAdmin,
  "announcements.read": workspaceMember,
  "announcements.markRead": workspaceMemberWrites,
  "announcements.manage": workspaceAdmin,
  // Any member adds the organization's emoji; the use case lets only its uploader or an admin delete one.
  "customEmojis.read": workspaceMember,
  "customEmojis.manage": workspaceMemberWrites,
  "onboarding.read": workspaceMember,
  "onboarding.welcome": workspaceMemberWrites,
  "onboarding.manage": workspaceAdmin,
  "sampleProject.delete": workspaceAdmin,
  "installation.manage": installation,
  "workspace.create": { on: "anyWorkspaceAdmin" },
  "workspace.read": workspaceMember,
  "workspace.update": workspaceAdmin,
  "members.read": workspaceMember,
  "members.manage": workspaceAdmin,
  // Any member may leave by themselves (only the last owner cannot; the use case checks that), never with a token.
  "membership.leave": { on: "workspace", role: "member", noToken: true },
  "invitations.read": workspaceAdmin,
  // Project admins may invite into their project; the use case checks that.
  "invitations.create": workspaceAdmin,
  // The use cases check whose invitation it is (its organization's admins, never with a token; anyone else is
  // told it does not exist), or the invitation's token.
  "invitations.manageOwn": userWrites,
  "invitations.open": user,
  "invitations.accept": userWrites,
  "plugins.read": workspaceMember,
  "plugins.manage": workspaceAdmin,
  // A plugin's route read (GET) and posted to: what it does with a POST is the plugin's, so it counts as a change.
  "plugins.useRoutes": workspaceMember,
  "plugins.postToRoutes": workspaceMemberWrites,
  "workspace.projects.read": workspaceMember,
  // Only tasks of projects the caller can see (the use cases filter them), a task by key (PF-142) included.
  "workspace.tasks.read": workspaceMember,
  // The caller's own inbox: the use cases only ever read and change the caller's notifications.
  "inbox.read": workspaceMember,
  "inbox.markAllRead": workspaceMemberWrites,
  "inbox.mark": userWrites,
  "projects.create": workspaceAdmin,
  // The repositories linked to a project only to those who can open it (the use case filters them).
  "github.repositories.read": workspaceMember,
  "github.manage": workspaceAdmin,
  "project.read": project("viewer"),
  "project.update": project("admin"),
  // Milestones and categories are planned by those who edit the tasks (a task's form makes them by name).
  "project.planning.read": project("viewer"),
  "project.planning.edit": project("editor"),
  "views.read": project("viewer"),
  // One's own saved views: any member, but not with a read-only token. The use case checks whose they are, and
  // that only editors change what the project shares.
  "views.editOwn": { on: "project", role: "viewer", writes: true },
  "templates.read": project("viewer"),
  "templates.edit": project("editor"),
  "tasks.import": project("editor"),
  "recurrences.read": project("viewer"),
  "recurrences.edit": project("editor"),
  // Everything of the project at once, members' addresses included: its admins only.
  "project.export": project("admin"),
  "projectMembers.read": project("viewer"),
  "projectMembers.manage": project("admin"),
  "github.events.read": project("viewer"),
  // Webhook endpoints and events (sending a failed GitHub event again), notification channels.
  "project.integrations.manage": project("admin"),
  "notifications.read": project("viewer"),
  "notifications.send": project("editor"),
  "tasks.read": project("viewer"),
  // Making tasks, and one change to several (the use case checks that every task belongs to the project).
  "tasks.edit": project("editor"),
  "statuses.read": project("viewer"),
  "statuses.manage": project("admin"),
  "dependencies.read": project("viewer"),
  "metrics.read": project("viewer"),
  // Non-admins see the rules with what their actions send masked (the use case masks them).
  "automations.read": project("viewer"),
  // Editing the rules, their runs, and retrying one (a retry runs the rule's actions again).
  "automations.manage": project("admin"),
  "wiki.read": project("viewer"),
  "wiki.create": project("editor"),
  "task.read": task("viewer"),
  "task.edit": task("editor"),
  "wikiPage.read": wikiPage("viewer"),
  "wikiPage.edit": wikiPage("editor"),
  "attachment.read": { on: "attachment", role: "viewer" },
  // AI Activity (docs/ai-activity.md): whether the project shares it is read by its members and set by its admins;
  // reports come only from a recording token, whose user edits the project (the use case checks that it shares).
  "aiActivity.settings.read": project("viewer"),
  "aiActivity.read": project("viewer"),
  "aiActivity.settings.manage": project("admin"),
  "aiActivity.report": { on: "aiActivityReport" },
  // One's own sessions (the use case lets the project's admins delete anyone's); never with a recording or read-only
  // token. Deleting everyone's is for the project's admins.
  "aiActivity.delete": { on: "project", role: "viewer", writes: true },
  "aiActivity.deleteAll": { on: "project", role: "admin", writes: true },
  // Linking an activity to a task of the project, by hand (#99): its editors, as for the task itself.
  "aiActivity.link": { on: "project", role: "editor", writes: true },
} as const satisfies Record<string, AccessRequirement>;

export type AccessOperation = keyof typeof accessRequirements;

export const accessOperations = Object.keys(accessRequirements) as AccessOperation[];
