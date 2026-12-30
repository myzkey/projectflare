/**
 * What AI Activity takes from a Claude Code hook (docs/ai-activity-client.md): an allowlist. A hook's input also holds
 * the prompt, tool inputs and outputs, the last assistant message, the working directory and the transcript path;
 * none of them is kept, not even shortened. The one exception is a report the person asked Claude for, a fenced
 * `projectflare-activity` block in the final message, of which only four fields are kept, and scrubbed.
 *
 * Findings this follows: docs/ai-activity-claude-code-poc.md (#223).
 */
import { redact } from "./redact.ts";

export type HookEventName =
  | "SessionStart"
  | "UserPromptSubmit"
  | "PostToolUse"
  | "PostToolUseFailure"
  | "Notification"
  | "Stop"
  | "StopFailure"
  | "Interrupt"
  | "SessionEnd";

/** The hooks the client registers (`projectflare activity hooks`); any other event is ignored. */
export const hookEvents: readonly HookEventName[] = [
  "SessionStart",
  "UserPromptSubmit",
  "PostToolUse",
  "PostToolUseFailure",
  "Notification",
  "Stop",
  "StopFailure",
  "Interrupt",
  "SessionEnd",
];

/** Built-in tools whose bare name says only the kind of work. Others count as `mcp` or `other`. */
const builtInTools = new Set([
  "Agent",
  "Bash",
  "Edit",
  "Glob",
  "Grep",
  "MultiEdit",
  "NotebookEdit",
  "Read",
  "Task",
  "TodoWrite",
  "WebFetch",
  "WebSearch",
  "Write",
]);

export const activityKinds = [
  "implementation",
  "investigation",
  "review",
  "testing",
  "documentation",
  "other",
] as const;
type ActivityKind = (typeof activityKinds)[number];

/** A summary of work, as it will be sent: one-line title, summary, optional outcome, kind. */
export interface ActivityText {
  title: string;
  summary: string;
  outcome: string | null;
  kind: ActivityKind;
}

