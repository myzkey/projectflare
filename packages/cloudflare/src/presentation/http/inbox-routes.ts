import {
  countUnreadInboxUseCase,
  listInboxUseCase,
  markAllInboxReadUseCase,
  markInboxNotificationUseCase,
} from "@projectflare/core/application/usecases/manage-inbox";
import { findTaskByKeyUseCase } from "@projectflare/core/application/usecases/manage-tasks";
import { createInboxUseCasePorts, createProjectUseCasePorts, createTaskReadPorts } from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { RouteHandlers } from "./api-route";
import { json } from "./responses";
import { readOptionalJsonObject } from "./request-body";
import { presentTask } from "../task-presenter";
import { presentInboxNotification, presentInboxPage } from "../inbox-presenter";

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
      presentInboxPage(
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
    const body = await readOptionalJsonObject<{ read?: unknown }>(request);
    const input = { notificationId: params.notificationId, read: body.read !== false };
    return json(
      presentInboxNotification(await markInboxNotificationUseCase(input, access, createInboxUseCasePorts(env))),
    );
  },
  "GET /api/workspaces/:workspaceId/tasks/:key": async ({ env, access, params }) => {
    const input = { workspaceId: params.workspaceId, key: params.key };
    return json(presentTask(await findTaskByKeyUseCase(input, access, createTaskReadPorts(env))));
  },
} satisfies RouteHandlers;

/** The inbox leaves out notifications from projects the caller cannot see now (the use cases decide which). */
function inboxReadPorts(env: Env) {
  return { ...createInboxUseCasePorts(env), projects: createProjectUseCasePorts(env).projects };
}
