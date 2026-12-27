/**
 * How HTTP and MCP show a project, its milestones, its task categories and its members: core's Project, Milestone,
 * TaskCategory and ProjectMember as the JSON clients have always read (snake_case keys). The one place that knows this shape. MCP sends
 * these keys as they are; HTTP's `json()` turns every key into camelCase on the way out, as it does for every answer.
 */
import type { ProjectRole, WorkspaceRole } from "@projectflare/core/domain/access";
import type { Milestone } from "@projectflare/core/domain/milestone";
import type { Project } from "@projectflare/core/domain/project";
import type { TaskCategory } from "@projectflare/core/domain/task-category";
import type { ProjectMember } from "@projectflare/core/ports/members";

/** A project as JSON. A field the project does not carry (undefined: not read with it) is left out, as before. */
export type ProjectJson = {
  id: string;
  workspace_id: string;
  workspace_name?: string;
  name: string;
  slug: string;
  key?: string | null;
  icon?: string | null;
  color?: string | null;
  description: string | null;
  status: string;
  starts_on: string | null;
  due_on: string | null;
  github_repository_url: string | null;
  created_at: string;
  updated_at: string;
  last_task_number?: number;
  task_tree_version?: number;
  /** The caller's role in the project (null: none), on the answers that carry it. */
  my_role?: ProjectRole | null;
};

/** Only the keys whose value is defined: a field the entity does not carry is not in the JSON. */
function defined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

export function presentProject(project: Project & { myRole?: ProjectRole | null }): ProjectJson {
  return defined({
    id: project.id,
    workspace_id: project.workspaceId,
    workspace_name: project.workspaceName,
    name: project.name,
    slug: project.slug,
    key: project.key,
    icon: project.icon,
    color: project.color,
    description: project.description,
    status: project.status,
    starts_on: project.startsOn,
    due_on: project.dueOn,
    github_repository_url: project.githubRepositoryUrl,
    created_at: project.createdAt,
    updated_at: project.updatedAt,
    last_task_number: project.lastTaskNumber,
    task_tree_version: project.taskTreeVersion,
    my_role: project.myRole,
  });
}

export function presentProjects(projects: (Project & { myRole?: ProjectRole | null })[]): ProjectJson[] {
  return projects.map(presentProject);
}

/** A milestone as JSON; its counts only when the list read them. */
export type MilestoneJson = {
  id: string;
  project_id: string;
  name: string;
  due_on: string | null;
  created_at: string;
  updated_at: string;
  task_count?: number;
  done_count?: number;
};

export function presentMilestone(milestone: Milestone): MilestoneJson {
  return defined({
    id: milestone.id,
    project_id: milestone.projectId,
    name: milestone.name,
    due_on: milestone.dueOn,
    created_at: milestone.createdAt,
    updated_at: milestone.updatedAt,
    task_count: milestone.taskCount,
    done_count: milestone.doneCount,
  });
}

export function presentMilestones(milestones: Milestone[]): MilestoneJson[] {
  return milestones.map(presentMilestone);
}

/** A task category as JSON; its count only when the list read it. */
export type TaskCategoryJson = {
  id: string;
  project_id: string;
  name: string;
  color: string;
  created_at: string;
  updated_at: string;
  task_count?: number;
};

export function presentTaskCategory(category: TaskCategory): TaskCategoryJson {
  return defined({
    id: category.id,
    project_id: category.projectId,
    name: category.name,
    color: category.color,
    created_at: category.createdAt,
    updated_at: category.updatedAt,
    task_count: category.taskCount,
  });
}

export function presentTaskCategories(categories: TaskCategory[]): TaskCategoryJson[] {
  return categories.map(presentTaskCategory);
}

/** One person of the project as its member list sends them: snake_case keys, as clients have always read them. */
export type ProjectMemberJson = {
  user_id: string;
  email: string;
  name: string | null;
  role: ProjectRole;
  workspace_role: WorkspaceRole;
  created_at: string;
};

export function presentProjectMember(member: ProjectMember): ProjectMemberJson {
  return {
    user_id: member.userId,
    email: member.email,
    name: member.name,
    role: member.role,
    workspace_role: member.workspaceRole,
    created_at: member.createdAt,
  };
}

export function presentProjectMembers(members: ProjectMember[]): ProjectMemberJson[] {
  return members.map(presentProjectMember);
}
