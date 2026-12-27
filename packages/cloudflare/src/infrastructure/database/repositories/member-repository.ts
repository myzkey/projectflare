import type { ProjectRole, WorkspaceRole } from "@projectflare/core/domain/access";
import type { Workspace } from "@projectflare/core/domain/project";
import { createSecretToken, sha256Hex } from "@projectflare/core/domain/security";
import type {
  Invitation,
  MemberRepository,
  MemberUseCasePorts,
  ProjectResourceKind,
  WorkspaceMember,
} from "@projectflare/core/ports/members";
import type { Kysely } from "kysely";
import { type Database, database, sqlNow } from "../database";
import { openTaskCondition } from "../open-task";
import { createLimitPorts } from "./instance-settings-repository";
import { projectMembershipFromRow, type ProjectMembershipRow } from "./project-mapper";
import type { Env } from "../../cloudflare/env";
import { createInvitationMailer } from "../../cloudflare/mail/invitation-mailer";
import { systemClock } from "../../clock";

export function createMemberUseCasePorts(env: Env): MemberUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    tokens: { create: () => createSecretToken("invitation"), hash: sha256Hex },
    members: createD1MemberRepository(env),
    mailer: createInvitationMailer(env),
    limits: createLimitPorts(env),
  };
}

const invitationSelect = (db: Kysely<Database>) =>
  db
    .selectFrom("workspace_invitations as i")
    .innerJoin("workspaces as w", "w.id", "i.workspace_id")
    .leftJoin("projects as p", "p.id", "i.project_id")
    .leftJoin("users as u", "u.id", "i.invited_by_user_id")
    .select([
      "i.id",
      "i.workspace_id",
      "w.name as workspace_name",
      "i.email",
      "i.role",
      "i.project_id",
      "p.name as project_name",
      "i.project_role",
      "i.invited_by_user_id",
      "u.name as invited_by_name",
      "i.expires_at",
      "i.accepted_at",
      "i.revoked_at",
      "i.created_at",
    ]);

const resourceTables = {
  task: "tasks",
  wiki_page: "wiki_pages",
  attachment: "attachments",
} as const satisfies Record<ProjectResourceKind, keyof Database>;

