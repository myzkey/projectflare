import type { ProjectRole, WorkspaceRole } from "../../../../../core/src/domain/access";
import type { Workspace } from "../../../../../core/src/domain/project";
import { createApiToken, sha256Hex } from "../../../../../core/src/domain/security";
import type {
  Invitation,
  MemberRepository,
  MemberUseCasePorts,
  ProjectMember,
  ProjectResourceKind,
  WorkspaceMember,
} from "../../../../../core/src/ports/members";
import type { Env } from "../env";
import { slugify } from "../ids";
import { createInvitationMailer } from "../mail/invitation-mailer";

export function createMemberUseCasePorts(env: Env): MemberUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: { now: () => new Date().toISOString() },
    tokens: { create: () => createApiToken().replace(/^pfl_/, "pfi_"), hash: sha256Hex },
    members: createD1MemberRepository(env),
    mailer: createInvitationMailer(env),
  };
}

const invitationSelect = `SELECT i.id, i.workspace_id, w.name AS workspace_name, i.email, i.role, i.project_id,
         p.name AS project_name, i.project_role, i.invited_by_user_id, u.name AS invited_by_name,
         i.expires_at, i.accepted_at, i.revoked_at, i.created_at
  FROM workspace_invitations i
  JOIN workspaces w ON w.id = i.workspace_id
  LEFT JOIN projects p ON p.id = i.project_id
  LEFT JOIN users u ON u.id = i.invited_by_user_id`;

const resourceTables: Record<ProjectResourceKind, string> = {
  task: "tasks",
  wiki_page: "wiki_pages",
  attachment: "attachments",
  notification: "notifications",
};

const openInvitation = "i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?";

