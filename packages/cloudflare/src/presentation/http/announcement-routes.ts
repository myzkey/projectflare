import {
  createAnnouncementUseCase,
  deleteAnnouncementUseCase,
  listAnnouncementsUseCase,
  markAnnouncementsReadUseCase,
} from "@projectflare/core/application/usecases/manage-announcements";
import { isWorkspaceAdmin } from "@projectflare/core/domain/access";
import { bootstrapWorkspaceId } from "../../infrastructure/cloudflare/identity/access-user";
import { createAnnouncementPorts } from "../../infrastructure/adapters";
import type { RouteContext, RouteHandlers } from "./api-route";
import { json } from "./responses";
import { readOptionalJsonObject } from "./request-body";

async function actor({ access, params }: RouteContext) {
  const workspaceId = params.workspaceId;
  const role = await access.workspaceRole(workspaceId);
  return {
    userId: access.user.id,
    workspaceId,
    // Updates are run from the installation's own organization, by its owners and admins.
    installationAdmin: workspaceId === bootstrapWorkspaceId && isWorkspaceAdmin(role),
  };
}

const body = (context: RouteContext) => readOptionalJsonObject(context.request);

/**
 * The announcements tab (docs/announcements.md). Members read and mark read; owners and admins post and delete.
 * `authorizeApiRoute` has already checked who may call each route.
 *
 *   GET    /api/workspaces/:id/announcements            { items, unreadCount }
 *   POST   /api/workspaces/:id/announcements/read       { itemIds?: string[] }  without ids: all
 *   POST   /api/workspaces/:id/announcements            { title, body }
 *   DELETE /api/workspaces/:id/announcements/:announcementId
 */
export const announcementRoutes = {
  "GET /api/workspaces/:workspaceId/announcements": async (context) => {
    const ports = createAnnouncementPorts(context.env);
    return json(await listAnnouncementsUseCase(await actor(context), ports));
  },
  "POST /api/workspaces/:workspaceId/announcements/read": async (context) => {
    const ports = createAnnouncementPorts(context.env);
    const input = await body(context);
    return json(await markAnnouncementsReadUseCase(await actor(context), input, ports));
  },
  "POST /api/workspaces/:workspaceId/announcements": async (context) => {
    const ports = createAnnouncementPorts(context.env);
    const input = await body(context);
    return json(await createAnnouncementUseCase(await actor(context), input, ports), 201);
  },
  "DELETE /api/workspaces/:workspaceId/announcements/:announcementId": async (context) => {
    const ports = createAnnouncementPorts(context.env);
    const input = { announcementId: context.params.announcementId };
    return json(await deleteAnnouncementUseCase(await actor(context), input, ports));
  },
} satisfies RouteHandlers;
