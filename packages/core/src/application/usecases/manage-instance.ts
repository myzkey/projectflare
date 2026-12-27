import {
  applyInstanceSettings,
  assertBackupConsistent,
  assertInstanceAllows,
  checkLimits,
  type InstanceOperation,
  type InstanceSettings,
  instanceStateOf,
  isWritable,
} from "../../domain/instance";
import type { InstanceStatePorts, InstanceUseCasePorts } from "../../ports/instance";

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

/**
 * Runs a command only if the instance takes its operation now (docs/limits.md): while read-only, every change but
 * the few in `changesAllowedWhileReadOnly` is refused with 503 `instance_read_only` before it runs.
 */
export async function runInstanceCommand<T>(
  operation: InstanceOperation,
  ports: InstanceStatePorts,
  command: () => T | Promise<T>,
): Promise<T> {
  assertInstanceAllows(await ports.settings.read(), operation);
  return command();
}

/**
 * Whether anything may be written now: for work that is skipped rather than refused while read-only (background
 * work, audit entries, the write tools an MCP client is offered).
 */
export async function instanceWritableUseCase(ports: InstanceStatePorts): Promise<boolean> {
  return isWritable(await ports.settings.read());
}

/** Refuses to read a backup unless the instance is read-only (409 `instance_not_read_only`): only then is it consistent. */
export async function requireBackupConsistentUseCase(ports: InstanceStatePorts): Promise<void> {
  assertBackupConsistent(await ports.settings.read());
}
