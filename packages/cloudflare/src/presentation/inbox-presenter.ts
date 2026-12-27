/**
 * How HTTP shows the inbox: core's InboxNotification as the JSON clients have always read (snake_case keys). The one
 * place that knows this shape. HTTP's `json()` turns every key into camelCase on the way out, as for every answer.
 */
import type { InboxNotification } from "@projectflare/core/domain/inbox";

/** A notification as JSON; who did it and what it is about are there when it was listed. */
export type InboxNotificationJson = {
  id: string;
  workspace_id: string;
  user_id: string;
  kind: InboxNotification["kind"];
  project_id: string;
  task_id: string;
  comment_id: string | null;
  actor_user_id: string | null;
  excerpt: string | null;
  read_at: string | null;
  created_at: string;
  actor_name?: string | null;
  task_title?: string | null;
  task_key?: string | null;
  project_name?: string | null;
  project_slug?: string | null;
};

/** Only the keys whose value is defined: a field the entity does not carry is not in the JSON. */
function defined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

export function presentInboxNotification(notification: InboxNotification): InboxNotificationJson {
  return defined({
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
    actor_name: notification.actorName,
    task_title: notification.taskTitle,
    task_key: notification.taskKey,
    project_name: notification.projectName,
    project_slug: notification.projectSlug,
  });
}

/** A page of the inbox. */
export function presentInboxPage(page: { items: InboxNotification[]; unreadCount: number; hasMore: boolean }) {
  return {
    items: page.items.map(presentInboxNotification),
    unread_count: page.unreadCount,
    has_more: page.hasMore,
  };
}
