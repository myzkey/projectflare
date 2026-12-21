import {
  effectiveProjectRole,
  hasProjectRole,
  isWorkspaceAdmin,
  type ProjectRole,
  type WorkspaceRole,
} from "../../../../core/src/domain/access";
import { type TokenRestriction, tokenProjectAccessError } from "../../../../core/src/domain/api-token";
import { ApplicationError } from "../../../../core/src/domain/errors";
import type { ProjectResourceKind } from "../../../../core/src/ports/members";
import { createD1MemberRepository } from "../../infrastructure/database/repositories/member-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import { hasDatabase } from "../../infrastructure/database/database";

/** What the signed-in user may do. Every /api route checks it before doing anything (see `authorizeApiRoute`). */
export type RequestAccess = {
  user: AccessUser;
  /** Set when the request is made with an API token: it can only narrow what the user may do. */
  token: TokenRestriction | null;
  workspaceRole(workspaceId: string): Promise<WorkspaceRole | null>;
  /** The user's role in the project; throws 404 when the project does not exist and 403 when the role is too low. */
  requireProject(projectId: string, required: ProjectRole): Promise<ProjectRole>;
  projectRole(projectId: string): Promise<ProjectRole | null>;
  /** Like requireProject, for the project that a task, wiki page, attachment or notification belongs to. */
  requireResource(kind: ProjectResourceKind, id: string, required: ProjectRole): Promise<void>;
  requireWorkspace(workspaceId: string, admin?: boolean): Promise<WorkspaceRole>;
  /** Keeps the projects the user can open. */
  visibleProjects<T extends { id: string; workspace_id: string }>(projects: T[]): Promise<T[]>;
  isAdminSomewhere(): Promise<boolean>;
};

export function createRequestAccess(env: Env, user: AccessUser, token: TokenRestriction | null = null): RequestAccess {
  const members = createD1MemberRepository(env);
  const workspaceRoles = new Map<string, Promise<WorkspaceRole | null>>();
  const projectRoles = new Map<string, Promise<{ role: ProjectRole | null } | null>>();

  const workspaceRole = (workspaceId: string) => {
    if (token && token.workspaceId !== workspaceId) return Promise.resolve(null);
    if (!workspaceRoles.has(workspaceId))
      workspaceRoles.set(workspaceId, members.findWorkspaceRole(workspaceId, user.id));
    return workspaceRoles.get(workspaceId) as Promise<WorkspaceRole | null>;
  };
  const projectAccess = (projectId: string) => {
    if (!projectRoles.has(projectId)) {
      projectRoles.set(
        projectId,
        members.findProjectAccess(projectId, user.id).then((access) => {
          if (!access) return null;
          const role = effectiveProjectRole(access.workspaceRole, access.projectRole);
          // A token limited to other projects or another organization does not see this one at all.
          const hidden =
            token &&
            tokenProjectAccessError(token, { id: projectId, workspace_id: access.workspaceId }, "viewer") !== null;
          return { role: hidden ? null : role };
        }),
      );
    }
    return projectRoles.get(projectId) as Promise<{ role: ProjectRole | null } | null>;
  };

  const requireProject = async (projectId: string, required: ProjectRole): Promise<ProjectRole> => {
    // Demo data (no D1) has projects that are not in the database: everything is open there.
    if (!hasDatabase(env)) return "admin";
    const access = await projectAccess(projectId);
    // Someone outside the project does not learn that it exists.
    if (!access?.role) throw new ApplicationError("project_not_found", 404);
    if (!hasProjectRole(access.role, required)) throw new ApplicationError("forbidden", 403);
    if (token && required !== "viewer" && token.accessLevel !== "write") {
      throw new ApplicationError("token_read_only", 403);
    }
    return access.role;
  };

  return {
    user,
    token,
    workspaceRole,
    projectRole: async (projectId) => (await projectAccess(projectId))?.role ?? null,
    requireProject,
    requireResource: async (kind, id, required) => {
      if (!hasDatabase(env)) return;
      const projectId = await members.findProjectIdOf(kind, id);
      if (!projectId) throw new ApplicationError("not_found", 404);
      await requireProject(projectId, required);
    },
    requireWorkspace: async (workspaceId, admin = false) => {
      const role = await workspaceRole(workspaceId);
      if (!role) throw new ApplicationError("workspace_not_found", 404);
      if (admin && !isWorkspaceAdmin(role)) throw new ApplicationError("forbidden", 403);
      // Administering the organization (members, plugins, projects) is never done with a token.
      if (admin && token) throw new ApplicationError("forbidden", 403);
      return role;
    },
    visibleProjects: async (projects) => {
      if (!hasDatabase(env)) return projects;
      const roles = new Map((await members.listUserWorkspaceRoles(user.id)).map((row) => [row.workspace_id, row.role]));
      const memberOf = new Set(await members.listUserProjectIds(user.id));
      return projects.filter((project) => {
        if (token && tokenProjectAccessError(token, project, "viewer")) return false;
        const role = roles.get(project.workspace_id);
        return isWorkspaceAdmin(role) || (role && memberOf.has(project.id));
      });
    },
    isAdminSomewhere: async () =>
      !token &&
      (!hasDatabase(env) || (await members.listUserWorkspaceRoles(user.id)).some((row) => isWorkspaceAdmin(row.role))),
  };
}