export function createD1MemberRepository(env: Env): MemberRepository {
  const db = () => database(env).db;
  const openInvitations = (now: string) =>
    invitationSelect(db())
      .where("i.accepted_at", "is", null)
      .where("i.revoked_at", "is", null)
      .where("i.expires_at", ">", now);
  const workspaceMembers = () =>
    db()
      .selectFrom("workspace_members as wm")
      .innerJoin("users as u", "u.id", "wm.user_id")
      .select(["wm.user_id", "u.email", "u.name", "wm.role", "wm.created_at"]);
  return {
    findWorkspace: async (workspaceId) =>
      ((await db().selectFrom("workspaces").selectAll().where("id", "=", workspaceId).executeTakeFirst()) ??
        null) as Workspace | null,
    updateWorkspace: async (workspaceId, patch) => {
      await db()
        .updateTable("workspaces")
        .set({ name: patch.name, updated_at: sqlNow() })
        .where("id", "=", workspaceId)
        .execute();
    },
    countWorkspaceMembers: async () =>
      Number(
        (
          await db()
            .selectFrom("workspace_members")
            .select((eb) => eb.fn.countAll().as("count"))
            .executeTakeFirst()
        )?.count ?? 0,
      ),
    addFirstOwner: async (workspaceId, userId) => {
      const { db, dialect, batch } = database(env);
      const workspace = db.selectFrom("workspaces").select("id").where("id", "=", workspaceId);
      await batch([
        // D1 runs batches one at a time; on Postgres the row's lock makes a second sign-in wait, then see the first.
        ...(dialect === "postgres" ? [workspace.forUpdate()] : []),
        db
          .insertInto("workspace_members")
          .columns(["workspace_id", "user_id", "role"])
          .expression((eb) =>
            eb
              .selectFrom("workspaces as w")
              .select(["w.id", eb.val(userId).as("user_id"), eb.val("owner").as("role")])
              .where("w.id", "=", workspaceId)
              .where((where) => where.not(where.exists(where.selectFrom("workspace_members").select("user_id")))),
          ),
      ]);
    },
    findWorkspaceRole: async (workspaceId, userId) => {
      const row = await db()
        .selectFrom("workspace_members")
        .select("role")
        .where("workspace_id", "=", workspaceId)
        .where("user_id", "=", userId)
        .executeTakeFirst();
      return (row?.role as WorkspaceRole | undefined) ?? null;
    },
    listUserWorkspaceRoles: async (userId) => {
      return (await db()
        .selectFrom("workspace_members")
        .select(["workspace_id", "role"])
        .where("user_id", "=", userId)
        .execute()) as { workspace_id: string; role: WorkspaceRole }[];
    },
    findProjectAccess: async (projectId, userId) => {
      const row = (await db()
        .selectFrom("projects as p")
        .leftJoin("workspace_members as wm", (join) =>
          join.onRef("wm.workspace_id", "=", "p.workspace_id").on("wm.user_id", "=", userId),
        )
        .leftJoin("project_members as pm", (join) =>
          join.onRef("pm.project_id", "=", "p.id").on("pm.user_id", "=", userId),
        )
        .select(["p.workspace_id", "wm.role as workspace_role", "pm.role as project_role"])
        .where("p.id", "=", projectId)
        .executeTakeFirst()) as
        | { workspace_id: string; workspace_role: WorkspaceRole | null; project_role: ProjectRole | null }
        | undefined;
      return row
        ? { workspaceId: row.workspace_id, workspaceRole: row.workspace_role, projectRole: row.project_role }
        : null;
    },
    findProjectIdOf: async (kind, id) => {
      const row = await db()
        .selectFrom(resourceTables[kind] as "tasks")
        .select("project_id")
        .where("id", "=", id)
        .executeTakeFirst();
      return row?.project_id ?? null;
    },
    listUserProjectRoles: async (userId) => {
      return (await db()
        .selectFrom("project_members")
        .select(["project_id", "role"])
        .where("user_id", "=", userId)
        .execute()) as { project_id: string; role: ProjectRole }[];
    },
    listWorkspaceMembers: async (workspaceId) => {
      return (await workspaceMembers()
        .where("wm.workspace_id", "=", workspaceId)
        .orderBy((eb) => eb.case("wm.role").when("owner").then(0).when("admin").then(1).else(2).end())
        .orderBy((eb) => eb.fn.coalesce("u.name", "u.email"))
        .orderBy("wm.user_id")
        .execute()) as WorkspaceMember[];
    },
    listMemberProjects: async (workspaceId, userId) => {
      const rows = await db()
        .selectFrom("projects as p")
        .leftJoin("project_members as pm", (join) =>
          join.onRef("pm.project_id", "=", "p.id").on("pm.user_id", "=", userId),
        )
        .select((eb) => [
          "p.id as project_id",
          "p.name",
          "p.slug",
          "pm.role",
          eb
            .selectFrom("tasks as t")
            .leftJoin("task_statuses as s", (join) =>
              join.onRef("s.project_id", "=", "t.project_id").onRef("s.id", "=", "t.status"),
            )
            .select((count) => count.fn.countAll().as("count"))
            .whereRef("t.project_id", "=", "p.id")
            .where("t.assignee_user_id", "=", userId)
            // Open as core `isOpenTask` says.
            .where(openTaskCondition)
            .as("open_task_count"),
        ])
        .where("p.workspace_id", "=", workspaceId)
        .orderBy("p.name")
        .orderBy("p.id")
        .execute();
      return rows.map((row) => ({
        project_id: row.project_id,
        name: row.name,
        slug: row.slug,
        role: (row.role as ProjectRole | null) ?? null,
        // Postgres counts come back as strings.
        open_task_count: Number(row.open_task_count ?? 0),
      }));
    },
    findWorkspaceMember: async (workspaceId, userId) =>
      ((await workspaceMembers()
        .where("wm.workspace_id", "=", workspaceId)
        .where("wm.user_id", "=", userId)
        .executeTakeFirst()) ?? null) as WorkspaceMember | null,
    findUserByEmail: async (email) =>
      (await db()
        .selectFrom("users")
        .select(["id", "email", "name"])
        .where((eb) => eb(eb.fn("lower", ["email"]), "=", email))
        .executeTakeFirst()) ?? null,
    countOwners: async (workspaceId) =>
      Number(
        (
          await db()
            .selectFrom("workspace_members")
            .select((eb) => eb.fn.countAll().as("count"))
            .where("workspace_id", "=", workspaceId)
            .where("role", "=", "owner")
            .executeTakeFirst()
        )?.count ?? 0,
      ),
    addWorkspaceMember: async (workspaceId, userId, role) => {
      await db()
        .insertInto("workspace_members")
        .values({ workspace_id: workspaceId, user_id: userId, role })
        .onConflict((oc) => oc.columns(["workspace_id", "user_id"]).doNothing())
        .execute();
    },
    deleteWorkspaceMembership: async (workspaceId, userId) => {
      await db()
        .deleteFrom("workspace_members")
        .where("workspace_id", "=", workspaceId)
        .where("user_id", "=", userId)
        .execute();
    },
    setWorkspaceRole: async (workspaceId, userId, role) => {
      await db()
        .updateTable("workspace_members")
        .set({ role })
        .where("workspace_id", "=", workspaceId)
        .where("user_id", "=", userId)
        .execute();
    },
    removeWorkspaceMember: async (workspaceId, userId) => {
      const { db, batch } = database(env);
      await batch([
        db
          .deleteFrom("project_members")
          .where("user_id", "=", userId)
          .where("project_id", "in", db.selectFrom("projects").select("id").where("workspace_id", "=", workspaceId)),
        db.deleteFrom("workspace_members").where("workspace_id", "=", workspaceId).where("user_id", "=", userId),
      ]);
    },
    listProjectMemberships: async (projectId) => {
      const rows = await db()
        .selectFrom("projects as p")
        .innerJoin("workspace_members as wm", "wm.workspace_id", "p.workspace_id")
        .innerJoin("users as u", "u.id", "wm.user_id")
        .leftJoin("project_members as pm", (join) =>
          join.onRef("pm.project_id", "=", "p.id").onRef("pm.user_id", "=", "wm.user_id"),
        )
        .select((eb) => [
          "u.id as user_id",
          "u.email",
          "u.name",
          "wm.role as workspace_role",
          "pm.role as project_role",
          eb.fn.coalesce("pm.created_at", "wm.created_at").as("created_at"),
        ])
        .where("p.id", "=", projectId)
        .orderBy((eb) => eb.case("wm.role").when("owner").then(0).when("admin").then(1).else(2).end())
        .orderBy((eb) => eb.case("pm.role").when("admin").then(0).when("editor").then(1).else(2).end())
        .orderBy((eb) => eb.fn.coalesce("u.name", "u.email"))
        .orderBy("u.id")
        .execute();
      return rows.map((row) => projectMembershipFromRow(row as ProjectMembershipRow));
    },
    setProjectRole: async (projectId, userId, role) => {
      await db()
        .insertInto("project_members")
        .values({ project_id: projectId, user_id: userId, role })
        .onConflict((oc) =>
          oc.columns(["project_id", "user_id"]).doUpdateSet((eb) => ({ role: eb.ref("excluded.role") })),
        )
        .execute();
    },
    removeProjectMember: async (projectId, userId) => {
      await db()
        .deleteFrom("project_members")
        .where("project_id", "=", projectId)
        .where("user_id", "=", userId)
        .execute();
    },
    listOpenInvitations: async (workspaceId, now) => {
      return (await openInvitations(now)
        .where("i.workspace_id", "=", workspaceId)
        .orderBy("i.created_at", "desc")
        .orderBy("i.id", "desc")
        .execute()) as Invitation[];
    },
    listOpenInvitationsForEmail: async (email, now) => {
      return (await openInvitations(now)
        .where("i.email", "=", email)
        .orderBy("i.created_at")
        .orderBy("i.id")
        .execute()) as Invitation[];
    },
    findInvitation: async (invitationId) =>
      ((await invitationSelect(db()).where("i.id", "=", invitationId).executeTakeFirst()) ?? null) as Invitation | null,
    findInvitationByTokenHash: async (tokenHash) =>
      ((await invitationSelect(db()).where("i.token_hash", "=", tokenHash).executeTakeFirst()) ??
        null) as Invitation | null,
    createInvitation: async (invitation, tokenHash) => {
      await db()
        .insertInto("workspace_invitations")
        .values({
          id: invitation.id,
          workspace_id: invitation.workspace_id,
          email: invitation.email,
          role: invitation.role,
          project_id: invitation.project_id,
          project_role: invitation.project_role,
          token_hash: tokenHash,
          invited_by_user_id: invitation.invited_by_user_id,
          expires_at: invitation.expires_at,
          created_at: invitation.created_at,
        })
        .execute();
    },
    renewInvitation: async (invitationId, tokenHash, expiresAt) => {
      await db()
        .updateTable("workspace_invitations")
        .set({ token_hash: tokenHash, expires_at: expiresAt })
        .where("id", "=", invitationId)
        .execute();
    },
    revokeInvitation: async (invitationId, now) => {
      await db().updateTable("workspace_invitations").set({ revoked_at: now }).where("id", "=", invitationId).execute();
    },
    markInvitationAccepted: async (invitationId, now) => {
      await db()
        .updateTable("workspace_invitations")
        .set({ accepted_at: now })
        .where("id", "=", invitationId)
        .execute();
    },
  };
}
