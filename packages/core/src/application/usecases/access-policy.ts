import {
  effectiveProjectRole,
  hasProjectRole,
  isWorkspaceAdmin,
  type ProjectResourceKind,
  type ProjectRole,
  type WorkspaceRole,
} from "../../domain/access";
import { type AccessOperation, type AccessRequirement, accessRequirements } from "../../domain/access-policy";
import { type TokenRestriction, tokenProjectAccessError } from "../../domain/api-token";
import { ApplicationError } from "../../domain/errors";
import type { MemberRepository } from "../../ports/members";

/** What the access policy reads: where people stand (their roles), never who may do what. */
export type AccessFacts = Pick<
  MemberRepository,
  "findWorkspaceRole" | "listUserWorkspaceRoles" | "findProjectAccess" | "findProjectIdOf" | "listUserProjectRoles"
>;

/**
 * What the signed-in user (the actor of a request) may do. Every API operation checks it before doing anything (see
 * `accessPolicy`), and use cases that show only what the actor may see take it.
 */
export type RequestAccess<User extends { id: string } = { id: string }> = {
  user: User;
  /** Set when the request is made with an API token: it can only narrow what the user may do. */
  token: TokenRestriction | null;
  workspaceRole(workspaceId: string): Promise<WorkspaceRole | null>;
  /** The user's role in the project; throws 404 when the project does not exist and 403 when the role is too low. */
  requireProject(projectId: string, required: ProjectRole): Promise<ProjectRole>;
  projectRole(projectId: string): Promise<ProjectRole | null>;
  /** Like requireProject, for the project that a task, wiki page or attachment belongs to. */
  requireResource(kind: ProjectResourceKind, id: string, required: ProjectRole): Promise<void>;
  requireWorkspace(workspaceId: string, admin?: boolean): Promise<WorkspaceRole>;
  /** Keeps the projects the user can open. */
  visibleProjects<T extends { id: string; workspace_id: string }>(projects: T[]): Promise<T[]>;
  isAdminSomewhere(): Promise<boolean>;
};

/** The part of a request's access a use case needs. */
export type Actor<K extends keyof RequestAccess = keyof RequestAccess> = Pick<RequestAccess, K>;

const readOnlyToken = (token: TokenRestriction | null) => Boolean(token && token.accessLevel !== "write");

/** The access of one request, its lookups remembered for the request. */
export function createRequestAccess<User extends { id: string }>(
  user: User,
  token: TokenRestriction | null,
  ports: { members: AccessFacts },
): RequestAccess<User> {
  const { members } = ports;
  const workspaceRoles = new Map<string, Promise<WorkspaceRole | null>>();
  const projectRoles = new Map<string, Promise<{ role: ProjectRole | null } | null>>();

  const workspaceRole = (workspaceId: string) => {
    // A token reaches only its own organization.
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
    const access = await projectAccess(projectId);
    // Someone outside the project does not learn that it exists.
    if (!access?.role) throw new ApplicationError("project_not_found", 404);
    if (!hasProjectRole(access.role, required)) throw new ApplicationError("forbidden", 403);
    if (required !== "viewer" && readOnlyToken(token)) throw new ApplicationError("token_read_only", 403);
    return access.role;
  };

  return {
    user,
    token,
    workspaceRole,
    projectRole: async (projectId) => (await projectAccess(projectId))?.role ?? null,
    requireProject,
    requireResource: async (kind, id, required) => {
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
      const roles = new Map((await members.listUserWorkspaceRoles(user.id)).map((row) => [row.workspace_id, row.role]));
      const projectRoles = new Map(
        (await members.listUserProjectRoles(user.id)).map((row) => [row.project_id, row.role]),
      );
      return projects.filter((project) => {
        if (token && tokenProjectAccessError(token, project, "viewer")) return false;
        return effectiveProjectRole(roles.get(project.workspace_id), projectRoles.get(project.id)) !== null;
      });
    },
    isAdminSomewhere: async () =>
      !token && (await members.listUserWorkspaceRoles(user.id)).some((row) => isWorkspaceAdmin(row.role)),
  };
}

/** Throws unless the request's access meets the requirement; `target` is the id the operation names first. */
async function requireAccess(
  access: RequestAccess,
  requirement: AccessRequirement,
  target: string,
  config: AccessPolicyConfig,
): Promise<void> {
  switch (requirement.on) {
    case "user":
      break;
    case "workspace":
      await access.requireWorkspace(target, requirement.role === "admin");
      if ("noToken" in requirement && requirement.noToken && access.token) {
        throw new ApplicationError("forbidden", 403);
      }
      break;
    case "installation":
      await access.requireWorkspace(config.installationWorkspaceId, true);
      break;
    case "anyWorkspaceAdmin":
      if (!(await access.isAdminSomewhere())) throw new ApplicationError("forbidden", 403);
      break;
    case "project":
      await access.requireProject(target, requirement.role);
      break;
    default:
      await access.requireResource(requirement.on, target, requirement.role);
  }
  if ("writes" in requirement && requirement.writes && readOnlyToken(access.token)) {
    throw new ApplicationError("token_read_only", 403);
  }
}

export type AccessPolicyConfig = {
  /** The organization the installation was set up with: its admins administer the installation. */
  installationWorkspaceId: string;
};

/** Who may do what (`accessRequirements`), applied to one request's access. */
export function accessPolicy(config: AccessPolicyConfig) {
  return {
    requirementOf: (operation: AccessOperation): AccessRequirement => accessRequirements[operation],
    /** Throws (404, 403) unless the actor may do the operation on `target`, the id the operation names first. */
    authorize: (access: RequestAccess, operation: AccessOperation, target = "") =>
      requireAccess(access, accessRequirements[operation], target, config),
  };
}

export type AccessPolicy = ReturnType<typeof accessPolicy>;
