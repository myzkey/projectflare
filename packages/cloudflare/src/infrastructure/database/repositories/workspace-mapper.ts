/**
 * An organization's rows and core's entities, both ways, for D1 and PostgreSQL alike (the same columns): the one
 * place that knows `workspaces`' and `workspace_members`' columns (snake_case, counts PostgreSQL may give as text).
 * Also the read models built from them: the user's organizations and roles, a member's projects.
 */
import type { ProjectRole, WorkspaceRole } from "@projectflare/core/domain/access";
import type { Workspace } from "@projectflare/core/domain/project";
import type {
  MemberProject,
  UserProjectRole,
  UserWorkspaceRole,
  WorkspaceMember,
} from "@projectflare/core/ports/members";
import type { UserWorkspace } from "@projectflare/core/ports/projects";
import type { Insertable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

/** An organization as a read gives it: its columns (the onboarding ones only when the read selected them). */
export type WorkspaceRow = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  onboarded_at?: string | null;
  checklist_dismissed_at?: string | null;
};

export function workspaceFromRow(row: WorkspaceRow): Workspace {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.onboarded_at === undefined ? {} : { onboardedAt: row.onboarded_at }),
    ...(row.checklist_dismissed_at === undefined ? {} : { checklistDismissedAt: row.checklist_dismissed_at }),
  };
}

/** A new organization's columns (its onboarding starts unfinished). */
export function workspaceToRow(workspace: Workspace): Insertable<Database["workspaces"]> {
  return {
    id: workspace.id,
    name: workspace.name,
    created_at: sqlTimestamp(workspace.createdAt),
    updated_at: sqlTimestamp(workspace.updatedAt),
  };
}

/** One organization of the user as `listUserWorkspaces` reads it: its columns and the user's role there. */
export type UserWorkspaceRow = WorkspaceRow & { my_role: string };

export function userWorkspaceFromRow(row: UserWorkspaceRow): UserWorkspace {
  // The role was checked when it was written (CHECKs mirror core's roles).
  return { ...workspaceFromRow(row), myRole: row.my_role as WorkspaceRole };
}

/** One member of the organization as its member list reads them (workspace_members joined with users). */
export type WorkspaceMemberRow = {
  user_id: string;
  email: string;
  name: string | null;
  role: string;
  created_at: string;
};

export function workspaceMemberFromRow(row: WorkspaceMemberRow): WorkspaceMember {
  return {
    userId: row.user_id,
    email: row.email,
    name: row.name,
    role: row.role as WorkspaceRole,
    createdAt: row.created_at,
  };
}

export function userWorkspaceRoleFromRow(row: { workspace_id: string; role: string }): UserWorkspaceRole {
  return { workspaceId: row.workspace_id, role: row.role as WorkspaceRole };
}

export function userProjectRoleFromRow(row: { project_id: string; role: string }): UserProjectRole {
  return { projectId: row.project_id, role: row.role as ProjectRole };
}

/** A project of the organization as `listMemberProjects` reads it, with the person's role and open tasks there. */
export type MemberProjectRow = {
  project_id: string;
  name: string;
  slug: string;
  role: string | null;
  open_task_count: number | string | null;
};

export function memberProjectFromRow(row: MemberProjectRow): MemberProject {
  return {
    projectId: row.project_id,
    name: row.name,
    slug: row.slug,
    role: (row.role as ProjectRole | null) ?? null,
    // PostgreSQL gives counts as text.
    openTaskCount: Number(row.open_task_count ?? 0),
  };
}
