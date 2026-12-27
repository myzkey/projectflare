/**
 * An inbox notification's rows and core's InboxNotification entity, both ways, for D1 and PostgreSQL alike (the same
 * columns): the one place that knows `inbox_notifications`' columns.
 */
import type { InboxNotification } from "@projectflare/core/domain/inbox";
import { taskKeyOf } from "@projectflare/core/domain/project";
import type { Insertable } from "kysely";
import type { Database } from "../database";

/** A notification as a read gives it; a list also reads who did it, and the task and project it is about. */
export type InboxNotificationRow = {
  id: string;
  workspace_id: string;
  user_id: string;
  kind: string;
  project_id: string;
  task_id: string;
  comment_id: string | null;
  actor_user_id: string | null;
  excerpt: string | null;
  read_at: string | null;
  created_at: string;
  actor_name?: string | null;
  task_title?: string | null;
  task_number?: number | string | null;
  project_key?: string | null;
  project_name?: string | null;
  project_slug?: string | null;
};

/** The columns a notification is read from, in the order of InboxNotificationRow. */
export const inboxNotificationColumns = [
  "id",
  "workspace_id",
  "user_id",
  "kind",
  "project_id",
  "task_id",
  "comment_id",
  "actor_user_id",
  "excerpt",
  "read_at",
  "created_at",
] as const;

/** Only the keys whose value is defined: a field not read is not on the entity. */
function defined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

export function inboxNotificationFromRow(row: InboxNotificationRow): InboxNotification {
  const listed = row.task_number !== undefined || row.project_key !== undefined;
  return defined({
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id,
    kind: row.kind as InboxNotification["kind"],
    projectId: row.project_id,
    taskId: row.task_id,
    commentId: row.comment_id,
    actorUserId: row.actor_user_id,
    excerpt: row.excerpt,
    readAt: row.read_at,
    createdAt: row.created_at,
    actorName: row.actor_name,
    taskTitle: row.task_title,
    taskKey: listed ? taskKeyOf(row.project_key, row.task_number == null ? null : Number(row.task_number)) : undefined,
    projectName: row.project_name,
    projectSlug: row.project_slug,
  });
}

/** A new notification's columns. */
export function inboxNotificationToRow(notification: InboxNotification): Insertable<Database["inbox_notifications"]> {
  return {
    id: notification.id,
    workspace_id: notification.workspaceId,
    user_id: notification.userId,
    kind: notification.kind,
    project_id: notification.projectId,
    task_id: notification.taskId,
    comment_id: notification.commentId,
    actor_user_id: notification.actorUserId,
    excerpt: notification.excerpt,
    read_at: notification.readAt,
    created_at: notification.createdAt,
  };
}
