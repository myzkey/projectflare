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
import type { MemberRepository, ProjectAccess } from "../../ports/members";

/** What the access policy reads: where people stand (their roles), never who may do what. */
export type AccessFacts = Pick<
  MemberRepository,
  | "findWorkspaceRole"
  | "listUserWorkspaceRoles"
  | "findProjectAccess"
  | "listProjectAccess"
  | "findProjectIdOf"
  | "listUserProjectRoles"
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
  /** projectRole for many projects, read together (one query for those not looked up yet in this request). */
  projectRoles(projectIds: readonly string[]): Promise<ReadonlyMap<string, ProjectRole | null>>;
  /** Like requireProject, for the project that a task, wiki page or attachment belongs to. */
  requireResource(kind: ProjectResourceKind, id: string, required: ProjectRole): Promise<void>;
  requireWorkspace(workspaceId: string, admin?: boolean): Promise<WorkspaceRole>;
  /**
   * For reporting AI Activity: the request is made with a recording token that names the project, and its user edits
   * the project (404 when out of sight, 403 otherwise). The project's workspace back.
   */
  requireAiActivityReport(projectId: string): Promise<{ workspaceId: string }>;
  /** Keeps the projects the user can open. */
  visibleProjects<T extends { id: string; workspaceId: string }>(projects: T[]): Promise<T[]>;
  isAdminSomewhere(): Promise<boolean>;
};

/** The part of a request's access a use case needs. */
export type Actor<K extends keyof RequestAccess = keyof RequestAccess> = Pick<RequestAccess, K>;

const readOnlyToken = (token: TokenRestriction | null) => Boolean(token && token.accessLevel !== "write");
/** A token that only reports AI Activity: everything else sees nothing through it. */
const recordingToken = (token: TokenRestriction | null) => token?.purpose === "ai_activity";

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
    // A token reaches only its own organization; a recording token none (it only reports).
    if (token && (token.workspaceId !== workspaceId || recordingToken(token))) return Promise.resolve(null);
    if (!workspaceRoles.has(workspaceId))
      workspaceRoles.set(workspaceId, members.findWorkspaceRole(workspaceId, user.id));
    return workspaceRoles.get(workspaceId) as Promise<WorkspaceRole | null>;
  };
  /** The role the facts give the user in the project, or null when a token keeps it out of sight. */
  const accessFrom = (projectId: string, access: ProjectAccess | null): { role: ProjectRole | null } | null => {
    if (!access) return null;
    const role = effectiveProjectRole(access.workspaceRole, access.projectRole);
    // A token limited to other projects or another organization does not see this one at all.
    const hidden =
      recordingToken(token) ||
      (token && tokenProjectAccessError(token, { id: projectId, workspaceId: access.workspaceId }, "viewer") !== null);
    return { role: hidden ? null : role };
  };
  const projectAccess = (projectId: string) => {
    if (!projectRoles.has(projectId)) {
      projectRoles.set(
        projectId,
        members.findProjectAccess(projectId, user.id).then((access) => accessFrom(projectId, access)),
      );
    }
    return projectRoles.get(projectId) as Promise<{ role: ProjectRole | null } | null>;
  };
  const projectAccesses = async (projectIds: readonly string[]) => {
    const ids = [...new Set(projectIds)];
    const missing = ids.filter((projectId) => !projectRoles.has(projectId));
    if (missing.length) {
      const found = members
        .listProjectAccess(missing, user.id)
        .then((rows) => new Map(rows.map((row) => [row.projectId, row])));
      for (const projectId of missing) {
        projectRoles.set(
          projectId,
          found.then((byId) => accessFrom(projectId, byId.get(projectId) ?? null)),
        );
      }
    }
    return new Map(
      await Promise.all(
        ids.map(async (projectId) => [projectId, (await projectAccess(projectId))?.role ?? null] as const),
      ),
    );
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
    projectRoles: projectAccesses,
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
    requireAiActivityReport: async (projectId) => {
      if (!token || !recordingToken(token)) throw new ApplicationError("ai_activity_token_required", 403);
      const access = await members.findProjectAccess(projectId, user.id);
      const role = access ? effectiveProjectRole(access.workspaceRole, access.projectRole) : null;
      if (
        !access ||
        !role ||
        tokenProjectAccessError(token, { id: projectId, workspaceId: access.workspaceId }, "editor")
      ) {
        throw new ApplicationError("project_not_found", 404);
      }
      if (!hasProjectRole(role, "editor")) throw new ApplicationError("forbidden", 403);
      return { workspaceId: access.workspaceId };
    },
    visibleProjects: async (projects) => {
      if (recordingToken(token)) return [];
      const roles = new Map((await members.listUserWorkspaceRoles(user.id)).map((row) => [row.workspaceId, row.role]));
      const projectRoles = new Map(
        (await members.listUserProjectRoles(user.id)).map((row) => [row.projectId, row.role]),
      );
      return projects.filter((project) => {
        if (token && tokenProjectAccessError(token, project, "viewer")) return false;
        return effectiveProjectRole(roles.get(project.workspaceId), projectRoles.get(project.id)) !== null;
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
  // A recording token and the reporting operations go only with each other.
  if (recordingToken(access.token) && requirement.on !== "aiActivityReport") {
    throw new ApplicationError("token_purpose", 403);
  }
  switch (requirement.on) {
    case "aiActivityReport":
      await access.requireAiActivityReport(target);
      break;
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