type Check = (access: RequestAccess, params: string[]) => Promise<unknown>;

const anyone: Check = async () => undefined;
const workspaceMember: Check = (access, [workspaceId]) => access.requireWorkspace(workspaceId);
const workspaceAdmin: Check = (access, [workspaceId]) => access.requireWorkspace(workspaceId, true);
const project =
  (required: ProjectRole): Check =>
  (access, [projectId]) =>
    access.requireProject(projectId, required);
const via =
  (kind: ProjectResourceKind, required: ProjectRole): Check =>
  (access, [id]) =>
    access.requireResource(kind, id, required);
/** Changing one's own inbox (the route finds the notification by id and caller): not with a read-only token. */
const ownInbox: Check = async (access) => {
  if (access.token && access.token.accessLevel !== "write") throw new ApplicationError("token_read_only", 403);
};
const workspaceInbox: Check = async (access, params) => {
  await workspaceMember(access, params);
  await ownInbox(access, params);
};
const adminSomewhere: Check = async (access) => {
  if (!(await access.isAdminSomewhere())) throw new ApplicationError("forbidden", 403);
};

const seg = "([^/]+)";
/**
 * Who may call each route. A route missing here is refused, so a new endpoint must say who may use it.
 * Member and invitation routes check the finer rules (owners, last owner) in their use cases.
 */
