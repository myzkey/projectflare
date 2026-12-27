import { type CountedInstanceLimit, instanceLimitReached } from "../../domain/instance";
import { writeWithinLimit } from "../../domain/limit-policy";
import { maxOwnedWorkspaces, workspaceLimitReached } from "../../domain/project";
import type { LimitPorts, UsagePort } from "../../ports/instance";

/** A write a limit counts, and how to take it back if concurrent writes passed the limit together. */
export type CountedWrite<T> = { write(): Promise<T>; undo(): Promise<void> };

const usageOf = (usage: UsagePort, limit: CountedInstanceLimit) =>
  limit === "maxProjects"
    ? usage.countProjects()
    : limit === "maxMembers"
      ? usage.countMembers()
      : usage.storageBytes();

/**
 * The limits a use case checks before it writes (docs/limits.md): the instance's (set by its operator) and the
 * fixed ones on what one person may own. Each counted write is checked before, counted again after and undone if
 * over (writeWithinLimit), so the decision is the core's whatever the database.
 */
export function limitPolicy(ports: LimitPorts) {
  return {
    /** Within the instance's limit on projects, members or storage: `adds` is what the write adds to its count. */
    async withinInstanceLimit<T>(limit: CountedInstanceLimit, adds: number, change: CountedWrite<T>): Promise<T> {
      const max = (await ports.settings.read()).limits[limit];
      return writeWithinLimit({
        max,
        adds,
        count: () => usageOf(ports.usage, limit),
        refuse: (reached) => instanceLimitReached(limit, reached),
        ...change,
      });
    },
    /** Refuses one attachment larger than the instance takes (its limit, if set). */
    async checkAttachmentSize(byteSize: number): Promise<void> {
      const largest = (await ports.settings.read()).limits.maxAttachmentBytes;
      if (largest !== undefined && byteSize > largest) throw instanceLimitReached("maxAttachmentBytes", largest);
    },
    /** A new organization owned by the person, within `maxOwnedWorkspaces` (however they became owner of the others). */
    withinOwnedWorkspaces<T>(ownerUserId: string, change: CountedWrite<T>): Promise<T> {
      return writeWithinLimit({
        max: maxOwnedWorkspaces,
        adds: 1,
        count: () => ports.usage.countOwnedWorkspaces(ownerUserId),
        refuse: () => workspaceLimitReached(),
        ...change,
      });
    },
  };
}
