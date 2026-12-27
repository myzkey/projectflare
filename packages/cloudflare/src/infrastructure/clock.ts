import type { Clock } from "@projectflare/core/ports/clock";

/** The real clock, wired into the use cases' ports by the composition root (tests give a fixed one instead). */
export const systemClock: Clock = { now: () => new Date().toISOString() };
