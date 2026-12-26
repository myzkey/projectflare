import {
  checkForSystemUpdateUseCase,
  requestSystemUpdateUseCase,
  systemUpdateOverviewUseCase,
} from "@projectflare/core/application/usecases/manage-system-update";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { createSystemUpdatePorts } from "../../infrastructure/cloudflare/system-update/system-update-ports";
import { hasDatabase } from "../../infrastructure/database/database";
import type { RouteContext, RouteHandlers } from "./api-route";
import { diagnostics } from "./diagnostics";
import { json } from "./responses";
import { readOptionalJsonObject } from "./request-body";

function ports({ env }: RouteContext) {
  // The request is kept in the database for the build to read: no update without one.
  if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
  return createSystemUpdatePorts(env);
}

/** Updating the installation to a release (docs/updates.md). The deploy hook URL never leaves the Worker. */
export const systemUpdateRoutes = {
  // Counts and states of the instance, never its content (docs/operations.md, "Monitoring").
  "GET /api/system/diagnostics": async ({ env }) => json(await diagnostics(env)),
  "GET /api/system/update": async (context) => json(await systemUpdateOverviewUseCase(ports(context))),
  "POST /api/system/update/check": async (context) =>
    json(await checkForSystemUpdateUseCase(context.access.user.id, ports(context))),
  "POST /api/system/update": async (context) => {
    const body = await readOptionalJsonObject<{ tag?: unknown }>(context.request);
    return json(await requestSystemUpdateUseCase({ tag: body.tag, userId: context.access.user.id }, ports(context)));
  },
} satisfies RouteHandlers;
