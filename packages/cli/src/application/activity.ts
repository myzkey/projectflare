/**
 * `projectflare activity`: sharing Claude Code sessions as AI Activity (docs/ai-activity-client.md). Its settings and
 * its recording token are its own, apart from the CLI's profiles: a general token never reports, and a recording
 * token never runs another command. Off until turned on; off again stops it and discards what was not sent.
 */
import { activityKinds, activityText, toHookEvent } from "./activity-events.ts";
import {
  type ActivityPayload,
  type ActivityState,
  type LastResult,
  applyHookEvent,
  flushPending,
  openDraft,
  parseState,
  serializeState,
} from "./activity-state.ts";
import { invalid, objectOf, onlyKeys, parseJson, stringOf } from "./config.ts";
import { CliError } from "./errors.ts";
import type { ActivityPorts, CliPorts, StorageKind } from "./ports.ts";
import { chooseStore } from "./profiles.ts";
import { parseOrigin, parseProjectId, parseToken } from "./values.ts";

const publishTool = "projectflare.ai_activity.publish";

export interface ActivitySettings {
  enabled: boolean;
  /** Send each closed stretch of work at once, instead of waiting for `flush` after `preview`. */
  autoSend: boolean;
  origin: string;
  projectId: string;
  storage: StorageKind;
}

/** The credential store's name for the recording token: no profile name holds a `:`, so it is never a profile's. */
const activityTokenAccount = (origin: string) => `ai-activity:${origin}`;

const storages: readonly StorageKind[] = ["keychain", "libsecret", "file"];

function parseSettings(path: string, text: string): ActivitySettings {
  const parsed = parseJson(text);
  if (typeof parsed === "symbol") throw invalid(path, "not valid JSON.");
  const root = objectOf(path, parsed, "the file");
  onlyKeys(path, root, ["version", "enabled", "autoSend", "origin", "projectId", "storage"], "the file");
  if (root.version !== 1) throw invalid(path, "version must be 1.");
  const storage = stringOf(path, root.storage, "storage") as StorageKind;
  if (!storages.includes(storage)) throw invalid(path, "storage is not a credential store.");
  return {
    enabled: root.enabled === true,
    autoSend: root.autoSend === true,
    origin: parseOrigin(stringOf(path, root.origin, "origin"), {
      allowInsecureLocalhost: true,
      code: "invalid_config",
      source: `${path}: origin`,
    }),
    projectId: parseProjectId(stringOf(path, root.projectId, "projectId"), "invalid_config", `${path}: projectId`),
    storage,
  };
}

const serializeSettings = (settings: ActivitySettings) => `${JSON.stringify({ version: 1, ...settings }, null, 2)}\n`;

function activityPorts(ports: CliPorts): ActivityPorts {
  if (!ports.activity) throw new CliError("internal", "Unexpected error: this CLI was built without AI Activity.");
  return ports.activity;
}

async function loadSettings(activity: ActivityPorts): Promise<ActivitySettings | null> {
  const text = await activity.files.readSettings();
  return text === undefined ? null : parseSettings(activity.files.settingsPath, text);
}

async function requireSettings(activity: ActivityPorts): Promise<ActivitySettings> {
  const settings = await loadSettings(activity);
  if (!settings) {
    throw new CliError(
      "invalid_config",
      "AI Activity is not set up. Run 'projectflare activity setup --url <origin> --project <projectId>'.",
    );
  }
  return settings;
}

async function readToken(ports: CliPorts, settings: ActivitySettings, signal: AbortSignal) {
  return ports.secrets.of(settings.storage).get(activityTokenAccount(settings.origin), signal);
}

/** The record, changed under the lock; `change` returns what to give back. */
function changeState<T>(
  activity: ActivityPorts,
  settings: ActivitySettings,
  change: (state: ActivityState) => T,
  waitMs = 5000,
): Promise<T> {
  return activity.files.withState(async (text) => {
    const state = parseState(text, settings.origin, settings.projectId);
    const result = change(state);
    return { text: serializeState(state), result };
  }, waitMs);
}

const discardState = (activity: ActivityPorts) =>
  activity.files.withState(async () => ({ text: undefined, result: undefined }), 5000);

// --- setup -----------------------------------------------------------------------------------------------------

export interface ActivitySetupInput {
  url?: string;
  project?: string;
  tokenStdin: boolean;
  insecureStorage?: string;
  allowInsecureLocalhost: boolean;
  interactive: boolean;
  verify: boolean;
  signal: AbortSignal;
}

export interface ActivitySetupResult {
  origin: string;
  projectId: string;
  storage: StorageKind;
  enabled: boolean;
  verification: "verified" | "skipped" | "unverified";
  warning: string | null;
}

