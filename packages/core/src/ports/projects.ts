import type { ProjectRole, WorkspaceRole } from "../domain/access";
import type { Project, Workspace } from "../domain/project";
import type { NewTaskStatus } from "../domain/task";
import type { LimitPorts } from "./instance";
import type { CalendarDate, HttpUrl, Name } from "../domain/values";
import type { Clock } from "./clock";

/** An organization the user belongs to, with their role there. */
export type UserWorkspace = Workspace & { myRole: WorkspaceRole };

export type ProjectRepository = {
  /** The organizations the user belongs to, newest first, each with their role there: one query. */
  listUserWorkspaces(userId: string): Promise<UserWorkspace[]>;
  /**
   * Creates the organization with its owner (the use case keeps it within `maxOwnedWorkspaces`), both stamped with
   * the workspace's `createdAt` / `updatedAt`.
   */
  createWorkspace(workspace: Workspace, ownerUserId: string): Promise<void>;
  /** Takes back an organization just created, with its members: used when a limit was passed concurrently. */
  deleteWorkspace(workspaceId: string): Promise<void>;
  listProjects(workspaceId?: string): Promise<Project[]>;
  findProject(projectId: string): Promise<Project | null>;
  /**
   * Creates the project with its members (the use case puts its creator first, as admin) and the statuses it starts
   * with, all together, all stamped with the project's `createdAt` / `updatedAt` (the use case's clock time).
   */
  createProject(project: Project, members: ProjectMemberInput[], statuses: NewTaskStatus[]): Promise<void>;
  /** Takes back a project just created: used when a limit was passed concurrently. */
  deleteProject(projectId: string): Promise<void>;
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
  /**
   * The key differs from the stored one, so every task's key does: the changes of the project's task list since
   * before it cannot be read (domain/task-changes), only the whole list.
   */
  taskKeysChanged: boolean;
  icon: string | null;
  color: string | null;
  description: string | null;
  status: string;
  startsOn: CalendarDate | null;
  dueOn: CalendarDate | null;
  githubRepositoryUrl: HttpUrl | null;
  /** The use case's clock time of the change. */
  updatedAt: string;
};

export type ProjectUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  projects: ProjectRepository;
  limits: LimitPorts;
};
