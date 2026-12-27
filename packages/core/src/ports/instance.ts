import type { InstanceSettings } from "../domain/instance";

export type InstanceSettingsRepository = {
  /** The settings now (an adapter may keep them a few seconds); without any, `defaultInstanceSettings`. */
  read(): Promise<InstanceSettings>;
  /** The settings as stored, never a kept copy: what a change starts from. */
  readFresh(): Promise<InstanceSettings>;
  /** Stores the whole settings (503 `database_required` where nothing can be stored). */
  save(settings: InstanceSettings): Promise<void>;
};

/** What the instance holds, counted for its limits (docs/limits.md). Without a database, all 0. */
export type UsagePort = {
  /** Projects in the instance. */
  countProjects(): Promise<number>;
  /** People who belong to at least one organization. */
  countMembers(): Promise<number>;
  /** All attachments together, in bytes. */
  storageBytes(): Promise<number>;
  /** The organizations the person is owner of. */
  countOwnedWorkspaces(userId: string): Promise<number>;
};

/** What LimitPolicy reads: the instance's limits and what they count. */
export type LimitPorts = {
  settings: Pick<InstanceSettingsRepository, "read">;
  usage: UsagePort;
};

export type InstanceUseCasePorts = {
  settings: InstanceSettingsRepository;
};

/** What a read-only check reads: the instance's state (domain/instance.ts instanceAllows). */
export type InstanceStatePorts = {
  settings: Pick<InstanceSettingsRepository, "read">;
};
