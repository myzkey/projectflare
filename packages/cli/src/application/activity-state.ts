/**
 * The client's own record of AI Activity (docs/ai-activity-client.md): each Claude Code session's sequence and last
 * sent state, its open stretch of work, the activities waiting for the person (preview, flush) and the reports not
 * sent yet. Kept on this machine only, under a lock, since hooks run as separate processes at once. Pure: the caller
 * reads, applies and writes it (`application/activity.ts`).
 */
import { type ActivityText, type HookEvent, type SessionState, stateAfter, textLimits } from "./activity-events.ts";

export const activityTimings = {
  /** A stretch of work closes at the first turn end after this long (or with a requested report, or at the end). */
  windowMs: 15 * 60_000,
  /** The same state is reported again after this long, at the next event. */
  heartbeatMs: 5 * 60_000,
  /** Reports not sent after this long are dropped. */
  queueMs: 24 * 60 * 60_000,
  /** Sessions not heard from for this long are forgotten. */
  sessionMs: 7 * 24 * 60 * 60_000,
} as const;

const activityCaps = { queue: 200, pending: 100 } as const;

interface Window {
  startedAt: string;
  endedAt: string;
  turns: number;
  tools: Record<string, number>;
  report: ActivityText | null;
}

interface LocalSession {
  startedAt: string;
  /** The last sequence used; the next report takes the one after. */
  sequence: number;
  state: SessionState;
  sentState: SessionState | null;
  sentAt: string | null;
  window: Window | null;
  updatedAt: string;
}

/** An activity as `projectflare.ai_activity.publish` takes it (docs/ai-activity.md "Reporting"). */
export interface ActivityPayload extends ActivityText {
  clientActivityId: string;
  startedAt: string;
  endedAt: string;
}

/** One report's arguments: the tool's report version 1. */
interface PublishArgs {
  schemaVersion: 1;
  projectId: string;
  session: { clientSessionId: string; tool: "claude_code"; state: SessionState; sequence: number; startedAt: string };
  activity?: ActivityPayload;
}

interface Outgoing {
  args: PublishArgs;
  queuedAt: string;
  attempts: number;
}

interface PendingActivity {
  sessionId: string;
  activity: ActivityPayload;
}

export interface LastResult {
  at: string;
  outcome: "sent" | "refused" | "failed";
  code?: string;
}

export interface ActivityState {
  version: 1;
  /** The project and instance the record belongs to: another one starts afresh. */
  origin: string;
  projectId: string;
  sessions: Record<string, LocalSession>;
  queue: Outgoing[];
  pending: PendingActivity[];
  last: LastResult | null;
}

export function emptyState(origin: string, projectId: string): ActivityState {
  return { version: 1, origin, projectId, sessions: {}, queue: [], pending: [], last: null };
}

/** The stored record for this instance and project, or a fresh one when it is missing, unreadable or another's. */
export function parseState(text: string | undefined, origin: string, projectId: string): ActivityState {
  if (text) {
    try {
      const parsed = JSON.parse(text) as ActivityState;
      if (
        parsed?.version === 1 &&
        parsed.origin === origin &&
        parsed.projectId === projectId &&
        typeof parsed.sessions === "object" &&
        Array.isArray(parsed.queue) &&
        Array.isArray(parsed.pending)
      ) {
        return parsed;
      }
    } catch {
      // A broken record is replaced: it holds nothing that cannot be lost.
    }
  }
  return emptyState(origin, projectId);
}

export const serializeState = (state: ActivityState) => `${JSON.stringify(state)}\n`;

/** Whole seconds: the server keeps seconds, so a retried activity compares equal. */
const seconds = (date: Date) => new Date(Math.floor(date.getTime() / 1000) * 1000).toISOString();

function countText(window: Window): ActivityText {
  const tools = Object.entries(window.tools)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([tool, count]) => `${tool} ×${count}`)
    .join(", ");
  const turns = `${window.turns} turn${window.turns === 1 ? "" : "s"}`;
  return {
    title: `Claude Code: ${turns}`.slice(0, textLimits.title),
    summary: `${turns}${tools ? `; tools: ${tools}` : ""}.`,
    outcome: null,
    kind: "other",
  };
}

/** The window as an activity, or null when it holds no work: a stretch without work makes no activity. */
function activityOf(sessionId: string, window: Window, text: ActivityText | null): ActivityPayload | null {
  const worked = window.turns > 0 || Object.keys(window.tools).length > 0;
  if (!worked && !window.report && !text) return null;
  return {
    // The start, in seconds, names the stretch: the same stretch sent again has the same id.
    clientActivityId: `${sessionId}:${Math.floor(Date.parse(window.startedAt) / 1000)}`,
    startedAt: window.startedAt,
    endedAt: window.endedAt,
    ...(text ?? window.report ?? countText(window)),
  };
}

