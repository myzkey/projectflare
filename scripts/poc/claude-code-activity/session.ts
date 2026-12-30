/**
 * PoC for issue #223: what a session's recorded hook events say about its state, and the activity drafts that can be
 * made from them without calling a model.
 */
import type { ActivityEvent } from "./sanitize.ts";

export type SessionState = "active" | "idle" | "ended";
export type SequencedEvent = ActivityEvent & { sequence: number };

/**
 * The state an event leaves the session in, or null when it says nothing about it.
 * `idle` means Claude is waiting for the person (a finished or interrupted turn, a permission prompt), not that the
 * person is away. A session that has gone silent is not idle by itself: a single long tool call is silent too.
 */
export function stateAfter(event: ActivityEvent): SessionState | null {
  switch (event.event) {
    case "SessionEnd":
      return "ended";
    case "Stop":
      if (event.subagent) return null;
      return event.background ? "active" : "idle";
    case "StopFailure":
    case "Interrupt":
      return event.subagent ? null : "idle";
    case "Notification":
      return event.notification === "idle_prompt" || event.notification === "permission_prompt" ? "idle" : null;
    case "SessionStart":
      return "idle";
    case "SubagentStop":
      return null;
    default:
      return "active";
  }
}

export type SessionSummary = {
  client_session_id: string;
  state: SessionState;
  /** The highest sequence seen; a report with a lower one is stale. */
  last_sequence: number;
  starts: Record<string, number>;
  ends: Record<string, number>;
  turns: number;
  /** Gaps between consecutive events longer than `silence`, in seconds: when a timer would have been needed. */
  silences: number[];
};

export function summarizeSession(events: SequencedEvent[], silenceMs = 5 * 60_000): SessionSummary {
  const sorted = [...events].sort((a, b) => a.sequence - b.sequence);
  const first = sorted[0];
  if (!first) throw new Error("no events");
  const summary: SessionSummary = {
    client_session_id: first.client_session_id,
    state: "idle",
    last_sequence: 0,
    starts: {},
    ends: {},
    turns: 0,
    silences: [],
  };
  let previous: number | null = null;
  for (const event of sorted) {
    const at = Date.parse(event.at);
    if (previous !== null && at - previous > silenceMs) summary.silences.push(Math.round((at - previous) / 1000));
    previous = at;
    summary.last_sequence = event.sequence;
    if (event.event === "SessionStart")
      summary.starts[event.source ?? "?"] = (summary.starts[event.source ?? "?"] ?? 0) + 1;
    if (event.event === "SessionEnd") summary.ends[event.reason ?? "?"] = (summary.ends[event.reason ?? "?"] ?? 0) + 1;
    if (event.event === "UserPromptSubmit" && !event.subagent) summary.turns += 1;
    summary.state = stateAfter(event) ?? summary.state;
  }
  return summary;
}

export type ActivityDraft = {
  client_activity_id: string;
  started_at: string;
  ended_at: string;
  turns: number;
  tools: Record<string, number>;
  failures: number;
  /** A neutral title made from counts; the person replaces it, or a client-side summary does. */
  title: string;
};

/**
 * Splits a session's main-thread events into drafts of at most `windowMs` of work, each closed at the first turn end
 * (Stop, StopFailure, Interrupt) or session end after the window is full. Turns are never split: a draft is what was
 * done between two points where Claude waited for the person.
 */
export function activityDrafts(events: SequencedEvent[], windowMs = 15 * 60_000): ActivityDraft[] {
  const drafts: ActivityDraft[] = [];
  let open: ActivityDraft | null = null;
  const sorted = [...events].sort((a, b) => a.sequence - b.sequence);
  for (const event of sorted) {
    if (event.event === "SessionStart" || event.event === "Notification") continue;
    if (!open) {
      if (event.event === "SessionEnd" || stateAfter(event) === "idle") continue;
      open = {
        client_activity_id: `${event.client_session_id}:${event.sequence}`,
        started_at: event.at,
        ended_at: event.at,
        turns: 0,
        tools: {},
        failures: 0,
        title: "",
      };
    }
    open.ended_at = event.at;
    if (event.event === "UserPromptSubmit" && !event.subagent) open.turns += 1;
    if (event.event === "PostToolUse" && event.tool) open.tools[event.tool] = (open.tools[event.tool] ?? 0) + 1;
    if (event.event === "PostToolUseFailure" || event.event === "StopFailure") open.failures += 1;
    const turnEnded = event.event === "SessionEnd" || (stateAfter(event) === "idle" && !event.subagent);
    const full = Date.parse(open.ended_at) - Date.parse(open.started_at) >= windowMs;
    if (turnEnded && (full || event.event === "SessionEnd")) {
      drafts.push(close(open));
      open = null;
    }
  }
  if (open) drafts.push(close(open));
  return drafts;
}

function close(draft: ActivityDraft): ActivityDraft {
  const tools = Object.entries(draft.tools)
    .sort(([, a], [, b]) => b - a)
    .map(([tool, count]) => `${tool} ×${count}`)
    .join(", ");
  return { ...draft, title: `${draft.turns} turn(s)${tools ? `: ${tools}` : ""}` };
}
