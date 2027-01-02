import type { AuditLog } from "./audit";
import type { RawReleaseMetadata } from "../domain/release-metadata";
import type { Release, ReleaseCheck, RunningVersion, SystemDeployment, SystemUpdate } from "../domain/system-update";
import type { Clock } from "./clock";

export type SystemUpdateRepository = {
  latestCheck(): Promise<ReleaseCheck | null>;
  saveCheck(check: ReleaseCheck): Promise<void>;
  /** The update in progress (requested or building), if any. */
  findActive(): Promise<SystemUpdate | null>;
  /** Records a requested update, or returns null when another one is in progress. */
  createRequested(input: {
    id: string;
    tag: string;
    commitSha: string;
    fromBuild: string | null;
    userId: string;
    requestedAt: string;
  }): Promise<SystemUpdate | null>;
  setHookBuild(id: string, buildUuid: string | null): Promise<void>;
  /** Ends an update in progress; does nothing to one that already ended. */
  finish(id: string, status: "deployed" | "failed", error: string | null, finishedAt: string): Promise<void>;
  listRecent(limit: number): Promise<SystemUpdate[]>;
  listDeployments(limit: number): Promise<SystemDeployment[]>;
};

export type SystemUpdatePorts = {
  updates: SystemUpdateRepository;
  /**
   * The latest published release of the upstream repository with what its metadata asset held (not validated yet),
   * null when there is none. Throws when GitHub fails: github_rate_limited, github_unavailable, github_unreachable.
   */
  latestRelease(): Promise<{ release: Release; metadata: RawReleaseMetadata } | null>;
  /** False when the installation switched the check off (UPDATE_CHECK=off): GitHub is never asked then. */
  checkEnabled: boolean;
  /** Starts a build through the deploy hook; null when no hook is configured. Throws when the hook fails. */
  triggerBuild: ((reason: string) => Promise<{ buildUuid: string | null }>) | null;
  running: RunningVersion;
  audit: AuditLog;
  clock: Clock;
  ids: { create(): string };
};
