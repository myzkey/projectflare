import type { Clock } from "@projectflare/core/ports/clock";

/** The real clock, wired into the use cases' ports by the composition root (tests give a fixed one instead). */
export const systemClock: Clock = { now: () => new Date().toISOString() };

/** New ids as the use cases' ports make them: random UUIDs (a port that prefixes its ids has its own). */
export const uuidIds = { create: () => crypto.randomUUID() as string };
