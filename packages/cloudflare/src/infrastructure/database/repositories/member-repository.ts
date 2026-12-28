import type { ProjectRole, WorkspaceRole } from "@projectflare/core/domain/access";
import { createSecretToken, sha256Hex } from "@projectflare/core/domain/security";
import type { MemberRepository, MemberUseCasePorts, ProjectResourceKind } from "@projectflare/core/ports/members";
import { type Kysely, sql } from "kysely";
import { type Database, database, sqlList, sqlNow, taskProjectIdUnindexed } from "../database";
import { raiseTaskChangeSeq, taskChangeSeq } from "../task-changes";
import { openTaskCondition } from "../open-task";
import { createLimitPorts } from "./instance-settings-repository";
import { projectMembershipFromRow, type ProjectMembershipRow } from "./project-mapper";
import { invitationFromRow, type InvitationRow, invitationToRow } from "./invitation-mapper";
import {
  memberProjectFromRow,
  userProjectRoleFromRow,
  userWorkspaceRoleFromRow,
  workspaceFromRow,
  workspaceMemberFromRow,
  type WorkspaceMemberRow,
} from "./workspace-mapper";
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

type ProjectAccessRow = {
  project_id: string;
  workspace_id: string;
  workspace_role: WorkspaceRole | null;
  project_role: ProjectRole | null;
};

