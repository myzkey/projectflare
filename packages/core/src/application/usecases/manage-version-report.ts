import { ApplicationError } from "../../domain/errors";
import {
  firstVersionReportAt,
  type InstanceId,
  isInstanceId,
  parseVersionReportChoice,
  readReportFacts,
  type VersionReportBlock,
  versionReportBlock,
  type VersionReportPayload,
  type VersionReportResult,
  type VersionReportState,
} from "../../domain/version-report";
import type { VersionReportPorts } from "../../ports/version-report";

export type VersionReportOverview = {
  /** The admin's choice: "on", "off", or null while nobody chose (which is off). */
  choice: "on" | "off" | null;
  decidedAt: string | null;
  /** Why nothing can be sent whatever was chosen; null when a yes is all it takes. */
  blockedBy: VersionReportBlock | null;
  /** True only when reports are really sent: the choice is "on" and nothing stands in the way. */
  sending: boolean;
  /** Where the report goes (VERSION_REPORT_URL); null when none is set or it is not a plain https address. */
  destination: string | null;
  /** Null until the first yes. Kept while the report is off. */
  instanceId: string | null;
  /**
   * The body that is sent, field for field; `instanceId` is null while no id exists (one is made on the first yes).
   * Null when the running Worker cannot report (`blockedBy` names the field).
   */
  payload: (Omit<VersionReportPayload, "instanceId"> & { instanceId: string | null }) | null;
  nextSendAt: string | null;
  lastAttemptAt: string | null;
  lastResult: VersionReportResult | null;
  lastSentAt: string | null;
};

const setupOf = (ports: VersionReportPorts) => ({
  managed: ports.managed,
  forcedOff: ports.forcedOff,
  destination: ports.destination,
  running: ports.running,
});

function overviewOf(state: VersionReportState | null, ports: VersionReportPorts): VersionReportOverview {
  const blockedBy = versionReportBlock(setupOf(ports));
  const facts = readReportFacts(ports.running);
  const enabled = state?.enabled === true;
  return {
    choice: state ? (state.enabled ? "on" : "off") : null,
    decidedAt: state?.decidedAt ?? null,
    blockedBy,
    sending: enabled && blockedBy === null && state?.instanceId != null,
    destination: ports.destination.state === "ok" ? ports.destination.url : null,
    instanceId: state?.instanceId ?? null,
    payload: facts.ok ? { schemaVersion: 1, instanceId: state?.instanceId ?? null, ...facts.facts } : null,
    nextSendAt: enabled ? (state?.nextSendAt ?? null) : null,
    lastAttemptAt: state?.lastAttemptAt ?? null,
    lastResult: state?.lastResult ?? null,
    lastSentAt: state?.lastSentAt ?? null,
  };
}

/** What the System screen shows before and after the choice: the state, the destination and the exact body. */
export async function versionReportOverviewUseCase(ports: VersionReportPorts): Promise<VersionReportOverview> {
  return overviewOf(await ports.reports.find(), ports);
}

function newInstanceId(ports: VersionReportPorts): InstanceId {
  const id = ports.ids.instanceId();
  // The platform's generator gives a version 4 UUID; anything else is a fault here, never something to send.
  if (!isInstanceId(id)) throw new ApplicationError("instance_id_unavailable", 500);
  return id;
}

/**
 * Records an admin's yes or no. The first yes makes the id and sets when the first report is due; a no ends
 * reporting at once (nothing more is sent or retried) and keeps the id, so that a later yes is the same
 * installation, not a second one. Saying the same again changes nothing. Both are audited, without the id.
 */
export async function setVersionReportChoiceUseCase(
  input: { enabled: unknown; userId: string },
  ports: VersionReportPorts,
): Promise<VersionReportOverview> {
  if (ports.managed) throw new ApplicationError("managed_by_control_plane", 403);
  const enabled = parseVersionReportChoice(input.enabled);
  const state = await ports.reports.find();
  if (state?.enabled === enabled && (!enabled || (state.instanceId && state.nextSendAt))) {
    return overviewOf(state, ports);
  }
  const now = ports.clock.now();
  await ports.reports.saveChoice({
    enabled,
    decidedAt: now,
    instanceId: enabled && !state?.instanceId ? newInstanceId(ports) : null,
    nextSendAt: enabled ? firstVersionReportAt(new Date(now), ports.random(), state?.lastSentAt ?? null) : null,
  });
  await audit(ports, input.userId, enabled ? "system.version_report.enable" : "system.version_report.disable");
  return versionReportOverviewUseCase(ports);
}

/**
 * Replaces the id with a new random one: from then on the receiver sees another installation, and the old id's
 * record there ends when its keeping time is over. Only where an id exists (after a first yes).
 */
export async function renewVersionReportIdUseCase(
  input: { userId: string },
  ports: VersionReportPorts,
): Promise<VersionReportOverview> {
  if (ports.managed) throw new ApplicationError("managed_by_control_plane", 403);
  const state = await ports.reports.find();
  if (!state?.instanceId) throw new ApplicationError("version_report_never_enabled", 409);
  await ports.reports.replaceInstanceId(newInstanceId(ports), ports.clock.now());
  await audit(ports, input.userId, "system.version_report.renew_id");
  return versionReportOverviewUseCase(ports);
}

function audit(ports: VersionReportPorts, userId: string, action: string) {
  return ports.audit.record({
    workspaceId: null,
    actorUserId: userId,
    actorType: "user",
    source: "ui",
    operationId: ports.ids.operationId(),
    action,
    targetType: "version_report",
    targetId: null,
    outcome: "success",
  });
}
