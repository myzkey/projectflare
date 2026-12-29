import { listLimit } from "../../domain/values";
import { ApplicationError } from "../../domain/errors";
import { commentExcerpt, commentRecipients, type InboxNotification } from "../../domain/inbox";
import type { InboxTaskContext, InboxUseCasePorts } from "../../ports/inbox";
import type { Cursor } from "../../ports/pagination";
import type { ProjectRepository } from "../../ports/projects";
import type { Actor } from "./access-policy";
import { visibleProjectIdsUseCase } from "./manage-projects";

/** The inbox, with the organization's projects to leave out notifications from those the person cannot see now. */
export type InboxReadPorts = InboxUseCasePorts & { projects: Pick<ProjectRepository, "listProjects"> };

/** Notifies the assignee that someone else assigned the task to them. `actorUserId` null: an automation did. */
export async function notifyTaskAssignedUseCase(
  input: { taskId: string; assigneeUserId: string | null; actorUserId: string | null },
  ports: InboxUseCasePorts,
): Promise<InboxNotification[]> {
  if (!input.assigneeUserId || input.assigneeUserId === input.actorUserId) return [];
  const task = await ports.inbox.findTask(input.taskId);
  if (!task) return [];
  const audience = await ports.inbox.listAudience(task.projectId);
  if (!audience.some((person) => person.userId === input.assigneeUserId)) return [];
  const notifications = [
    notification(ports, task, { userId: input.assigneeUserId, kind: "assigned" }, input.actorUserId, null, null),
  ];
  await ports.inbox.create(notifications);
  return notifications;
}

/** Notifies the people a new comment mentions, and the task's assignee (see commentRecipients). */
export async function notifyCommentUseCase(
  input: { taskId: string; commentId: string; authorUserId: string; body: string },
  ports: InboxUseCasePorts,
): Promise<InboxNotification[]> {
  const task = await ports.inbox.findTask(input.taskId);
  if (!task) return [];
  const recipients = commentRecipients({
    body: input.body,
    authorUserId: input.authorUserId,
    assigneeUserId: task.assigneeUserId,
    audience: await ports.inbox.listAudience(task.projectId),
  });
  const excerpt = commentExcerpt(input.body);
  const notifications = recipients.map((recipient) =>
    notification(ports, task, recipient, input.authorUserId, input.commentId, excerpt),
  );
  if (notifications.length) await ports.inbox.create(notifications);
  return notifications;
}

const defaultPageSize = 30;
const maxPageSize = 100;

/**
 * A page of the actor's notifications in the organization, newest first, with how many are unread. Notifications
 * from projects the actor cannot see now are left out.
 */
export async function listInboxUseCase(
  input: {
    workspaceId: string;
    limit?: unknown;
    before?: Cursor | null;
    unreadOnly?: boolean;
  },
  actor: Actor<"user" | "visibleProjects">,
  ports: InboxReadPorts,
): Promise<{ items: InboxNotification[]; unreadCount: number; hasMore: boolean }> {
  const limit = listLimit(input.limit, defaultPageSize, maxPageSize);
  const projectIds = await visibleProjectIdsUseCase(input.workspaceId, actor, ports);
  if (!projectIds.length) return { items: [], unreadCount: 0, hasMore: false };
  const userId = actor.user.id;
  const [items, unread] = await Promise.all([
    ports.inbox.list(userId, input.workspaceId, {
      projectIds,
      limit: limit + 1,
      before: input.before ?? null,
      unreadOnly: Boolean(input.unreadOnly),
    }),
    ports.inbox.countUnread(userId, input.workspaceId, projectIds),
  ]);
  return { items: items.slice(0, limit), unreadCount: unread, hasMore: items.length > limit };
}

/** How many of the actor's notifications in the organization are unread, from projects they can see now. */
export async function countUnreadInboxUseCase(
  input: { workspaceId: string },
  actor: Actor<"user" | "visibleProjects">,
  ports: InboxReadPorts,
): Promise<number> {
  const projectIds = await visibleProjectIdsUseCase(input.workspaceId, actor, ports);
  return ports.inbox.countUnread(actor.user.id, input.workspaceId, projectIds);
}

/**
 * Marks one of the actor's own notifications read (or unread again); someone else's is not found, nor one of
 * another organization than the API token's.
 */
export async function markInboxNotificationUseCase(
  input: { notificationId: string; read?: boolean },
  actor: Actor<"user" | "token">,
  ports: InboxUseCasePorts,
): Promise<InboxNotification> {
  const userId = actor.user.id;
  const existing = await ports.inbox.find(userId, input.notificationId);
  if (!existing || (actor.token && actor.token.workspaceId !== existing.workspaceId)) {
    throw new ApplicationError("notification_not_found", 404);
  }
  const readAt = input.read === false ? null : (existing.readAt ?? ports.clock.now());
  if (readAt !== existing.readAt) await ports.inbox.setRead(userId, input.notificationId, readAt);
  return { ...existing, readAt };
}

export async function markAllInboxReadUseCase(
  input: { userId: string; workspaceId: string },
  ports: InboxUseCasePorts,
): Promise<{ updated: number }> {
  return { updated: await ports.inbox.markAllRead(input.userId, input.workspaceId, ports.clock.now()) };
}

function notification(
  ports: InboxUseCasePorts,
  task: InboxTaskContext,
  recipient: { userId: string; kind: InboxNotification["kind"] },
  actorUserId: string | null,
  commentId: string | null,
  excerpt: string | null,
): InboxNotification {
  return {
    id: ports.ids.create(),
    workspaceId: task.workspaceId,
    userId: recipient.userId,
    kind: recipient.kind,
    projectId: task.projectId,
    taskId: task.taskId,
    commentId,
    actorUserId,
    excerpt,
    readAt: null,
    createdAt: ports.clock.now(),
  };
}
