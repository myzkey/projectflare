import {
  countUnreadInboxUseCase,
  listInboxUseCase,
  markAllInboxReadUseCase,
  markInboxNotificationUseCase,
} from "@projectflare/core/application/usecases/manage-inbox";
import { findTaskByKeyUseCase } from "@projectflare/core/application/usecases/manage-tasks";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { createInboxUseCasePorts } from "../../infrastructure/database/repositories/inbox-repository";
import { createTaskUseCasePorts } from "../../infrastructure/database/repositories/task-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import { hasDatabase } from "../../infrastructure/database/database";
import { createProjectUseCasePorts } from "../../infrastructure/database/repositories/project-repository";
import { demoTasks } from "./demo-data";
import type { RouteHandlers } from "./api-route";
import { json } from "./responses";
import { readOptionalJsonObject } from "./request-body";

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
export const inboxRoutes = {
  "GET /api/workspaces/:workspaceId/inbox": async ({ env, access, url, params }) => {
    const before = url.searchParams.get("before");
    const beforeId = url.searchParams.get("beforeId");
    return json(
      await listInboxUseCase(
        {
          workspaceId: params.workspaceId,
          limit: url.searchParams.get("limit"),
          before: before && beforeId ? { createdAt: before, id: beforeId } : null,
          unreadOnly: url.searchParams.get("unread") === "1",
        },
        access,
        inboxReadPorts(env),
      ),
    );
  },
  "GET /api/workspaces/:workspaceId/inbox/unread-count": async ({ env, access, params }) => {
    const input = { workspaceId: params.workspaceId };
    return json({ count: await countUnreadInboxUseCase(input, access, inboxReadPorts(env)) });
  },
  "POST /api/workspaces/:workspaceId/inbox/read-all": async ({ env, access, params }) => {
    const input = { userId: access.user.id, workspaceId: params.workspaceId };
    return json(await markAllInboxReadUseCase(input, createInboxUseCasePorts(env)));
  },
  "PATCH /api/inbox/:notificationId": async ({ request, env, access, params }) => {
    if (!hasDatabase(env)) throw new ApplicationError("notification_not_found", 404);
    const body = await readOptionalJsonObject<{ read?: unknown }>(request);
    const input = { notificationId: params.notificationId, read: body.read !== false };
    return json(await markInboxNotificationUseCase(input, access, createInboxUseCasePorts(env)));
  },
  "GET /api/workspaces/:workspaceId/tasks/:key": async ({ env, access, params }) => {
    const key = params.key;
    if (!hasDatabase(env)) {
      const task = demoTasks().find((candidate) => candidate.task_key?.toUpperCase() === key.toUpperCase());
      if (!task) throw new ApplicationError("task_not_found", 404);
      return json(task);
    }
    const input = { workspaceId: params.workspaceId, key };
    return json(await findTaskByKeyUseCase(input, access, createTaskUseCasePorts(env)));
  },
} satisfies RouteHandlers;

/** The inbox leaves out notifications from projects the caller cannot see now (the use cases decide which). */
function inboxReadPorts(env: Env) {
  return { ...createInboxUseCasePorts(env), projects: createProjectUseCasePorts(env).projects };
}