function report(
  state: ActivityState,
  sessionId: string,
  session: LocalSession,
  now: Date,
  activity?: ActivityPayload,
): void {
  session.sequence += 1;
  session.sentState = session.state;
  session.sentAt = now.toISOString();
  state.queue.push({
    args: {
      schemaVersion: 1,
      projectId: state.projectId,
      session: {
        clientSessionId: sessionId,
        tool: "claude_code",
        state: session.state,
        sequence: session.sequence,
        startedAt: session.startedAt,
      },
      ...(activity ? { activity } : {}),
    },
    queuedAt: now.toISOString(),
    attempts: 0,
  });
}

/** Forgets old sessions and reports, and keeps the queues within their caps (the oldest go). */
function prune(state: ActivityState, now: Date): void {
  const at = now.getTime();
  for (const [id, session] of Object.entries(state.sessions)) {
    if (at - Date.parse(session.updatedAt) > activityTimings.sessionMs) delete state.sessions[id];
  }
  state.queue = state.queue.filter((entry) => at - Date.parse(entry.queuedAt) <= activityTimings.queueMs);
  state.queue = state.queue.slice(-activityCaps.queue);
  state.pending = state.pending.slice(-activityCaps.pending);
}

/**
 * Applies one hook event: the session's state, its stretch of work, and the reports it calls for. A state report
 * goes out on a change, or again after `heartbeatMs`; a closed stretch goes out with it when `autoSend`, or waits for
 * the person otherwise.
 */
export function applyHookEvent(state: ActivityState, event: HookEvent, now: Date, autoSend: boolean): void {
  const at = seconds(now);
  const session = (state.sessions[event.sessionId] ??= {
    startedAt: at,
    sequence: 0,
    state: "idle",
    sentState: null,
    sentAt: null,
    window: null,
    updatedAt: at,
  });
  session.updatedAt = at;
  const next = stateAfter(event);
  if (next) session.state = next;

  const work =
    event.event === "UserPromptSubmit" || event.event === "PostToolUse" || event.event === "PostToolUseFailure";
  if ((work && !(event.subagent && !session.window)) || event.report) {
    session.window ??= { startedAt: at, endedAt: at, turns: 0, tools: {}, report: null };
  }
  const window = session.window;
  let closed: ActivityPayload | null = null;
  if (window) {
    window.endedAt = at;
    if (event.event === "UserPromptSubmit" && !event.subagent) window.turns += 1;
    if (event.tool) window.tools[event.tool] = (window.tools[event.tool] ?? 0) + 1;
    if (event.report) window.report = event.report;
    const turnEnded = next === "idle" || next === "ended";
    const full = Date.parse(window.endedAt) - Date.parse(window.startedAt) >= activityTimings.windowMs;
    if (next === "ended" || (turnEnded && (full || window.report))) {
      closed = activityOf(event.sessionId, window, null);
      session.window = null;
    }
  }
  if (closed && !autoSend) state.pending.push({ sessionId: event.sessionId, activity: closed });
  const sendActivity = closed && autoSend ? closed : undefined;
  const changed = session.state !== session.sentState;
  const stale = session.sentAt === null || now.getTime() - Date.parse(session.sentAt) >= activityTimings.heartbeatMs;
  if (sendActivity || changed || stale) report(state, event.sessionId, session, now, sendActivity);
  prune(state, now);
}

/** The latest session's open stretch, if it holds work: what `flush --title` names, or `preview` shows as a draft. */
export function openDraft(state: ActivityState): { sessionId: string; activity: ActivityPayload } | null {
  const latest = Object.entries(state.sessions)
    .filter(([, session]) => session.window)
    .sort(([, a], [, b]) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (!latest) return null;
  const [sessionId, session] = latest;
  const activity = activityOf(sessionId, session.window!, null);
  return activity && { sessionId, activity };
}

/**
 * Hands every waiting activity to the queue, each with its session's current state. With `text`, the latest open
 * stretch is closed under it first; without an open stretch, the latest waiting activity takes it.
 */
export function flushPending(state: ActivityState, now: Date, text: ActivityText | null): number {
  if (text) {
    const draft = openDraft(state);
    if (draft) {
      state.pending.push({ sessionId: draft.sessionId, activity: { ...draft.activity, ...text } });
      state.sessions[draft.sessionId]!.window = null;
    } else {
      const last = state.pending.at(-1);
      if (!last) return 0;
      last.activity = { ...last.activity, ...text };
    }
  }
  const moving = state.pending;
  state.pending = [];
  for (const { sessionId, activity } of moving) {
    const session = state.sessions[sessionId];
    if (!session) continue;
    report(state, sessionId, session, now, activity);
  }
  return moving.length;
}