const rules: [method: string, pattern: string, check: Check][] = [
  ["GET", "/api/me", anyone],
  // Everyone may rename themselves, even before joining an organization.
  ["PATCH", "/api/me", anyone],
  ["GET", "/api/plugins/catalog", anyone],
  ["GET", "/api/workspaces", anyone],
  // Tokens belong to their creator; the use cases check ownership (admins may also revoke).
  ["GET", `/api/workspaces/${seg}/api-tokens`, workspaceMember],
  ["POST", `/api/workspaces/${seg}/api-tokens`, workspaceMember],
  ["DELETE", `/api/api-tokens/${seg}`, anyone],
  ["GET", `/api/workspaces/${seg}/audit-logs`, workspaceAdmin],
  ["POST", "/api/workspaces", adminSomewhere],
  ["GET", `/api/workspaces/${seg}`, workspaceMember],
  ["PATCH", `/api/workspaces/${seg}`, workspaceAdmin],
  ["GET", `/api/workspaces/${seg}/members`, workspaceMember],
  ["GET", `/api/workspaces/${seg}/members/${seg}`, workspaceMember],
  ["PATCH", `/api/workspaces/${seg}/members/${seg}`, workspaceAdmin],
  ["DELETE", `/api/workspaces/${seg}/members/${seg}`, workspaceAdmin],
  ["GET", `/api/workspaces/${seg}/invitations`, workspaceAdmin],
  // Project admins may invite into their project; the use case checks that.
  ["POST", `/api/workspaces/${seg}/invitations`, workspaceAdmin],
  ["POST", `/api/invitations/${seg}/resend`, anyone],
  ["DELETE", `/api/invitations/${seg}`, anyone],
  ["GET", `/api/invite/${seg}`, anyone],
  ["POST", `/api/invite/${seg}/accept`, anyone],
  ["GET", `/api/workspaces/${seg}/plugins`, workspaceMember],
  ["POST", `/api/workspaces/${seg}/plugins`, workspaceAdmin],
  ["PATCH", `/api/workspaces/${seg}/plugins/${seg}`, workspaceAdmin],
  ["GET", `/api/workspaces/${seg}/plugins/${seg}/routes/${seg}`, workspaceMember],
  ["POST", `/api/workspaces/${seg}/plugins/${seg}/routes/${seg}`, workspaceMember],
  ["GET", `/api/workspaces/${seg}/projects`, workspaceMember],
  // Only tasks of projects the caller can see (listWorkspaceTasks filters them).
  ["GET", `/api/workspaces/${seg}/tasks`, workspaceMember],
  // A task by its key (PF-142): the route also checks that the caller can see its project.
  ["GET", `/api/workspaces/${seg}/tasks/${seg}`, workspaceMember],
  // The caller's own inbox: the routes only ever read and change the caller's notifications.
  ["GET", `/api/workspaces/${seg}/inbox`, workspaceMember],
  ["GET", `/api/workspaces/${seg}/inbox/unread-count`, workspaceMember],
  ["POST", `/api/workspaces/${seg}/inbox/read-all`, workspaceInbox],
  ["PATCH", `/api/inbox/${seg}`, ownInbox],
  ["POST", `/api/workspaces/${seg}/projects`, workspaceAdmin],
  ["GET", `/api/workspaces/${seg}/github/repositories`, workspaceMember],
  ["POST", `/api/workspaces/${seg}/github/repositories`, workspaceAdmin],
  ["GET", "/api/projects", anyone],
  ["GET", `/api/projects/${seg}`, project("viewer")],
  ["PATCH", `/api/projects/${seg}`, project("admin")],
  ["GET", `/api/projects/${seg}/members`, project("viewer")],
  ["POST", `/api/projects/${seg}/members`, project("admin")],
  ["PATCH", `/api/projects/${seg}/members/${seg}`, project("admin")],
  ["DELETE", `/api/projects/${seg}/members/${seg}`, project("admin")],
  ["GET", `/api/projects/${seg}/github/events`, project("viewer")],
  ["GET", `/api/projects/${seg}/webhook-endpoints`, project("admin")],
  ["POST", `/api/projects/${seg}/webhook-endpoints`, project("admin")],
  ["GET", `/api/projects/${seg}/notification-channels`, project("admin")],
  ["POST", `/api/projects/${seg}/notification-channels`, project("admin")],
  ["GET", `/api/projects/${seg}/notifications`, project("viewer")],
  ["POST", `/api/projects/${seg}/notifications`, project("editor")],
  ["GET", `/api/projects/${seg}/tasks`, project("viewer")],
  ["POST", `/api/projects/${seg}/tasks`, project("editor")],
  ["GET", `/api/projects/${seg}/statuses`, project("viewer")],
  ["POST", `/api/projects/${seg}/statuses`, project("admin")],
  ["PATCH", `/api/projects/${seg}/statuses/${seg}`, project("admin")],
  ["GET", `/api/projects/${seg}/dependencies`, project("viewer")],
  ["GET", `/api/projects/${seg}/metrics`, project("viewer")],
  ["GET", `/api/projects/${seg}/automations`, project("viewer")],
  ["POST", `/api/projects/${seg}/automations`, project("admin")],
  ["PATCH", `/api/projects/${seg}/automations/${seg}`, project("admin")],
  ["DELETE", `/api/projects/${seg}/automations/${seg}`, project("admin")],
  ["GET", `/api/projects/${seg}/automation-runs`, project("admin")],
  ["GET", `/api/projects/${seg}/wiki`, project("viewer")],
  ["POST", `/api/projects/${seg}/wiki`, project("editor")],
  ["PATCH", `/api/tasks/${seg}`, via("task", "editor")],
  ["GET", `/api/tasks/${seg}/history`, via("task", "viewer")],
  ["GET", `/api/tasks/${seg}/dependencies`, via("task", "viewer")],
  ["POST", `/api/tasks/${seg}/dependencies`, via("task", "editor")],
  ["GET", `/api/tasks/${seg}/comments`, via("task", "viewer")],
  ["POST", `/api/tasks/${seg}/comments`, via("task", "editor")],
  ["GET", `/api/tasks/${seg}/attachments`, via("task", "viewer")],
  ["POST", `/api/tasks/${seg}/attachments`, via("task", "editor")],
  ["GET", `/api/wiki/${seg}`, via("wiki_page", "viewer")],
  ["PATCH", `/api/wiki/${seg}`, via("wiki_page", "editor")],
  ["GET", `/api/wiki/${seg}/revisions`, via("wiki_page", "viewer")],
  ["GET", `/api/wiki/${seg}/revisions/${seg}`, via("wiki_page", "viewer")],
  ["POST", `/api/wiki/${seg}/revisions/${seg}/restore`, via("wiki_page", "editor")],
  ["GET", `/api/wiki/${seg}/attachments`, via("wiki_page", "viewer")],
  ["POST", `/api/wiki/${seg}/attachments`, via("wiki_page", "editor")],
  ["GET", `/api/attachments/${seg}/content`, via("attachment", "viewer")],
  ["PATCH", `/api/notifications/${seg}`, via("notification", "viewer")],
];

const compiled = rules.map(([method, pattern, check]) => ({ method, regex: new RegExp(`^${pattern}$`), check }));

/** Routes that do not use the signed-in user: they check a signature or token of their own. */
export function isPublicApiRoute(method: string, path: string) {
  return (
    path === "/api/health" ||
    (method === "POST" && path === "/api/github/webhook") ||
    (method === "POST" && /^\/api\/webhooks\/generic\/[^/]+$/.test(path))
  );
}

/** Throws unless the user may call the route; a route with no rule is refused. */
export async function authorizeApiRoute(method: string, path: string, access: RequestAccess) {
  for (const rule of compiled) {
    if (rule.method !== method) continue;
    const match = rule.regex.exec(path);
    if (!match) continue;
    await rule.check(access, match.slice(1).map(decodeURIComponent));
    return;
  }
  throw new ApplicationError("not_found", 404);
}

export const authorizationRules = rules.map(([method, pattern]) => ({ method, pattern }));