/** Without a D1 binding (demo mode) everybody is the owner of everything, as before members existed. */
export function createD1MemberRepository(env: Env): MemberRepository {
  const db = env.DB;
  return {
    findWorkspace: async (workspaceId) =>
      db ? db.prepare("SELECT * FROM workspaces WHERE id = ?").bind(workspaceId).first<Workspace>() : null,
    updateWorkspace: async (workspaceId, patch) => {
      await db
        ?.prepare("UPDATE workspaces SET name = ?, slug = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(patch.name, slugify(patch.slug), workspaceId)
        .run();
    },
    countWorkspaceMembers: async () =>
      db
        ? ((await db.prepare("SELECT COUNT(*) AS count FROM workspace_members").first<{ count: number }>())?.count ?? 0)
        : 1,
    findWorkspaceRole: async (workspaceId, userId) => {
      if (!db) return "owner";
      const row = await db
        .prepare("SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?")
        .bind(workspaceId, userId)
        .first<{ role: WorkspaceRole }>();
      return row?.role ?? null;
    },
    listUserWorkspaceRoles: async (userId) => {
      if (!db) return [];
      const { results } = await db
        .prepare("SELECT workspace_id, role FROM workspace_members WHERE user_id = ?")
        .bind(userId)
        .all<{ workspace_id: string; role: WorkspaceRole }>();
      return results;
    },
    findProjectAccess: async (projectId, userId) => {
      if (!db) return { workspaceId: "ws_demo", workspaceRole: "owner", projectRole: "admin" };
      const row = await db
        .prepare(
          `SELECT p.workspace_id, wm.role AS workspace_role, pm.role AS project_role
           FROM projects p
           LEFT JOIN workspace_members wm ON wm.workspace_id = p.workspace_id AND wm.user_id = ?
           LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ?
           WHERE p.id = ?`,
        )
        .bind(userId, userId, projectId)
        .first<{ workspace_id: string; workspace_role: WorkspaceRole | null; project_role: ProjectRole | null }>();
      return row
        ? { workspaceId: row.workspace_id, workspaceRole: row.workspace_role, projectRole: row.project_role }
        : null;
    },
    findProjectIdOf: async (kind, id) => {
      if (!db) return null;
      const row = await db
        .prepare(`SELECT project_id FROM ${resourceTables[kind]} WHERE id = ?`)
        .bind(id)
        .first<{ project_id: string }>();
      return row?.project_id ?? null;
    },
    listUserProjectIds: async (userId) => {
      if (!db) return [];
      const { results } = await db
        .prepare("SELECT project_id FROM project_members WHERE user_id = ?")
        .bind(userId)
        .all<{ project_id: string }>();
      return results.map((row) => row.project_id);
    },
    listWorkspaceMembers: async (workspaceId) => {
      if (!db) return [];
      const { results } = await db
        .prepare(
          `SELECT wm.user_id, u.email, u.name, wm.role, wm.created_at
           FROM workspace_members wm
           JOIN users u ON u.id = wm.user_id
           WHERE wm.workspace_id = ?
           ORDER BY CASE wm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, COALESCE(u.name, u.email)`,
        )
        .bind(workspaceId)
        .all<WorkspaceMember>();
      return results;
    },
    findWorkspaceMember: async (workspaceId, userId) =>
      db
        ? db
            .prepare(
              `SELECT wm.user_id, u.email, u.name, wm.role, wm.created_at
               FROM workspace_members wm JOIN users u ON u.id = wm.user_id
               WHERE wm.workspace_id = ? AND wm.user_id = ?`,
            )
            .bind(workspaceId, userId)
            .first<WorkspaceMember>()
        : null,
    findUserByEmail: async (email) =>
      db
        ? db
            .prepare("SELECT id, email, name FROM users WHERE lower(email) = ?")
            .bind(email)
            .first<{ id: string; email: string; name: string | null }>()
        : null,
    countOwners: async (workspaceId) =>
      db
        ? ((
            await db
              .prepare("SELECT COUNT(*) AS count FROM workspace_members WHERE workspace_id = ? AND role = 'owner'")
              .bind(workspaceId)
              .first<{ count: number }>()
          )?.count ?? 0)
        : 1,
    addWorkspaceMember: async (workspaceId, userId, role) => {
      await db
        ?.prepare("INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)")
        .bind(workspaceId, userId, role)
        .run();
    },
    setWorkspaceRole: async (workspaceId, userId, role) => {
      await db
        ?.prepare("UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?")
        .bind(role, workspaceId, userId)
        .run();
    },
    removeWorkspaceMember: async (workspaceId, userId) => {
      if (!db) return;
      await db.batch([
        db
          .prepare(
            "DELETE FROM project_members WHERE user_id = ? AND project_id IN (SELECT id FROM projects WHERE workspace_id = ?)",
          )
          .bind(userId, workspaceId),
        db.prepare("DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?").bind(workspaceId, userId),
      ]);
    },
    listProjectMembers: async (projectId) => {
      if (!db) return [];
      // Organization admins act as project admins everywhere, so they are listed too.
      const { results } = await db
        .prepare(
          `SELECT u.id AS user_id, u.email, u.name,
                  CASE WHEN wm.role IN ('owner', 'admin') THEN 'admin' ELSE pm.role END AS role,
                  wm.role AS workspace_role,
                  COALESCE(pm.created_at, wm.created_at) AS created_at
           FROM projects p
           JOIN workspace_members wm ON wm.workspace_id = p.workspace_id
           JOIN users u ON u.id = wm.user_id
           LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = wm.user_id
           WHERE p.id = ? AND (pm.role IS NOT NULL OR wm.role IN ('owner', 'admin'))
           ORDER BY CASE wm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
                    CASE pm.role WHEN 'admin' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END,
                    COALESCE(u.name, u.email)`,
        )
        .bind(projectId)
        .all<ProjectMember>();
      return results;
    },
    setProjectRole: async (projectId, userId, role) => {
      await db
        ?.prepare(
          `INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)
           ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role`,
        )
        .bind(projectId, userId, role)
        .run();
    },
    removeProjectMember: async (projectId, userId) => {
      await db
        ?.prepare("DELETE FROM project_members WHERE project_id = ? AND user_id = ?")
        .bind(projectId, userId)
        .run();
    },
    listOpenInvitations: async (workspaceId, now) => {
      if (!db) return [];
      const { results } = await db
        .prepare(`${invitationSelect} WHERE i.workspace_id = ? AND ${openInvitation} ORDER BY i.created_at DESC`)
        .bind(workspaceId, now)
        .all<Invitation>();
      return results;
    },
    listOpenInvitationsForEmail: async (email, now) => {
      if (!db) return [];
      const { results } = await db
        .prepare(`${invitationSelect} WHERE i.email = ? AND ${openInvitation} ORDER BY i.created_at`)
        .bind(email, now)
        .all<Invitation>();
      return results;
    },
    findInvitation: async (invitationId) =>
      db ? db.prepare(`${invitationSelect} WHERE i.id = ?`).bind(invitationId).first<Invitation>() : null,
    findInvitationByTokenHash: async (tokenHash) =>
      db ? db.prepare(`${invitationSelect} WHERE i.token_hash = ?`).bind(tokenHash).first<Invitation>() : null,
    createInvitation: async (invitation, tokenHash) => {
      await db
        ?.prepare(
          `INSERT INTO workspace_invitations
             (id, workspace_id, email, role, project_id, project_role, token_hash, invited_by_user_id, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          invitation.id,
          invitation.workspace_id,
          invitation.email,
          invitation.role,
          invitation.project_id,
          invitation.project_role,
          tokenHash,
          invitation.invited_by_user_id,
          invitation.expires_at,
          invitation.created_at,
        )
        .run();
    },
    renewInvitation: async (invitationId, tokenHash, expiresAt) => {
      await db
        ?.prepare("UPDATE workspace_invitations SET token_hash = ?, expires_at = ? WHERE id = ?")
        .bind(tokenHash, expiresAt, invitationId)
        .run();
    },
    revokeInvitation: async (invitationId, now) => {
      await db?.prepare("UPDATE workspace_invitations SET revoked_at = ? WHERE id = ?").bind(now, invitationId).run();
    },
    markInvitationAccepted: async (invitationId, now) => {
      await db?.prepare("UPDATE workspace_invitations SET accepted_at = ? WHERE id = ?").bind(now, invitationId).run();
    },
  };
}
