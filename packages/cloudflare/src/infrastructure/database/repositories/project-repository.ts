import type { WorkspaceRole } from "@projectflare/core/domain/access";
import type { Workspace } from "@projectflare/core/domain/project";
import type { ProjectRepository, ProjectUseCasePorts } from "@projectflare/core/ports/projects";
import { database, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { createLimitPorts } from "./instance-settings-repository";
import { systemClock } from "../../clock";
import { newTaskStatusToRow } from "./task-status-mapper";
import { projectFromRow, projectPatchToRow, type ProjectRow, projectToRow } from "./project-mapper";

/** The organization a project belongs to, or null when it does not exist (or nothing is stored). */
export async function projectWorkspaceId(env: Env, projectId: string) {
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
      const { db, batch } = database(env);
      await batch([
        db.deleteFrom("workspace_members").where("workspace_id", "=", workspaceId),
        db.deleteFrom("workspaces").where("id", "=", workspaceId),
      ]);
    },
    listProjects: async (workspaceId) => {
      let query = projects();
      if (workspaceId) query = query.where("p.workspace_id", "=", workspaceId);
      const rows = await query.orderBy("p.created_at", "desc").orderBy("p.id").execute();
      return rows.map((row) => projectFromRow(row as ProjectRow));
    },
    findProject: async (projectId) => {
      const row = await projects().where("p.id", "=", projectId).executeTakeFirst();
      return row ? projectFromRow(row as ProjectRow) : null;
    },
    createProject: async (project, members, statuses) => {
      const { db, batch } = database(env);
      await batch([
        db.insertInto("projects").values(projectToRow(project)),
        ...members.map((member) =>
          db.insertInto("project_members").values({
            project_id: project.id,
            user_id: member.userId,
            role: member.role,
            created_at: sqlTimestamp(project.createdAt),
          }),
        ),
        ...statuses.map((status) =>
          db.insertInto("task_statuses").values(newTaskStatusToRow(status, project.id, project.createdAt)),
        ),
      ]);
    },
    deleteProject: async (projectId) => {
      await db().deleteFrom("projects").where("id", "=", projectId).execute();
    },
    projectSlugTaken: async (workspaceId, slug, exceptProjectId) => {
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
      const rows = await db()
        .selectFrom("workspace_members")
        .select("user_id")
        .where("workspace_id", "=", workspaceId)
        .execute();
      return rows.map((row) => row.user_id);
    },
    updateProject: async (projectId, patch) => {
      await db().updateTable("projects").set(projectPatchToRow(patch)).where("id", "=", projectId).execute();
    },
  };
}