const projectAccessFromRow = (row: ProjectAccessRow) => ({
  workspaceId: row.workspace_id,
  workspaceRole: row.workspace_role,
  projectRole: row.project_role,
});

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
  /** The user's organization and project roles in projects (null where they have none), as stored. */
  const projectAccessRows = (userId: string) =>
    db()
      .selectFrom("projects as p")
      .leftJoin("workspace_members as wm", (join) =>
        join.onRef("wm.workspace_id", "=", "p.workspace_id").on("wm.user_id", "=", userId),
      )
      .leftJoin("project_members as pm", (join) =>
        join.onRef("pm.project_id", "=", "p.id").on("pm.user_id", "=", userId),
      )
      .select(["p.id as project_id", "p.workspace_id", "wm.role as workspace_role", "pm.role as project_role"])
      .$castTo<ProjectAccessRow>();
  return {
    findWorkspace: async (workspaceId) => {
      const row = await db().selectFrom("workspaces").selectAll().where("id", "=", workspaceId).executeTakeFirst();
      return row ? workspaceFromRow(row) : null;
    },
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
      const rows = await db()
        .selectFrom("workspace_members")
        .select(["workspace_id", "role"])
        .where("user_id", "=", userId)
        .execute();
      return rows.map(userWorkspaceRoleFromRow);
    },
    findProjectAccess: async (projectId, userId) => {
      const row = await projectAccessRows(userId).where("p.id", "=", projectId).executeTakeFirst();
      return row ? projectAccessFromRow(row) : null;
    },
    listProjectAccess: async (projectIds, userId) => {
      if (!projectIds.length) return [];
      const { dialect } = database(env);
      // One query however many projects: the ids are bound as one JSON parameter (D1 takes 100 a statement).
      const rows = await projectAccessRows(userId).where("p.id", "in", sqlList(dialect, projectIds)).execute();
      return rows.map((row) => ({ projectId: row.project_id, ...projectAccessFromRow(row) }));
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
      const rows = await db()
        .selectFrom("project_members")
        .select(["project_id", "role"])
        .where("user_id", "=", userId)
        .execute();
      return rows.map(userProjectRoleFromRow);
    },
    listWorkspaceMembers: async (workspaceId) => {
      const rows = await workspaceMembers()
        .where("wm.workspace_id", "=", workspaceId)
        .orderBy((eb) => eb.case("wm.role").when("owner").then(0).when("admin").then(1).else(2).end())
        .orderBy((eb) => eb.fn.coalesce("u.name", "u.email"))
        .orderBy("wm.user_id")
        .execute();
      return rows.map((row) => workspaceMemberFromRow(row as WorkspaceMemberRow));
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
            // From tasks_assignee_idx: the member's tasks, not every task of each project (taskProjectIdUnindexed).
            .whereRef(taskProjectIdUnindexed(database(env).dialect), "=", "p.id")
            .where("t.assignee_user_id", "=", userId)
            // Open as core `isOpenTask` says.
            .where(openTaskCondition)
            .as("open_task_count"),
        ])
        .where("p.workspace_id", "=", workspaceId)
        .orderBy("p.name")
        .orderBy("p.id")
        .execute();
      return rows.map((row) =>
        memberProjectFromRow({ ...row, open_task_count: row.open_task_count as number | string | null }),
      );
    },
    findWorkspaceMember: async (workspaceId, userId) => {
      const row = await workspaceMembers()
        .where("wm.workspace_id", "=", workspaceId)
        .where("wm.user_id", "=", userId)
        .executeTakeFirst();
      return row ? workspaceMemberFromRow(row as WorkspaceMemberRow) : null;
    },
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
      const projects = db.selectFrom("projects").select("id").where("workspace_id", "=", workspaceId);
      await batch([
        // The project's list names an assignee who is not a member (assignee_name): their tasks there change.
        raiseTaskChangeSeq(db)
          .where("workspace_id", "=", workspaceId)
          .where("id", "in", db.selectFrom("tasks").select("project_id").where("assignee_user_id", "=", userId)),
        db
          .updateTable("tasks")
          .set({ change_seq: taskChangeSeq })
          .where("assignee_user_id", "=", userId)
          .where("project_id", "in", projects),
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
    listProjectRolesOf: async (projectId, userIds) => {
      if (!userIds.length) return [];
      const { dialect } = database(env);
      // By the keys of both memberships, for these users only; the ids as one parameter (D1 takes 100). On
      // PostgreSQL as an array, whose length the planner knows: a JSON list it takes for 100 rows, and then reads
      // the organization's memberships whole rather than look up one.
      const ids =
        dialect === "postgres"
          ? sql<string>`(SELECT unnest(CAST(${[...userIds]} AS text[])))`
          : sqlList(dialect, userIds);
      const rows = await db()
        .selectFrom("workspace_members as wm")
        .leftJoin("project_members as pm", (join) =>
          join.on("pm.project_id", "=", projectId).onRef("pm.user_id", "=", "wm.user_id"),
        )
        .select(["wm.user_id", "wm.role as workspace_role", "pm.role as project_role"])
        .where("wm.workspace_id", "=", (eb) =>
          eb.selectFrom("projects").select("workspace_id").where("id", "=", projectId),
        )
        .where("wm.user_id", "in", ids)
        .execute();
      return rows.map((row) => ({
        userId: row.user_id,
        workspaceRole: row.workspace_role as WorkspaceRole,
        projectRole: (row.project_role as ProjectRole | null) ?? null,
      }));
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
      const rows = await openInvitations(now)
        .where("i.workspace_id", "=", workspaceId)
        .orderBy("i.created_at", "desc")
        .orderBy("i.id", "desc")
        .execute();
      return rows.map((row) => invitationFromRow(row as InvitationRow));
    },
    listOpenInvitationsForEmail: async (email, now) => {
      const rows = await openInvitations(now)
        .where("i.email", "=", email)
        .orderBy("i.created_at")
        .orderBy("i.id")
        .execute();
      return rows.map((row) => invitationFromRow(row as InvitationRow));
    },
    findInvitation: async (invitationId) => {
      const row = await invitationSelect(db()).where("i.id", "=", invitationId).executeTakeFirst();
      return row ? invitationFromRow(row as InvitationRow) : null;
    },
    findInvitationByTokenHash: async (tokenHash) => {
      const row = await invitationSelect(db()).where("i.token_hash", "=", tokenHash).executeTakeFirst();
      return row ? invitationFromRow(row as InvitationRow) : null;
    },
    createInvitation: async (invitation, tokenHash) => {
      await db().insertInto("workspace_invitations").values(invitationToRow(invitation, tokenHash)).execute();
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
