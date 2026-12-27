import { defaultInstanceSettings } from "../../packages/core/src/domain/instance";
import type { LimitPorts } from "../../packages/core/src/ports/instance";

/** An instance without limits and with nothing in it, for use cases tested without a database. */
export const noLimits: LimitPorts = {
  settings: { read: async () => defaultInstanceSettings },
  usage: {
    countProjects: async () => 0,
    countMembers: async () => 0,
    storageBytes: async () => 0,
    countOwnedWorkspaces: async () => 0,
  },
};
