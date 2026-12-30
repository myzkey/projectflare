/**
 * PoC for issue #223: turns a Claude Code hook's stdin into the few non-sensitive facts that AI Activity may keep.
 *
 * An allowlist, not a denylist. A hook's input also holds the prompt, tool inputs and outputs, the last assistant
 * message, the working directory and the transcript path. None of them is copied, not even shortened. Lengths are
 * kept where they say how much work happened without saying what it was.
 */

/** Built-in tools whose bare name says only the kind of work (read, edit, run…). Others are counted as `other`. */
const BUILT_IN_TOOLS = new Set([
  "Bash",
  "Edit",
  "Glob",
  "Grep",
  "MultiEdit",
  "NotebookEdit",
  "Read",
  "Task",
  "Agent",
  "TodoWrite",
  "WebFetch",
  "WebSearch",
  "Write",
]);

const SESSION_START_SOURCES = new Set(["startup", "resume", "clear", "compact", "fork"]);
const SESSION_END_REASONS = new Set(["clear", "resume", "logout", "prompt_input_exit", "other"]);
const NOTIFICATION_TYPES = new Set(["permission_prompt", "idle_prompt", "elicitation_dialog", "agent_needs_input"]);
const STOP_FAILURE_ERRORS = new Set([
  "rate_limit",
  "authentication_failed",
  "billing_error",
  "server_error",
  "max_output_tokens",
  "unknown",
]);
const INTERRUPT_SOURCES = new Set(["user", "session", "system"]);

/** The hook events the PoC records. Others are dropped whole. */
export const RECORDED_EVENTS = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "Notification",
  "Stop",
  "StopFailure",
  "Interrupt",
  "PreCompact",
  "SubagentStart",
  "SubagentStop",
  "SessionEnd",
] as const;
type RecordedEvent = (typeof RECORDED_EVENTS)[number];
const RECORDED = new Set<string>(RECORDED_EVENTS);

export type ActivityEvent = {
  event: RecordedEvent;
  /** Claude Code's own session id: an opaque UUID, kept to tie events and resumed sessions together. */
  client_session_id: string;
  /** When the hook ran (the client's clock). */
  at: string;
  /** Inside a subagent. Its name is not kept: a custom agent's name can say what the work is about. */
  subagent?: true;
  /** Claude Code's own helper (compaction, prompt suggestions): a subagent with an empty agent_type, not the work. */
  internal?: true;
  source?: string;
  reason?: string;
  tool?: string;
  notification?: string;
  error?: string;
  /** How long the prompt or the final message was, in characters. */
  chars?: number;
  /** The Stop hook ran because another Stop hook asked Claude to go on. */
  continued?: true;
  /** Background tasks still running when the turn ended: Claude is not waiting for the person yet. */
  background?: number;
  /** A report the person asked Claude for (see `explicitReport`); never made from other output. */
  report?: ActivityReport;
};

const ACTIVITY_KINDS = ["implementation", "investigation", "review", "testing", "documentation", "other"] as const;
export type ActivityReport = {
  title: string;
  summary: string;
  outcome?: string;
  kind: (typeof ACTIVITY_KINDS)[number];
};

/** The fence a requested report comes in. Claude writes it only when the person asks for a report. */
const REPORT_FENCE = /```projectflare-activity\n([\s\S]*?)\n```/;
const LIMITS = { title: 120, summary: 1000, outcome: 300 } as const;

/**
 * The report in Claude's final message, if the person asked for one and it is well formed; null otherwise. Only
 * `title`, `summary`, `outcome` and `kind` are kept, each cut to its limit, so a report cannot carry anything else.
 */
export function explicitReport(message: unknown): ActivityReport | null {
  if (typeof message !== "string") return null;
  const block = REPORT_FENCE.exec(message)?.[1];
  if (!block) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(block);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { title, summary, outcome, kind } = parsed as Record<string, unknown>;
  if (typeof title !== "string" || !title.trim() || typeof summary !== "string" || !summary.trim()) return null;
  const report: ActivityReport = {
    title: title.trim().slice(0, LIMITS.title),
    summary: summary.trim().slice(0, LIMITS.summary),
    kind: ACTIVITY_KINDS.includes(kind as never) ? (kind as ActivityReport["kind"]) : "other",
  };
  if (typeof outcome === "string" && outcome.trim()) report.outcome = outcome.trim().slice(0, LIMITS.outcome);
  return report;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `value` if it is one of `allowed`, otherwise `"other"`; undefined when absent. */
function oneOf(value: unknown, allowed: Set<string>): string | undefined {
  if (typeof value !== "string") return undefined;
  return allowed.has(value) ? value : "other";
}

const length = (value: unknown) => (typeof value === "string" ? value.length : undefined);

/**
 * The facts AI Activity may keep from one hook input, or null when the event is not recorded or the input is not a
 * hook's (no event name, no session UUID).
 */
export function toActivityEvent(input: unknown, now: Date): ActivityEvent | null {
  if (typeof input !== "object" || input === null) return null;
  const hook = input as Record<string, unknown>;
  const name = hook.hook_event_name;
  const sessionId = hook.session_id;
  if (typeof name !== "string" || !RECORDED.has(name)) return null;
  if (typeof sessionId !== "string" || !UUID.test(sessionId)) return null;
  const event: ActivityEvent = { event: name as RecordedEvent, client_session_id: sessionId, at: now.toISOString() };
  if (typeof hook.agent_id === "string") {
    event.subagent = true;
    if (hook.agent_type === "") event.internal = true;
  }
  switch (event.event) {
    case "SessionStart":
      event.source = oneOf(hook.source, SESSION_START_SOURCES);
      break;
    case "SessionEnd":
      event.reason = oneOf(hook.reason, SESSION_END_REASONS);
      break;
    case "UserPromptSubmit":
      event.chars = length(hook.prompt);
      break;
    case "PreToolUse":
    case "PostToolUse":
    case "PostToolUseFailure":
      event.tool =
        typeof hook.tool_name !== "string"
          ? undefined
          : BUILT_IN_TOOLS.has(hook.tool_name)
            ? hook.tool_name
            : hook.tool_name.startsWith("mcp__")
              ? "mcp"
              : "other";
      break;
    case "Notification":
      event.notification = oneOf(hook.notification_type, NOTIFICATION_TYPES);
      break;
    case "Stop":
    case "SubagentStop":
      event.chars = length(hook.last_assistant_message);
      if (hook.stop_hook_active === true) event.continued = true;
      if (Array.isArray(hook.background_tasks) && hook.background_tasks.length)
        event.background = hook.background_tasks.length;
      if (event.event === "Stop" && !event.subagent) {
        const report = explicitReport(hook.last_assistant_message);
        if (report) event.report = report;
      }
      break;
    case "StopFailure":
      event.error = oneOf(hook.error, STOP_FAILURE_ERRORS);
      break;
    case "Interrupt":
      event.source = oneOf(hook.source, INTERRUPT_SOURCES);
      break;
    case "PreCompact":
      event.source = oneOf(hook.trigger, new Set(["manual", "auto"]));
      break;
    case "SubagentStart":
      break;
  }
  for (const key of Object.keys(event) as (keyof ActivityEvent)[]) if (event[key] === undefined) delete event[key];
  return event;
}
