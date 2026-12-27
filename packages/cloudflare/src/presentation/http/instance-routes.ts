/**
 * An instance's limits and read-only state (docs/limits.md). Its admins read them and switch read-only on and off in
 * a self-hosted installation; in managed mode the control plane sets both, with its provisioning secret.
 */
import {
  getInstanceSettingsUseCase,
  saveInstanceLimitsUseCase,
  setInstanceStateUseCase,
} from "@projectflare/core/application/usecases/manage-instance";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { type Env, isManagedMode } from "../../infrastructure/cloudflare/env";
import { createInstanceSettingsRepository } from "../../infrastructure/database/repositories/instance-settings-repository";
import type { RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { json } from "./responses";

const ports = (env: Env) => ({ settings: createInstanceSettingsRepository(env) });

/** The control plane's handlers (called with its secret checked, before anyone signs in). */
export async function controlPlaneInstanceRoute(request: Request, env: Env, path: string) {
  if (path === "/api/system/limits") {
    if (request.method === "GET") return json(await getInstanceSettingsUseCase(ports(env)));
    if (request.method === "PUT") {
      const body = await readJsonObject<{ limits?: unknown }>(request);
      return json(await saveInstanceLimitsUseCase(body.limits ?? body, ports(env)));
    }
  }
  if (path === "/api/system/state") {
    if (request.method === "GET") return json(await getInstanceSettingsUseCase(ports(env)));
    if (request.method === "PUT") return json(await setInstanceStateUseCase(await readJsonObject(request), ports(env)));
  }
  return null;
}

export const instanceRoutes = {
  "GET /api/system/instance": async ({ env }) => json(await getInstanceSettingsUseCase(ports(env))),
  "PUT /api/system/state": async ({ request, env }) => {
    // A managed instance is stopped and resumed by its control plane, not from inside.
    if (isManagedMode(env)) throw new ApplicationError("managed_by_control_plane", 403);
    return json(await setInstanceStateUseCase(await readJsonObject(request), ports(env)));
  },
} satisfies RouteHandlers;
