import { applyInstanceSettings, checkLimits, type InstanceSettings, instanceStateOf } from "../../domain/instance";
import type { InstanceUseCasePorts } from "../../ports/instance";

/** The instance's limits and state. */
export function getInstanceSettingsUseCase(ports: InstanceUseCasePorts): Promise<InstanceSettings> {
  return ports.settings.read();
}

/** Replaces the instance's limits (400 `invalid_limits` for anything but known whole numbers ≥ 0). */
export async function saveInstanceLimitsUseCase(limits: unknown, ports: InstanceUseCasePorts) {
  return save({ limits: checkLimits(limits) }, ports);
}

/** Switches the instance active or read-only, with an optional reason (cleared when it becomes active). */
export async function setInstanceStateUseCase(
  body: { state?: unknown; reason?: unknown },
  ports: InstanceUseCasePorts,
) {
  return save(instanceStateOf(body), ports);
}

async function save(patch: Parameters<typeof applyInstanceSettings>[1], ports: InstanceUseCasePorts) {
  const next = applyInstanceSettings(await ports.settings.readFresh(), patch);
  await ports.settings.save(next);
  return next;
}
