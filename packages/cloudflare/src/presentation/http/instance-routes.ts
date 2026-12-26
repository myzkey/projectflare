/**
 * An instance's limits and read-only state (docs/limits.md). Its admins read them and switch read-only on and off in
 * a self-hosted installation; in managed mode the control plane sets both, with its provisioning secret.
 */
import { ApplicationError } from "@projectflare/core/domain/errors";
import { type Env, isManagedMode } from "../../infrastructure/cloudflare/env";
import {
  checkLimits,
  instanceSettings,
  type InstanceState,
  saveInstanceSettings,
} from "../../infrastructure/database/repositories/instance-settings-repository";
import type { RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { json } from "./responses";

function stateOf(body: { state?: unknown; reason?: unknown }): { state: InstanceState; stateReason: string | null } {
  if (body.state !== "active" && body.state !== "read_only") throw new ApplicationError("invalid_state", 400);
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : "";
  return { state: body.state, stateReason: reason || null };
}

/** The control plane's handlers (called with its secret checked, before anyone signs in). */
export async function controlPlaneInstanceRoute(request: Request, env: Env, path: string) {
  if (path === "/api/system/limits") {
    if (request.method === "GET") return json(await instanceSettings(env));
    if (request.method === "PUT") {
      const body = await readJsonObject<{ limits?: unknown }>(request);
      return json(await saveInstanceSettings(env, { limits: checkLimits(body.limits ?? body) }));
    }
  }
  if (path === "/api/system/state") {
    if (request.method === "GET") return json(await instanceSettings(env));
    if (request.method === "PUT") return json(await saveInstanceSettings(env, stateOf(await readJsonObject(request))));
  }
  return null;
}

export const instanceRoutes = {
  "GET /api/system/instance": async ({ env }) => json(await instanceSettings(env)),
  "PUT /api/system/state": async ({ request, env }) => {
    // A managed instance is stopped and resumed by its control plane, not from inside.
    if (isManagedMode(env)) throw new ApplicationError("managed_by_control_plane", 403);
    return json(await saveInstanceSettings(env, stateOf(await readJsonObject(request))));
  },
} satisfies RouteHandlers;
