import { projectMembersOf } from "@projectflare/core/domain/access";
import type { InboxRepository, InboxUseCasePorts } from "@projectflare/core/ports/inbox";
import { database, sqlList, sqlRowChunks } from "../database";
import type { Env } from "../../cloudflare/env";
import { createD1MemberRepository } from "./member-repository";
import { systemClock } from "../../clock";
import {
  inboxNotificationColumns,
  inboxNotificationFromRow,
  type InboxNotificationRow,
  inboxNotificationToRow,
} from "./inbox-mapper";

export function createInboxUseCasePorts(env: Env): InboxUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    inbox: createD1InboxRepository(env),
  };
}

/** The inbox as the follow-ups of a saved change use it: also whether a notification under a fixed id was made. */
export function createInboxFollowUpPorts(env: Env) {
  return { ...createInboxUseCasePorts(env), exists: (id: string) => inboxNotificationExists(env, id) };
}

/** Whether a notification with this id was made (one made under a fixed id is made once). */
export async function inboxNotificationExists(env: Env, id: string): Promise<boolean> {
  const row = await database(env)
    .db.selectFrom("inbox_notifications")
    .select("id")
    .where("id", "=", id)
    .executeTakeFirst();
  return Boolean(row);
}

export function createD1InboxRepository(env: Env): InboxRepository {
  const db = () => database(env).db;
  const mine = (userId: string, workspaceId: string, projectIds: string[]) =>
    db()
      .selectFrom("inbox_notifications as n")
      .where("n.user_id", "=", userId)
      .where("n.workspace_id", "=", workspaceId)
      .where("n.project_id", "in", sqlList(database(env).dialect, projectIds));

  return {
    findTask: async (taskId) => {
      const row = await db()
        .selectFrom("tasks as t")
        .innerJoin("projects as p", "p.id", "t.project_id")
        .select(["t.id", "t.project_id", "p.workspace_id", "t.assignee_user_id"])
        .where("t.id", "=", taskId)
        .executeTakeFirst();
      return row
        ? {
            taskId: row.id,
            projectId: row.project_id,
            workspaceId: row.workspace_id,
            assigneeUserId: row.assignee_user_id,
          }
        : null;
    },
    listAudience: async (projectId) => {
      // Who can see the project is the domain's rule: organization admins, and members with a project role.
      const members = projectMembersOf(await createD1MemberRepository(env).listProjectMemberships(projectId));
      return members.map((member) => ({ user_id: member.user_id, name: member.name, email: member.email }));
    },
    create: async (notifications) => {
      if (!notifications.length) return;
      const { db, batch } = database(env);
      const rows = notifications.map(inboxNotificationToRow);
      // However many people it reaches: in inserts of at most 100 parameters, all or none.
      await batch(sqlRowChunks(rows).map((chunk) => db.insertInto("inbox_notifications").values(chunk)));
    },
    list: async (userId, workspaceId, options) => {
      if (!options.projectIds.length) return [];
      let query = mine(userId, workspaceId, options.projectIds)
        .innerJoin("tasks as t", "t.id", "n.task_id")
        .innerJoin("projects as p", "p.id", "n.project_id")
        .leftJoin("users as a", "a.id", "n.actor_user_id")
        .select(inboxNotificationColumns.map((column) => `n.${column}` as const))
        .select([
          "a.name as actor_name",
          "t.title as task_title",
          "t.number as task_number",
          "p.key as project_key",
          "p.name as project_name",
          "p.slug as project_slug",
        ]);
      if (options.unreadOnly) query = query.where("n.read_at", "is", null);
      const before = options.before;
      if (before) {
        query = query.where((eb) =>
          eb.or([
            eb("n.created_at", "<", before.createdAt),
            eb.and([eb("n.created_at", "=", before.createdAt), eb("n.id", "<", before.id)]),
          ]),
        );
      }
      const rows = (await query
        .orderBy("n.created_at", "desc")
        .orderBy("n.id", "desc")
        .limit(options.limit)
        .execute()) as InboxNotificationRow[];
      return rows.map(inboxNotificationFromRow);
    },
    countUnread: async (userId, workspaceId, projectIds) => {
      if (!projectIds.length) return 0;
      const row = await mine(userId, workspaceId, projectIds)
        .select((eb) => eb.fn.countAll().as("count"))
        .where("n.read_at", "is", null)
        .executeTakeFirst();
      // Postgres counts come back as strings.
      return Number(row?.count ?? 0);
    },
    find: async (userId, notificationId) => {
      const row = await db()
        .selectFrom("inbox_notifications")
        .select(inboxNotificationColumns)
        .where("id", "=", notificationId)
        .where("user_id", "=", userId)
        .executeTakeFirst();
      return row ? inboxNotificationFromRow(row) : null;
    },
    setRead: async (userId, notificationId, readAt) => {
      await db()
        .updateTable("inbox_notifications")
        .set({ read_at: readAt })
        .where("id", "=", notificationId)
        .where("user_id", "=", userId)
        .execute();
    },
    markAllRead: async (userId, workspaceId, readAt) => {
      const updated = await db()
        .updateTable("inbox_notifications")
        .set({ read_at: readAt })
        .where("user_id", "=", userId)
        .where("workspace_id", "=", workspaceId)
        .where("read_at", "is", null)
        .returning("id")
        .execute();
      return updated.length;
    },
  };
}
