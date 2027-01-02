import { ApplicationError } from "../../domain/errors";
import {
  assessRunningVersion,
  type ReleaseAssessment,
  type ReleaseMetadata,
  type ReleaseMetadataStatus,
  readReleaseMetadata,
} from "../../domain/release-metadata";
import {
  isCommitSha,
  isReleaseCheckDue,
  isReleaseCheckStale,
  isNewerRelease,
  isReleaseTag,
  type Release,
  type RunningVersion,
  type SystemDeployment,
  type SystemUpdate,
  staleUpdateError,
} from "../../domain/system-update";
import type { SystemUpdatePorts } from "../../ports/system-update";

export type SystemUpdateOverview = {
  running: RunningVersion;
  latest: Release | null;
  checkedAt: string | null;
  checkError: string | null;
  /** False when the installation switched the check off: nothing is fetched, and updating from the app is off too. */
  checkEnabled: boolean;
  /** When `latest` and `metadata` were read from GitHub. Older than `checkedAt` after a check that failed. */
  releaseCheckedAt: string | null;
  /** True when GitHub last answered more than seven days ago. */
  checkStale: boolean;
  /** Null without a release, and until the first check by a version that reads release metadata. */
  metadataStatus: ReleaseMetadataStatus | null;
  /** The official metadata of `latest`, only when valid for its tag and commit. */
  metadata: ReleaseMetadata | null;
  /** What `metadata` says about the running version: support, missing security fixes, tested direct update. */
  assessment: ReleaseAssessment;
  updateAvailable: boolean;
  /** False until the DEPLOY_HOOK_URL secret is set: updating is not possible then. */
  hookConfigured: boolean;
  active: SystemUpdate | null;
  updates: SystemUpdate[];
  deployments: SystemDeployment[];
};

/**
 * Ends the update in progress when its outcome is known here: the Worker already runs its commit (deployed), or it
 * waited or ran too long (failed, so the next one can start). Otherwise the build reports the outcome itself.
 */
async function settleActive(ports: SystemUpdatePorts): Promise<SystemUpdate | null> {
  const active = await ports.updates.findActive();
  if (!active) return null;
  const now = new Date(ports.clock.now());
  const { commitSha, build } = ports.running;
  if (commitSha === active.commit_sha || (build && active.commit_sha.startsWith(build))) {
    await ports.updates.finish(active.id, "deployed", null, now.toISOString());
    return null;
  }
  const stale = staleUpdateError(active, now);
  if (stale) {
    await ports.updates.finish(active.id, "failed", stale, now.toISOString());
    return null;
  }
  return active;
}

export async function systemUpdateOverviewUseCase(ports: SystemUpdatePorts): Promise<SystemUpdateOverview> {
  const active = await settleActive(ports);
  const check = await ports.updates.latestCheck();
  const latest = check?.release ?? null;
  return {
    running: ports.running,
    latest,
    checkedAt: check?.checkedAt ?? null,
    checkError: check?.error ?? null,
    checkEnabled: ports.checkEnabled,
    releaseCheckedAt: check?.releaseCheckedAt ?? null,
    checkStale: check ? isReleaseCheckStale(check, new Date(ports.clock.now())) : false,
    metadataStatus: check?.metadataStatus ?? null,
    metadata: check?.metadata ?? null,
    assessment: assessRunningVersion(ports.running.tag, check?.metadata ?? null),
    updateAvailable: latest ? isNewerRelease(latest, ports.running) : false,
    hookConfigured: ports.triggerBuild !== null,
    active,
    updates: await ports.updates.listRecent(10),
    deployments: await ports.updates.listDeployments(10),
  };
}

/**
 * Asks GitHub for the latest release and its metadata and stores the answer. The metadata is validated for that
 * release here; anything but a valid document is stored as its status alone. A check that fails keeps what the last
 * successful one stored.
 */
async function fetchRelease(ports: SystemUpdatePorts): Promise<Release | null> {
  if (!ports.checkEnabled) throw new ApplicationError("update_check_disabled", 409);
  const checkedAt = ports.clock.now();
  try {
    const latest = await ports.latestRelease();
    const release = latest?.release ?? null;
    if (release && (!isReleaseTag(release.tag) || !isCommitSha(release.commitSha))) {
      throw new Error(`unexpected release ${release.tag}`);
    }
    const read = latest ? readReleaseMetadata(latest.metadata, latest.release) : null;
    await ports.updates.saveCheck({
      checkedAt,
      release,
      releaseCheckedAt: checkedAt,
      metadataStatus: read?.status ?? null,
      metadata: read?.metadata ?? null,
      error: null,
    });
    return release;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const previous = await ports.updates.latestCheck();
    await ports.updates.saveCheck({
      checkedAt,
      release: previous?.release ?? null,
      releaseCheckedAt: previous?.releaseCheckedAt ?? null,
      metadataStatus: previous?.metadataStatus ?? null,
      metadata: previous?.metadata ?? null,
      error: message.slice(0, 500),
    });
    throw new ApplicationError("release_check_failed", 502, { message });
  }
}

