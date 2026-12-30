import {
  readAiActivitySettingsUseCase,
  updateAiActivitySettingsUseCase,
} from "@projectflare/core/application/usecases/manage-ai-activity-settings";
import type { AiActivitySettings } from "@projectflare/core/domain/ai-activity";
import { createAiActivitySettingsPorts } from "../../infrastructure/adapters";
import type { RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { json } from "./responses";

/** How HTTP shows a project's AI Activity sharing. */
const presentSettings = (settings: AiActivitySettings) => ({
  project_id: settings.projectId,
  enabled: settings.enabled,
  updated_by_user_id: settings.updatedByUserId,
  updated_at: settings.updatedAt,
});

/**
 * AI Activity (docs/ai-activity.md):
 *   GET /api/projects/:id/ai-activity/settings     { projectId, enabled, updatedByUserId, updatedAt }: its members
 *   PUT /api/projects/:id/ai-activity/settings     { enabled }: its admins; audited (route-audit.ts)
 */
export const aiActivityRoutes = {
  "GET /api/projects/:projectId/ai-activity/settings": async ({ env, params }) =>
    json(presentSettings(await readAiActivitySettingsUseCase(params.projectId, createAiActivitySettingsPorts(env)))),
  "PUT /api/projects/:projectId/ai-activity/settings": async ({ request, env, access, params }) => {
    const body = await readJsonObject<Record<string, unknown>>(request);
    const settings = await updateAiActivitySettingsUseCase(
      { projectId: params.projectId, enabled: body.enabled, actorUserId: access.user.id },
      createAiActivitySettingsPorts(env),
    );
    return json(presentSettings(settings));
  },
} satisfies RouteHandlers;
