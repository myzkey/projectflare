import {
  checkForSystemUpdateUseCase,
  requestSystemUpdateUseCase,
  systemUpdateOverviewUseCase,
} from "@projectflare/core/application/usecases/manage-system-update";
import {
  renewVersionReportIdUseCase,
  setVersionReportChoiceUseCase,
  versionReportOverviewUseCase,
} from "@projectflare/core/application/usecases/manage-version-report";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { createSystemUpdatePorts, createVersionReportPorts } from "../../infrastructure/adapters";
import { isManagedMode } from "../../infrastructure/cloudflare/env";
import type { RouteContext, RouteHandlers } from "./api-route";
import { diagnostics } from "./diagnostics";
import { json } from "./responses";
import { readJsonObject, readOptionalJsonObject } from "./request-body";

function ports({ env }: RouteContext) {
  // The request is kept in the database for the build to read.
  return createSystemUpdatePorts(env);
}

/** A managed instance is updated by its control plane (docs/provisioning.md), never from the app. */
function refuseWhenManaged({ env }: RouteContext) {
  if (isManagedMode(env)) throw new ApplicationError("managed_by_control_plane", 403);
}

/** Updating the installation to a release (docs/updates.md). The deploy hook URL never leaves the Worker. */
export const systemUpdateRoutes = {
  // Counts and states of the instance, never its content (docs/operations.md, "Monitoring").
  "GET /api/system/diagnostics": async ({ env }) => json(await diagnostics(env)),
  "GET /api/system/update": async (context) => {
    const overview = await systemUpdateOverviewUseCase(ports(context));
    return json({ ...overview, managedBy: isManagedMode(context.env) ? "control_plane" : null });
  },
  "POST /api/system/update/check": async (context) => {
    refuseWhenManaged(context);
    return json(await checkForSystemUpdateUseCase(context.access.user.id, ports(context)));
  },
  "POST /api/system/update": async (context) => {
    refuseWhenManaged(context);
    const body = await readOptionalJsonObject<{ tag?: unknown }>(context.request);
    return json(await requestSystemUpdateUseCase({ tag: body.tag, userId: context.access.user.id }, ports(context)));
  },
  // The opt-in version report (docs/operations.md, "Version report"): the choice, the id and the exact body.
  "GET /api/system/version-report": async ({ env }) =>
    json(await versionReportOverviewUseCase(createVersionReportPorts(env))),
  "PUT /api/system/version-report": async ({ env, request, access }) => {
    const body = await readJsonObject<{ enabled?: unknown }>(request);
    return json(
      await setVersionReportChoiceUseCase(
        { enabled: body.enabled, userId: access.user.id },
        createVersionReportPorts(env),
      ),
    );
  },
  "POST /api/system/version-report/instance-id": async ({ env, access }) =>
    json(await renewVersionReportIdUseCase({ userId: access.user.id }, createVersionReportPorts(env))),
} satisfies RouteHandlers;