export async function checkForSystemUpdateUseCase(
  userId: string,
  ports: SystemUpdatePorts,
): Promise<SystemUpdateOverview> {
  const release = await fetchRelease(ports).catch(async (error: unknown) => {
    await audit(ports, userId, "system.update.check", null, "failure", { error: String(error) });
    throw error;
  });
  await audit(ports, userId, "system.update.check", null, "success", { latest: release?.tag ?? null });
  return systemUpdateOverviewUseCase(ports);
}

/**
 * The check the Worker's cron makes on its own, so that a missing security fix or the end of support is shown
 * without an admin asking first. It is the same check, stored the same way, at most once a day: a check of either
 * kind, failed ones too, counts. Switched off (UPDATE_CHECK=off), nothing is asked and nothing is stored. A failure
 * is kept with the check, as always, and is not an error of the cron.
 */
export async function scheduledSystemUpdateCheckUseCase(
  ports: SystemUpdatePorts,
): Promise<"disabled" | "not_due" | "checked" | "failed"> {
  if (!ports.checkEnabled) return "disabled";
  if (!isReleaseCheckDue(await ports.updates.latestCheck(), new Date(ports.clock.now()))) return "not_due";
  try {
    await fetchRelease(ports);
    return "checked";
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "release_check_failed") return "failed";
    throw error;
  }
}

/**
 * Asks for the update to `tag`, which must be the latest release (checked again with GitHub now, so the commit is
 * the one it points to). One update runs at a time. The request is stored before the deploy hook is called: the
 * build that the hook starts reads it from the database.
 */
export async function requestSystemUpdateUseCase(
  input: { tag: unknown; userId: string },
  ports: SystemUpdatePorts,
): Promise<SystemUpdateOverview> {
  if (!isReleaseTag(input.tag)) throw new ApplicationError("invalid_release_tag", 400);
  if (!ports.triggerBuild) throw new ApplicationError("deploy_hook_not_configured", 409);
  if (await settleActive(ports)) throw new ApplicationError("update_in_progress", 409);

  const release = await fetchRelease(ports);
  if (!release) throw new ApplicationError("no_release", 409);
  if (release.tag !== input.tag) throw new ApplicationError("release_not_latest", 409, { latest: release.tag });
  if (!isNewerRelease(release, ports.running)) throw new ApplicationError("already_up_to_date", 409);

  const id = ports.ids.create();
  const now = ports.clock.now();
  const created = await ports.updates.createRequested({
    id,
    tag: release.tag,
    commitSha: release.commitSha,
    fromBuild: ports.running.build,
    userId: input.userId,
    requestedAt: now,
  });
  if (!created) throw new ApplicationError("update_in_progress", 409);
  const target = { tag: release.tag, commit: release.commitSha, from: ports.running.build };

  try {
    const { buildUuid } = await ports.triggerBuild(`update to ${release.tag}`);
    await ports.updates.setHookBuild(id, buildUuid);
  } catch (error) {
    const message = `deploy_hook_failed: ${error instanceof Error ? error.message : String(error)}`.slice(0, 500);
    await ports.updates.finish(id, "failed", message, ports.clock.now());
    await audit(ports, input.userId, "system.update.request", id, "failure", { ...target, error: message });
    throw new ApplicationError("deploy_hook_failed", 502);
  }
  await audit(ports, input.userId, "system.update.request", id, "success", target);
  return systemUpdateOverviewUseCase(ports);
}

function audit(
  ports: SystemUpdatePorts,
  userId: string,
  action: string,
  targetId: string | null,
  outcome: "success" | "failure",
  metadata: Record<string, unknown>,
) {
  return ports.audit.record({
    workspaceId: null,
    actorUserId: userId,
    actorType: "user",
    source: "ui",
    operationId: targetId ?? ports.ids.create(),
    action,
    targetType: "system_update",
    targetId,
    outcome,
    metadata,
  });
}
