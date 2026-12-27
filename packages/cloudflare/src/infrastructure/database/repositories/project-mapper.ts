/**
 * A project's rows and core's Project entity, both ways, for D1 and PostgreSQL alike (the same columns): the one
 * place that knows `projects`' columns (snake_case, its counters as numbers PostgreSQL may give as text). Also the
 * project's member list as its query reads it (`ProjectMembership`).
 */
import type { ProjectRole, WorkspaceRole } from "@projectflare/core/domain/access";
import type { Project } from "@projectflare/core/domain/project";
import type { ProjectMembership } from "@projectflare/core/ports/members";
import { type CalendarDate, type HttpUrl, storedValue } from "@projectflare/core/domain/values";
import type { ProjectUpdatePatch } from "@projectflare/core/ports/projects";
import type { Insertable, Updateable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

type ProjectColumns = Database["projects"];

/** A project as a read gives it: its columns, and its organization's name joined with it. */
export type ProjectRow = {
  id: string;
  workspace_id: string;
  workspace_name?: string | null;
  name: string;
  slug: string;
  key: string | null;
  icon: string | null;
  color: string | null;
  description: string | null;
  status: string;
  starts_on: string | null;
  due_on: string | null;
  github_repository_url: string | null;
  created_at: string;
  updated_at: string;
  last_task_number?: number | string | null;
  task_tree_version?: number | string | null;
};

/** A number column as a number; null and undefined (not read) are left out. */
function numberOf(value: number | string | null | undefined): number | undefined {
  return value === undefined || value === null ? undefined : Number(value);
}

/** The columns' values as Project fields; a field the read did not select stays undefined. */
export function projectFromRow(row: ProjectRow): Project {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    ...(row.workspace_name === undefined || row.workspace_name === null ? {} : { workspaceName: row.workspace_name }),
    name: row.name,
    slug: row.slug,
    key: row.key,
    icon: row.icon,
    color: row.color,
    description: row.description,
    status: row.status,
    // Dates and the link were checked when they were written (or kept as written before the rule): read back as they are.
    startsOn: storedValue<CalendarDate>(row.starts_on),
    dueOn: storedValue<CalendarDate>(row.due_on),
    githubRepositoryUrl: storedValue<HttpUrl>(row.github_repository_url),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastTaskNumber: numberOf(row.last_task_number),
    taskTreeVersion: numberOf(row.task_tree_version),
  };
}

/** A new project's columns (its counters start at their defaults). */
export function projectToRow(project: Project): Insertable<ProjectColumns> {
  return {
    id: project.id,
    workspace_id: project.workspaceId,
    name: project.name,
    slug: project.slug,
    key: project.key ?? null,
    icon: project.icon ?? null,
    color: project.color ?? null,
    description: project.description,
    status: project.status,
    starts_on: project.startsOn,
    due_on: project.dueOn,
    github_repository_url: project.githubRepositoryUrl,
    created_at: sqlTimestamp(project.createdAt),
    updated_at: sqlTimestamp(project.updatedAt),
  };
}

/** The columns an update writes. */
export function projectPatchToRow(patch: ProjectUpdatePatch): Updateable<ProjectColumns> {
  return {
    name: patch.name,
    slug: patch.slug,
    key: patch.key,
    icon: patch.icon,
    color: patch.color,
    description: patch.description,
    status: patch.status,
    starts_on: patch.startsOn,
    due_on: patch.dueOn,
    github_repository_url: patch.githubRepositoryUrl,
    updated_at: sqlTimestamp(patch.updatedAt),
  };
}

/** One member of the project's organization as `listProjectMemberships` reads them (users, workspace_members, project_members). */
export type ProjectMembershipRow = {
  user_id: string;
  email: string;
  name: string | null;
  workspace_role: string;
  project_role: string | null;
  created_at: string;
};

export function projectMembershipFromRow(row: ProjectMembershipRow): ProjectMembership {
  return {
    userId: row.user_id,
    email: row.email,
    name: row.name,
    // The roles were checked when they were written (CHECKs mirror core's roles).
    workspaceRole: row.workspace_role as WorkspaceRole,
    projectRole: row.project_role as ProjectRole | null,
    createdAt: row.created_at,
  };
}
