import { type AiActivitySettings, requireAiActivityShared, unsetAiActivitySettings } from "../../domain/ai-activity";
import { parseBoolean } from "../../domain/values";
import type { AiActivitySettingsPorts } from "../../ports/ai-activity";

/** Whether the project shares AI Activity. The caller has checked that the actor may read the project. */
export async function readAiActivitySettingsUseCase(
  projectId: string,
  ports: AiActivitySettingsPorts,
): Promise<AiActivitySettings> {
  return (await ports.settings.find(projectId)) ?? unsetAiActivitySettings(projectId);
}

/**
 * Turns sharing on or off. The caller has checked that the actor administers the project, and audits the change.
 * Off refuses new reports from then on; nothing shared is deleted.
 */
export async function updateAiActivitySettingsUseCase(
  input: { projectId: string; enabled: unknown; actorUserId: string },
  ports: AiActivitySettingsPorts,
): Promise<AiActivitySettings> {
  const settings: AiActivitySettings = {
    projectId: input.projectId,
    enabled: parseBoolean(input.enabled, { field: "enabled" }),
    updatedByUserId: input.actorUserId,
    updatedAt: ports.clock.now(),
  };
  await ports.settings.save(settings);
  return settings;
}

/** 403 `ai_activity_not_shared` unless the project shares AI Activity: every report checks it, after access. */
export async function requireAiActivitySharedUseCase(projectId: string, ports: AiActivitySettingsPorts) {
  requireAiActivityShared(await readAiActivitySettingsUseCase(projectId, ports));
}