/**
 * Saves the instance, the project and a recording token. The token is checked first: it must list exactly the report
 * tool, which only a recording token does, so a general token is never kept for reporting. A token the server
 * refuses is not kept; one it could not be asked about is kept with a warning. Changing the instance or the project
 * starts afresh, off: sessions reported to the old project are not carried over.
 */
export async function setupActivity(ports: CliPorts, input: ActivitySetupInput): Promise<ActivitySetupResult> {
  const activity = activityPorts(ports);
  const { signal } = input;
  const existing = await loadSettings(activity).catch(() => null);
  const origin =
    input.url !== undefined
      ? parseOrigin(input.url, {
          allowInsecureLocalhost: input.allowInsecureLocalhost,
          code: "invalid_argument",
          source: "--url",
        })
      : existing?.origin;
  if (!origin) throw new CliError("missing_argument", "Pass the instance's address with --url <origin>.");
  const projectId =
    input.project !== undefined ? parseProjectId(input.project, "invalid_argument", "--project") : existing?.projectId;
  if (!projectId) throw new CliError("missing_argument", "Pass the project to report to with --project <projectId>.");
  const store = await chooseStore(ports, input.insecureStorage, signal);

  let tokenText: string;
  if (input.tokenStdin) tokenText = await ports.input.readStdin(signal);
  else if (input.interactive) {
    tokenText = await ports.input.prompt("Recording token (purpose AI Activity, input hidden): ", {
      hidden: true,
      signal,
    });
  } else {
    throw new CliError(
      "missing_argument",
      "Give the recording token on stdin with --token-stdin. A token is never accepted as an argument.",
    );
  }
  const token = parseToken(tokenText, input.tokenStdin ? "stdin" : "token");

  let verification: ActivitySetupResult["verification"] = "skipped";
  let warning: string | null = null;
  if (input.verify) {
    const answer = await activity.transport.call(
      { origin, token, method: "tools/list", params: {} },
      { signal, timeoutMs: 15_000 },
    );
    if (answer.ok) {
      const tools = toolNames(answer.data);
      if (tools.length !== 1 || tools[0] !== publishTool) {
        throw new CliError(
          "permission_denied",
          "This is not a recording token: create one with purpose AI Activity for this project (docs/ai-activity.md). " +
            "Nothing was saved.",
        );
      }
      verification = "verified";
    } else if (answer.retry) {
      verification = "unverified";
      warning = `The token was saved but not checked: the server could not be asked (${answer.code}).`;
    } else {
      throw new CliError("unauthenticated", `The server refused the token (${answer.code}). Nothing was saved.`);
    }
  }

  await store.set(activityTokenAccount(origin), token, signal);
  if (existing && (existing.storage !== store.kind || existing.origin !== origin)) {
    await ports.secrets.of(existing.storage).delete(activityTokenAccount(existing.origin), signal);
  }
  const same = existing?.origin === origin && existing.projectId === projectId;
  if (!same) await discardState(activity);
  const settings: ActivitySettings = {
    enabled: same ? existing.enabled : false,
    autoSend: same ? existing.autoSend : false,
    origin,
    projectId,
    storage: store.kind,
  };
  await activity.files.writeSettings(serializeSettings(settings));
  return { origin, projectId, storage: store.kind, enabled: settings.enabled, verification, warning };
}

function toolNames(data: unknown): string[] {
  const tools = (data as { tools?: unknown } | null)?.tools;
  return Array.isArray(tools) ? tools.map((tool) => String((tool as { name?: unknown })?.name)) : [];
}

// --- on, off, remove -------------------------------------------------------------------------------------------

/** Turns reporting on (each closed stretch sent at once with `autoSend`), or off: off discards what was not sent. */
export async function setActivityEnabled(
  ports: CliPorts,
  input: { enabled: boolean; autoSend?: boolean },
): Promise<ActivitySettings> {
  const activity = activityPorts(ports);
  const settings = await requireSettings(activity);
  const next: ActivitySettings = {
    ...settings,
    enabled: input.enabled,
    autoSend: input.enabled ? input.autoSend === true : settings.autoSend,
  };
  await activity.files.writeSettings(serializeSettings(next));
  if (!input.enabled) await discardState(activity);
  return next;
}

/** Forgets AI Activity on this machine: the token, the settings and the record. The server keeps what it has. */
export async function removeActivity(ports: CliPorts, signal: AbortSignal): Promise<{ removed: boolean }> {
  const activity = activityPorts(ports);
  const settings = await loadSettings(activity).catch(() => null);
  if (settings) await ports.secrets.of(settings.storage).delete(activityTokenAccount(settings.origin), signal);
  await discardState(activity);
  await activity.files.removeSettings();
  return { removed: settings !== null };
}

