import {
  listInboxUseCase,
  markAllInboxReadUseCase,
  markInboxNotificationUseCase,
} from "../../../../core/src/application/usecases/manage-inbox";
import { findTaskByKeyUseCase } from "../../../../core/src/application/usecases/manage-tasks";
import { ApplicationError } from "../../../../core/src/domain/errors";
import { createInboxUseCasePorts } from "../../infrastructure/database/repositories/inbox-repository";
import { createTaskUseCasePorts } from "../../infrastructure/database/repositories/task-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import { hasDatabase } from "../../infrastructure/database/database";
import type { RequestAccess } from "./access-control";
import { listProjects } from "./actions";
import { demoTasks } from "./demo-data";
import { json } from "./responses";

/**
 * The signed-in person's inbox, and tasks found by key. Authorization is done by the route table before this;
 * the inbox only ever reads and changes the caller's own notifications.
 *
 *   GET   /api/workspaces/:id/inbox?limit=&before=&beforeId=&unread=1  { items, unreadCount, hasMore }
 *   GET   /api/workspaces/:id/inbox/unread-count                       { count }
 *   POST  /api/workspaces/:id/inbox/read-all                           { updated }
 *   PATCH /api/inbox/:id  { read?: boolean }                           the notification
 *   GET   /api/workspaces/:id/tasks/:key  (PF-142)                     the task
 */
export async function routeInbox(request: Request, env: Env, path: string, access: RequestAccess) {
  const url = new URL(request.url);
  const id = (match: RegExpMatchArray, index = 1) => decodeURIComponent(match[index] as string);
  const userId = access.user.id;

  const list = path.match(/^\/api\/workspaces\/([^/]+)\/inbox$/);
  if (list && request.method === "GET") {
    const workspaceId = id(list);
    const before = url.searchParams.get("before");
    const beforeId = url.searchParams.get("beforeId");
    return json(
      await listInboxUseCase(
        {
          userId,
          workspaceId,
          projectIds: await visibleProjectIds(env, access, workspaceId),
          limit: url.searchParams.get("limit"),
          before: before && beforeId ? { createdAt: before, id: beforeId } : null,
          unreadOnly: url.searchParams.get("unread") === "1",
        },
        createInboxUseCasePorts(env),
      ),
    );
  }

  const count = path.match(/^\/api\/workspaces\/([^/]+)\/inbox\/unread-count$/);
  if (count && request.method === "GET") {
    const workspaceId = id(count);
    const projectIds = await visibleProjectIds(env, access, workspaceId);
    return json({ count: await createInboxUseCasePorts(env).inbox.countUnread(userId, workspaceId, projectIds) });
  }

  const readAll = path.match(/^\/api\/workspaces\/([^/]+)\/inbox\/read-all$/);
  if (readAll && request.method === "POST") {
    return json(await markAllInboxReadUseCase({ userId, workspaceId: id(readAll) }, createInboxUseCasePorts(env)));
  }

  const one = path.match(/^\/api\/inbox\/([^/]+)$/);
  if (one && request.method === "PATCH") {
    if (!hasDatabase(env)) throw new ApplicationError("notification_not_found", 404);
    const ports = createInboxUseCasePorts(env);
    const existing = await ports.inbox.find(userId, id(one));
    // A token of another organization does not reach this organization's notifications.
    if (existing && access.token && access.token.workspaceId !== existing.workspace_id) {
      throw new ApplicationError("notification_not_found", 404);
    }
    const body = await request.json<{ read?: unknown }>().catch(() => ({}) as { read?: unknown });
    return json(
      await markInboxNotificationUseCase({ userId, notificationId: id(one), read: body.read !== false }, ports),
    );
  }

  const byKey = path.match(/^\/api\/workspaces\/([^/]+)\/tasks\/([^/]+)$/);
  if (byKey && request.method === "GET") {
    const key = id(byKey, 2);
    if (!hasDatabase(env)) {
      const task = demoTasks().find((candidate) => candidate.task_key?.toUpperCase() === key.toUpperCase());
      if (!task) throw new ApplicationError("task_not_found", 404);
      return json(task);
    }
    const task = await findTaskByKeyUseCase({ workspaceId: id(byKey), key }, createTaskUseCasePorts(env));
    // Someone outside the task's project does not learn that it exists.
    if (!(await access.projectRole(task.project_id))) throw new ApplicationError("task_not_found", 404);
    return json(task);
  }
  return null;
}

async function visibleProjectIds(env: Env, access: RequestAccess, workspaceId: string) {
  if (!hasDatabase(env)) return [];
  return (await listProjects(env, access, workspaceId)).map((project) => project.id);
}
