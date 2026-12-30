import type { AiSession } from "@/shared/api";
import { serverTime } from "@/shared/lib";

/** A session not ended and not heard from for this long is shown as unknown: it may be working, waiting or gone. */
export const aiSessionStaleMs = 15 * 60_000;

export type AiSessionDisplayState = "active" | "idle" | "ended" | "unknown";

/**
 * What the page says of a session. The states are what its client reported, not a guarantee: a session killed
 * outright sends no end, and a long tool call sends nothing, so silence past `aiSessionStaleMs` is unknown.
 */
export function aiSessionDisplayState(session: AiSession, now: number): AiSessionDisplayState {
  if (session.state === "ended") return "ended";
  if (now - serverTime(session.last_seen_at).getTime() > aiSessionStaleMs) return "unknown";
  return session.state;
}