// --- status and preview ----------------------------------------------------------------------------------------

export interface ActivityStatus {
  configured: boolean;
  enabled: boolean;
  autoSend: boolean;
  origin: string | null;
  projectId: string | null;
  credential: "stored" | "missing" | null;
  sessions: number;
  waiting: number;
  queued: number;
  last: LastResult | null;
  check: { ok: boolean; code: string | null } | null;
}

export async function activityStatus(
  ports: CliPorts,
  input: { check: boolean; signal: AbortSignal },
): Promise<ActivityStatus> {
  const activity = activityPorts(ports);
  const settings = await loadSettings(activity);
  if (!settings) {
    return {
      configured: false,
      enabled: false,
      autoSend: false,
      origin: null,
      projectId: null,
      credential: null,
      sessions: 0,
      waiting: 0,
      queued: 0,
      last: null,
      check: null,
    };
  }
  const token = await readToken(ports, settings, input.signal);
  const state = await changeState(activity, settings, (current) => current);
  let check: ActivityStatus["check"] = null;
  if (input.check) {
    if (!token) check = { ok: false, code: "not_logged_in" };
    else {
      const answer = await activity.transport.call(
        { origin: settings.origin, token, method: "tools/list", params: {} },
        { signal: input.signal, timeoutMs: 15_000 },
      );
      check = answer.ok
        ? toolNames(answer.data).includes(publishTool)
          ? { ok: true, code: null }
          : { ok: false, code: "not_a_recording_token" }
        : { ok: false, code: answer.code };
    }
  }
  return {
    configured: true,
    enabled: settings.enabled,
    autoSend: settings.autoSend,
    origin: settings.origin,
    projectId: settings.projectId,
    credential: token ? "stored" : "missing",
    sessions: Object.keys(state.sessions).length,
    waiting: state.pending.length,
    queued: state.queue.length,
    last: state.last,
    check,
  };
}

export interface ActivityPreview {
  projectId: string;
  /** Activities waiting for `flush`, exactly as they will be sent. */
  waiting: ActivityPayload[];
  /** The latest open stretch of work, as it stands: what `flush --title` would send. */
  draft: ActivityPayload | null;
  /** Reports already queued: state changes, or activities that failed to send. */
  queued: number;
}

export async function previewActivity(ports: CliPorts): Promise<ActivityPreview> {
  const activity = activityPorts(ports);
  const settings = await requireSettings(activity);
  return changeState(activity, settings, (state) => ({
    projectId: settings.projectId,
    waiting: state.pending.map((item) => item.activity),
    draft: openDraft(state)?.activity ?? null,
    queued: state.queue.length,
  }));
}

/** Drops the activities waiting for `flush`, and the open stretches: nothing of them is sent. */
export async function discardActivity(ports: CliPorts): Promise<{ discarded: number }> {
  const activity = activityPorts(ports);
  const settings = await requireSettings(activity);
  return changeState(activity, settings, (state) => {
    const discarded = state.pending.length;
    state.pending = [];
    for (const session of Object.values(state.sessions)) session.window = null;
    return { discarded };
  });
}

// --- sending ---------------------------------------------------------------------------------------------------

export interface SendResult {
  sent: number;
  refused: number;
  remaining: number;
  last: LastResult | null;
}

const keyOf = (args: { session: { clientSessionId: string; sequence: number } }) =>
  `${args.session.clientSessionId}#${args.session.sequence}`;

/**
 * Sends the queued reports, oldest first, each as it was queued (the same ids and sequence, so a retry stores
 * nothing twice). A refusal (400, 403, 404, 409, 410, 413) drops the report: sending it again cannot help. A failure that
 * may pass (the network, a timeout, 429, 5xx) keeps it and stops: the rest waits for the next event or `flush`.
 */
async function sendQueue(
  ports: CliPorts,
  settings: ActivitySettings,
  token: string,
  options: { signal: AbortSignal; timeoutMs: number; max: number },
): Promise<SendResult> {
  const activity = activityPorts(ports);
  const queued = await changeState(activity, settings, (state) => state.queue.slice(0, options.max));
  const done = new Set<string>();
  const tried = new Set<string>();
  let last: LastResult | null = null;
  let refused = 0;
  for (const entry of queued) {
    const answer = await activity.transport.call(
      {
        origin: settings.origin,
        token,
        method: "tools/call",
        params: { name: publishTool, arguments: entry.args },
      },
      options,
    );
    const at = activity.now().toISOString();
    tried.add(keyOf(entry.args));
    if (answer.ok) {
      done.add(keyOf(entry.args));
      last = { at, outcome: "sent" };
    } else if (!answer.retry) {
      done.add(keyOf(entry.args));
      refused += 1;
      last = { at, outcome: "refused", code: answer.code };
    } else {
      last = { at, outcome: "failed", code: answer.code };
      break;
    }
  }
  return changeState(activity, settings, (state) => {
    state.queue = state.queue.filter((entry) => !done.has(keyOf(entry.args)));
    for (const entry of state.queue) if (tried.has(keyOf(entry.args))) entry.attempts += 1;
    if (last) state.last = last;
    return { sent: done.size - refused, refused, remaining: state.queue.length, last };
  });
}

