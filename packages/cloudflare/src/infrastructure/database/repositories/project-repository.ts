import type { WorkspaceRole } from "@projectflare/core/domain/access";
import type { Project, Workspace } from "@projectflare/core/domain/project";
import type { ProjectRepository, ProjectUpdatePatch, ProjectUseCasePorts } from "@projectflare/core/ports/projects";
import { database, hasDatabase, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { createLimitPorts } from "./instance-settings-repository";
import { systemClock } from "../../clock";

/** The organization a project belongs to, or null when it does not exist (or nothing is stored). */
export async function projectWorkspaceId(env: Env, projectId: string) {
  if (!hasDatabase(env)) return null;
  const row = await database(env)
    .db.selectFrom("projects")
    .select("workspace_id")
    .where("id", "=", projectId)
    .executeTakeFirst();
  return row?.workspace_id ?? null;
}

/** Which organization a project belongs to, for callers that only need that. */
export function createProjectScopeRepository(env: Env) {
  return { workspaceOfProject: (projectId: string) => projectWorkspaceId(env, projectId) };
}

export function createProjectUseCasePorts(env: Env): ProjectUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    projects: createD1ProjectRepository(env),
    limits: createLimitPorts(env),
  };
}

export function createD1ProjectRepository(env: Env): ProjectRepository {
  const db = () => database(env).db;
  const projects = () =>
    db()
      .selectFrom("projects as p")
      .innerJoin("workspaces as w", "w.id", "p.workspace_id")
      .selectAll("p")
      .select("w.name as workspace_name");
  return {
    listUserWorkspaces: async (userId) => {
      if (!hasDatabase(env)) return [];
      // Only the user's own memberships: the work does not grow with the instance's other organizations.
      return (await db()
        .selectFrom("workspace_members as wm")
        .innerJoin("workspaces as w", "w.id", "wm.workspace_id")
        .selectAll("w")
        .select("wm.role as my_role")
        .where("wm.user_id", "=", userId)
        .orderBy("w.created_at", "desc")
        .orderBy("w.id")
        .execute()) as (Workspace & { my_role: WorkspaceRole })[];
    },
    createWorkspace: async (workspace, ownerUserId) => {
      if (!hasDatabase(env)) return;
      const { db, batch } = database(env);
      await batch([
        db.insertInto("workspaces").values({
          id: workspace.id,
          name: workspace.name,
          created_at: sqlTimestamp(workspace.created_at),
          updated_at: sqlTimestamp(workspace.updated_at),
        }),
        db.insertInto("workspace_members").values({
          workspace_id: workspace.id,
          user_id: ownerUserId,
          role: "owner",
          created_at: sqlTimestamp(workspace.created_at),
        }),
      ]);
    },
    deleteWorkspace: async (workspaceId) => {
      if (!hasDatabase(env)) return;
      const { db, batch } = database(env);
      await batch([
        db.deleteFrom("workspace_members").where("workspace_id", "=", workspaceId),
        db.deleteFrom("workspaces").where("id", "=", workspaceId),
      ]);
    },
    listProjects: async (workspaceId) => {
      if (!hasDatabase(env)) return [];
      let query = projects();
      if (workspaceId) query = query.where("p.workspace_id", "=", workspaceId);
      return (await query.orderBy("p.created_at", "desc").orderBy("p.id").execute()) as Project[];
    },
    findProject: async (projectId) => {
      if (!hasDatabase(env)) return null;
      return ((await projects().where("p.id", "=", projectId).executeTakeFirst()) ?? null) as Project | null;
    },
    createProject: async (project, members, statuses) => {
      if (!hasDatabase(env)) return;
      const { db, batch } = database(env);
      await batch([
        db.insertInto("projects").values({
          id: project.id,
          workspace_id: project.workspace_id,
          name: project.name,
          slug: project.slug,
          key: project.key ?? null,
          description: project.description,
          status: project.status,
          starts_on: project.starts_on,
          due_on: project.due_on,
          github_repository_url: project.github_repository_url,
          created_at: sqlTimestamp(project.created_at),
          updated_at: sqlTimestamp(project.updated_at),
        }),
        ...members.map((member) =>
          db.insertInto("project_members").values({
            project_id: project.id,
            user_id: member.userId,
            role: member.role,
            created_at: sqlTimestamp(project.created_at),
          }),
        ),
        ...statuses.map((status) =>
          db.insertInto("task_statuses").values({
            id: status.id,
            project_id: project.id,
            name: status.name,
            color: status.color,
            position: status.position,
            is_done: status.is_done,
            is_archived: status.is_archived,
            created_at: sqlTimestamp(project.created_at),
            updated_at: sqlTimestamp(project.created_at),
          }),
        ),
      ]);
    },
    deleteProject: async (projectId) => {
      if (!hasDatabase(env)) return;
      await db().deleteFrom("projects").where("id", "=", projectId).execute();
    },
    projectSlugTaken: async (workspaceId, slug, exceptProjectId) => {
      if (!hasDatabase(env)) return false;
      const row = await db()
        .selectFrom("projects")
        .select("id")
        .where("workspace_id", "=", workspaceId)
        .where("slug", "=", slug)
        .where("id", "!=", exceptProjectId ?? "")
        .executeTakeFirst();
      return Boolean(row);
    },
    projectKeyTaken: async (workspaceId, key, exceptProjectId) => {
      if (!hasDatabase(env)) return false;
      const row = await db()
        .selectFrom("projects")
        .select("id")
        .where("workspace_id", "=", workspaceId)
        .where("key", "=", key)
        .where("id", "!=", exceptProjectId ?? "")
        .executeTakeFirst();
      return Boolean(row);
    },
    workspaceMemberIds: async (workspaceId) => {
      if (!hasDatabase(env)) return [];
      const rows = await db()
        .selectFrom("workspace_members")
        .select("user_id")
        .where("workspace_id", "=", workspaceId)
        .execute();
      return rows.map((row) => row.user_id);
    },
    updateProject: async (projectId, patch: ProjectUpdatePatch) => {
      if (!hasDatabase(env)) return;
      await db()
        .updateTable("projects")
        .set({
          name: patch.name,
          slug: patch.slug,
          key: patch.key,
          icon: patch.icon,
          color: patch.color,
          description: patch.description,
          status: patch.status,
          starts_on: patch.starts_on,
          due_on: patch.due_on,
          github_repository_url: patch.github_repository_url,
          updated_at: sqlTimestamp(patch.updated_at),
        })
        .where("id", "=", projectId)
        .execute();
    },
  };
}
