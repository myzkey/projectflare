import type { ProjectRole, WorkspaceRole } from "../domain/access";
import type { Project, Workspace } from "../domain/project";
import type { NewTaskStatus } from "../domain/task";
import type { CalendarDate, HttpUrl, Name } from "../domain/values";

export type ProjectRepository = {
  /** The organizations the user belongs to, newest first, each with their role there: one query. */
  listUserWorkspaces(userId: string): Promise<(Workspace & { my_role: WorkspaceRole })[]>;
  /** Creates the organization with its owner; refused (`workspace_limit_reached`) past `maxOwnedWorkspaces`. */
  createWorkspace(workspace: Workspace, ownerUserId: string): Promise<void>;
  listProjects(workspaceId?: string): Promise<Project[]>;
  findProject(projectId: string): Promise<Project | null>;
  /**
   * Creates the project with its members (the use case puts its creator first, as admin) and the statuses it starts
   * with, all together.
   */
  createProject(project: Project, members: ProjectMemberInput[], statuses: NewTaskStatus[]): Promise<void>;
  /** Whether another project of the organization already uses the slug. */
  projectSlugTaken(workspaceId: string, slug: string, exceptProjectId?: string): Promise<boolean>;
  /** Whether another project of the organization already uses the key. */
  projectKeyTaken(workspaceId: string, key: string, exceptProjectId?: string): Promise<boolean>;
  /** The ids of the organization's members. */
  workspaceMemberIds(workspaceId: string): Promise<string[]>;
  updateProject(projectId: string, patch: ProjectUpdatePatch): Promise<void>;
};

export type ProjectMemberInput = { userId: string; role: ProjectRole };

/** What an update writes: the values a request may send are value objects, parsed by the use case. */
export type ProjectUpdatePatch = {
  name: Name;
  slug: string;
  key: string;
  icon: string | null;
  color: string | null;
  description: string | null;
  status: string;
  starts_on: CalendarDate | null;
  due_on: CalendarDate | null;
  github_repository_url: HttpUrl | null;
};

export type ProjectUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: {
    now(): string;
  };
  projects: ProjectRepository;
};