export interface HookEvent {
  event: HookEventName;
  /** Claude Code's session id: an opaque UUID, the session's client id on the server. */
  sessionId: string;
  /** Inside a subagent; Claude Code's own helpers (an empty agent_type) are subagents too. */
  subagent: boolean;
  /** The tool's kind: a built-in name, `mcp` or `other`. */
  tool?: string;
  notification?: string;
  /** Background tasks still running when the turn ended: Claude is not waiting for the person yet. */
  background?: boolean;
  /** A report the person asked Claude for, scrubbed. */
  report?: ActivityText;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const names = new Set<string>(hookEvents);

/** The facts kept from one hook input; null for an event not registered or an input that is not a hook's. */
export function toHookEvent(input: unknown): HookEvent | null {
  if (typeof input !== "object" || input === null) return null;
  const hook = input as Record<string, unknown>;
  const name = hook.hook_event_name;
  const sessionId = hook.session_id;
  if (typeof name !== "string" || !names.has(name)) return null;
  if (typeof sessionId !== "string" || !uuid.test(sessionId)) return null;
  const event: HookEvent = { event: name as HookEventName, sessionId, subagent: typeof hook.agent_id === "string" };
  if ((name === "PostToolUse" || name === "PostToolUseFailure") && typeof hook.tool_name === "string") {
    event.tool = builtInTools.has(hook.tool_name)
      ? hook.tool_name
      : hook.tool_name.startsWith("mcp__")
        ? "mcp"
        : "other";
  }
  if (name === "Notification" && typeof hook.notification_type === "string") {
    event.notification = hook.notification_type === "idle_prompt" ? "idle_prompt" : "other";
  }
  if (name === "Stop") {
    if (Array.isArray(hook.background_tasks) && hook.background_tasks.length) event.background = true;
    if (!event.subagent) {
      const report = explicitReport(hook.last_assistant_message);
      if (report) event.report = report;
    }
  }
  return event;
}

export type SessionState = "active" | "idle" | "ended";

/**
 * The state an event leaves the session in, or null when it says nothing. `idle`: Claude waits for the person (a
 * finished or interrupted turn), not that the person is away; silence is shown as such by the server.
 */
export function stateAfter(event: HookEvent): SessionState | null {
  if (event.event === "SessionEnd") return "ended";
  if (event.subagent) return null;
  switch (event.event) {
    case "Stop":
      return event.background ? "active" : "idle";
    case "StopFailure":
    case "Interrupt":
    case "SessionStart":
      return "idle";
    case "Notification":
      return event.notification === "idle_prompt" ? "idle" : null;
    default:
      return "active";
  }
}

export const textLimits = { title: 120, summary: 2000, outcome: 1000 } as const;

const scrubbers: readonly (readonly [RegExp, string])[] = [
  // Well-known credential shapes beyond ProjectFlare's own (redact.ts).
  [/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{16,}/g, "[redacted]"],
  [/\b(?:gh[pousr]|github_pat)_[A-Za-z0-9_]{16,}/g, "[redacted]"],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, "[redacted]"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "[redacted]"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[redacted]"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[redacted]"],
  // Addresses: a URL keeps only its host, an email nothing.
  [/\bhttps?:\/\/([^/\s?#]+)[^\s)]*/gi, "<$1>"],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]"],
  // Local paths: home directories, absolute paths of the usual roots, Windows drives.
  [/(?:~|\$HOME)\/[^\s'"`)]*/g, "[path]"],
  [
    /(?<![\w.<])\/(?:Users|home|root|var|tmp|private|etc|opt|srv|mnt|Volumes|workspace|workspaces)\/[^\s'"`)]*/g,
    "[path]",
  ],
  [/\b[A-Za-z]:\\[^\s'"`)]*/g, "[path]"],
];

/**
 * Removes what a summary should not carry: credentials, local paths, email addresses and the paths of URLs, with
 * control characters but line breaks. A best effort, not a guarantee: the preview is where the person checks.
 */
export function scrubText(text: string, max: number): string {
  // oxlint-disable-next-line no-control-regex -- removing control characters is the point
  const plain = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  const scrubbed = scrubbers.reduce(
    (result, [pattern, replacement]) => result.replace(pattern, replacement),
    redact(plain),
  );
  return [...scrubbed.trim()].slice(0, max).join("");
}

const oneLine = (text: string) => text.replace(/\s+/g, " ");

/** A summary the person gives or asks Claude for, scrubbed and cut to the server's limits; null without a title. */
export function activityText(input: {
  title: unknown;
  summary?: unknown;
  outcome?: unknown;
  kind?: unknown;
}): ActivityText | null {
  if (typeof input.title !== "string") return null;
  const title = scrubText(oneLine(input.title), textLimits.title);
  if (!title) return null;
  const summary = typeof input.summary === "string" ? scrubText(input.summary, textLimits.summary) : "";
  const outcome = typeof input.outcome === "string" ? scrubText(input.outcome, textLimits.outcome) : "";
  return {
    title,
    summary: summary || title,
    outcome: outcome || null,
    kind: activityKinds.includes(input.kind as ActivityKind) ? (input.kind as ActivityKind) : "other",
  };
}

const reportFence = /```projectflare-activity\n([\s\S]*?)\n```/;

/** The report in Claude's final message, if the person asked for one and it is well formed. Nothing else is read. */
export function explicitReport(message: unknown): ActivityText | null {
  if (typeof message !== "string") return null;
  const block = reportFence.exec(message)?.[1];
  if (!block) return null;
  try {
    const parsed: unknown = JSON.parse(block);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const { title, summary, outcome, kind } = parsed as Record<string, unknown>;
    return activityText({ title, summary, outcome, kind });
  } catch {
    return null;
  }
}