/**
 * The hook (`projectflare activity hook`): one Claude Code event on stdin. It never fails and prints nothing, so
 * Claude Code goes on whatever happens: off, not set up, an input it does not know, a busy lock or an unreachable
 * server end it silently. Reports that could not be sent wait for the next event.
 */
export async function runActivityHook(ports: CliPorts, signal: AbortSignal): Promise<void> {
  try {
    const activity = ports.activity;
    if (!activity) return;
    const settings = await loadSettings(activity);
    if (!settings?.enabled) return;
    const raw = await ports.input.readStdin(signal);
    const parsed = parseJson(raw.slice(0, 2_000_000));
    const event = typeof parsed === "symbol" ? null : toHookEvent(parsed);
    if (!event) return;
    const token = await readToken(ports, settings, signal);
    if (!token) return;
    await changeState(
      activity,
      settings,
      (state) => applyHookEvent(state, event, activity.now(), settings.autoSend),
      3000,
    );
    // SessionEnd hooks share a short budget (docs/ai-activity-claude-code-poc.md); the others run in the background.
    const timeoutMs = event.event === "SessionEnd" ? 1000 : 3000;
    await sendQueue(ports, settings, token, { signal, timeoutMs, max: 20 });
  } catch {
    // Nothing reaches Claude Code: the person's work matters more than a report.
  }
}

export interface FlushInput {
  title?: string;
  summary?: string;
  outcome?: string;
  kind?: string;
  signal: AbortSignal;
}

/**
 * Sends what waits: the activities shown by `preview`, then every queued report. `--title` (with `--summary`,
 * `--outcome`, `--kind`) names the latest open stretch, or the latest waiting activity, before it goes.
 */
export async function flushActivity(ports: CliPorts, input: FlushInput): Promise<SendResult & { moved: number }> {
  const activity = activityPorts(ports);
  const settings = await requireSettings(activity);
  if (!settings.enabled) {
    throw new CliError("invalid_config", "AI Activity is off. Turn it on with 'projectflare activity on'.");
  }
  const token = await readToken(ports, settings, input.signal);
  if (!token) {
    throw new CliError("not_logged_in", "No recording token is stored. Run 'projectflare activity setup' again.");
  }
  let text = null;
  if (input.title !== undefined) {
    text = activityText({ title: input.title, summary: input.summary, outcome: input.outcome, kind: input.kind });
    if (!text) throw new CliError("invalid_argument", "--title: give a title of at least one visible character.");
    if (input.kind !== undefined && text.kind !== input.kind) {
      throw new CliError("invalid_argument", `--kind: one of ${activityKindList}.`);
    }
  } else if (input.summary !== undefined || input.outcome !== undefined || input.kind !== undefined) {
    throw new CliError("missing_argument", "--summary, --outcome and --kind go with --title.");
  }
  const moved = await changeState(activity, settings, (state) => flushPending(state, activity.now(), text));
  const result = await sendQueue(ports, settings, token, { signal: input.signal, timeoutMs: 15_000, max: 1000 });
  if (result.last?.outcome === "failed" && result.sent === 0 && result.refused === 0) {
    throw new CliError(
      result.last.code === "timeout" ? "timeout" : "network_error",
      `Nothing was sent (${result.last.code}); ${result.remaining} report(s) wait for the next try.`,
    );
  }
  return { ...result, moved };
}

export const activityKindList = activityKinds.join(", ");

/** The hooks to add to the user's Claude Code settings (`~/.claude/settings.json`), all running `command`. */
export function hooksSettings(command: string) {
  const background = [{ hooks: [{ type: "command", command, async: true }] }];
  return {
    hooks: {
      SessionStart: background,
      UserPromptSubmit: background,
      PostToolUse: background,
      PostToolUseFailure: background,
      Notification: background,
      Stop: background,
      StopFailure: background,
      Interrupt: background,
      // Not in the background: Claude Code may exit before a background hook ends. Short: 1 second to send.
      SessionEnd: [{ hooks: [{ type: "command", command, timeout: 3 }] }],
    },
  };
}
