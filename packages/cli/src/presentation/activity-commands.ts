import {
  activityKindList,
  activityStatus,
  discardActivity,
  flushActivity,
  hooksSettings,
  previewActivity,
  removeActivity,
  runActivityHook,
  setActivityEnabled,
  setupActivity,
} from "../application/activity.ts";
import type { ActivityPayload } from "../application/activity-state.ts";
import { storageLabels } from "../application/profiles.ts";
import { redact } from "../application/redact.ts";
import type { Command } from "./command.ts";
import { stringOption } from "./server.ts";
import { plain } from "./table.ts";

/**
 * `projectflare activity ...`: sharing Claude Code sessions as AI Activity (docs/ai-activity-client.md). Apart from the
 * other commands: its own settings and recording token, never a profile's.
 */

const setupCommand: Command = {
  name: "activity setup",
  summary: "Save the instance, project and recording token for AI Activity (stays off)",
  options: {
    url: { type: "string", valueName: "origin", description: "The instance, https://host[:port]" },
    project: { type: "string", valueName: "id", description: "The project to report to" },
    "token-stdin": { type: "boolean", description: "Read the recording token from stdin instead of a hidden prompt" },
    "insecure-storage": {
      type: "string",
      valueName: "file",
      description: "Keep the token in a 0600 file instead of the OS credential store",
    },
    "allow-insecure-localhost": { type: "boolean", description: "Accept http:// for localhost (local development)" },
    "no-verify": { type: "boolean", description: "Store the token without asking the server about it" },
  },
  async run(context) {
    const result = await setupActivity(context.ports, {
      url: stringOption(context, "url"),
      project: stringOption(context, "project"),
      tokenStdin: context.options["token-stdin"] === true,
      insecureStorage: stringOption(context, "insecure-storage"),
      allowInsecureLocalhost: context.options["allow-insecure-localhost"] === true,
      interactive: context.interactive,
      verify: context.options["no-verify"] !== true,
      signal: context.signal,
    });
    if (result.warning && !context.json) context.ports.io.stderr(`projectflare: warning: ${redact(result.warning)}\n`);
    const lines = [
      `Saved the recording token for ${result.origin} in ${storageLabels[result.storage]}; project ${plain(result.projectId)}.`,
      result.verification === "verified" ? "The server knows it as a recording token." : "The token was not checked.",
      result.enabled
        ? "AI Activity stays on."
        : "AI Activity is off: add the hooks ('projectflare activity hooks'), then run 'projectflare activity on'.",
    ];
    return { data: result, text: lines.join("\n") };
  },
};

const onCommand: Command = {
  name: "activity on",
  summary: "Start reporting Claude Code sessions to the project",
  options: {
    "auto-send": {
      type: "boolean",
      description: "Send each summary at once, instead of after 'activity preview' and 'activity flush'",
    },
  },
  async run(context) {
    const settings = await setActivityEnabled(context.ports, {
      enabled: true,
      autoSend: context.options["auto-send"] === true,
    });
    return {
      data: settings,
      text: [
        `AI Activity is on for project ${plain(settings.projectId)} at ${settings.origin}.`,
        settings.autoSend
          ? "Summaries are sent as soon as a stretch of work closes."
          : "States are sent as they change; summaries wait for 'projectflare activity preview' and 'flush'.",
      ].join("\n"),
    };
  },
};

const offCommand: Command = {
  name: "activity off",
  summary: "Stop reporting, and discard what was not sent",
  async run(context) {
    const settings = await setActivityEnabled(context.ports, { enabled: false });
    return {
      data: settings,
      text: "AI Activity is off. Nothing more is collected or sent; what was not sent was discarded.",
    };
  },
};

const removeCommand: Command = {
  name: "activity remove",
  summary: "Delete AI Activity's token, settings and record from this machine",
  async run(context) {
    const result = await removeActivity(context.ports, context.signal);
    return {
      data: result,
      text: [
        result.removed ? "Removed AI Activity from this machine." : "AI Activity was not set up here.",
        "Remove the hooks from ~/.claude/settings.json, and revoke the token in the web UI (Account → API tokens).",
      ].join("\n"),
    };
  },
};

const statusCommand: Command = {
  name: "activity status",
  summary: "Show whether AI Activity is on, where it reports and what waits",
  options: { check: { type: "boolean", description: "Also ask the server whether the token is a recording token" } },
  async run(context) {
    const status = await activityStatus(context.ports, {
      check: context.options.check === true,
      signal: context.signal,
    });
    if (!status.configured) {
      return { data: status, text: "AI Activity is not set up. See 'projectflare help activity setup'." };
    }
    const last = status.last
      ? `${status.last.outcome}${status.last.code ? ` (${plain(status.last.code)})` : ""} at ${status.last.at}`
      : "none yet";
    const lines = [
      `AI Activity: ${status.enabled ? "on" : "off"}${status.enabled ? (status.autoSend ? ", summaries sent at once" : ", summaries after flush") : ""}`,
      `Instance: ${status.origin}`,
      `Project: ${plain(status.projectId ?? "")}`,
      `Recording token: ${status.credential}`,
      `Sessions: ${status.sessions}; summaries waiting: ${status.waiting}; reports queued: ${status.queued}`,
      `Last report: ${last}`,
      ...(status.check
        ? [status.check.ok ? "Server: the token is a recording token." : `Server: ${plain(status.check.code ?? "")}`]
        : []),
    ];
    return { data: status, text: lines.join("\n") };
  },
};

function activityLines(activity: ActivityPayload): string[] {
  return [
    `  ${plain(activity.title)}  [${activity.kind}] ${activity.startedAt} – ${activity.endedAt}`,
    ...activity.summary.split("\n").map((line) => `    ${plain(line)}`),
    ...(activity.outcome ? [`    Outcome: ${plain(activity.outcome)}`] : []),
  ];
}

const previewCommand: Command = {
  name: "activity preview",
  summary: "Show the summaries that 'activity flush' would send, exactly",
  async run(context) {
    const preview = await previewActivity(context.ports);
    const lines = [
      `To project ${plain(preview.projectId)}:`,
      ...(preview.waiting.length ? ["Waiting:", ...preview.waiting.flatMap(activityLines)] : ["Waiting: none"]),
      ...(preview.draft ? ["Open (sent with 'flush --title ...'):", ...activityLines(preview.draft)] : []),
      `Reports queued: ${preview.queued}`,
      "Nothing else leaves this machine: no prompt, conversation, command, file, diff or path.",
    ];
    return { data: preview, text: lines.join("\n") };
  },
};

const flushCommand: Command = {
  name: "activity flush",
  summary: "Send the waiting summaries and queued reports now",
  options: {
    title: { type: "string", valueName: "text", description: "Name the open stretch of work (or the latest summary)" },
    summary: { type: "string", valueName: "text", description: "Its summary (with --title)" },
    outcome: { type: "string", valueName: "text", description: "Its outcome (with --title)" },
    kind: { type: "string", valueName: "kind", description: `Its kind: ${activityKindList} (with --title)` },
  },
  async run(context) {
    const result = await flushActivity(context.ports, {
      title: stringOption(context, "title"),
      summary: stringOption(context, "summary"),
      outcome: stringOption(context, "outcome"),
      kind: stringOption(context, "kind"),
      signal: context.signal,
    });
    const lines = [
      `Sent ${result.sent} report(s)${result.refused ? `; ${result.refused} refused by the server` : ""}.`,
      ...(result.last?.outcome === "refused" ? [`Last refusal: ${plain(result.last.code ?? "")}`] : []),
      ...(result.remaining ? [`${result.remaining} report(s) wait for the next try.`] : []),
    ];
    return { data: result, text: lines.join("\n") };
  },
};

const discardCommand: Command = {
  name: "activity discard",
  summary: "Drop the summaries waiting to be sent, without sending them",
  async run(context) {
    const result = await discardActivity(context.ports);
    return { data: result, text: `Discarded ${result.discarded} waiting summary(ies) and the open stretches.` };
  },
};

const hooksCommand: Command = {
  name: "activity hooks",
  summary: "Print the hooks to add to ~/.claude/settings.json",
  options: {
    command: {
      type: "string",
      valueName: "command",
      description: "How Claude Code runs the hook (default: projectflare activity hook)",
    },
  },
  run(context) {
    const settings = hooksSettings(stringOption(context, "command") ?? "projectflare activity hook");
    return { data: settings, text: JSON.stringify(settings, null, 2) };
  },
};

const hookCommand: Command = {
  name: "activity hook",
  summary: "Read one Claude Code hook event on stdin (run by Claude Code; prints nothing, never fails)",
  async run(context) {
    await runActivityHook(context.ports, context.signal);
    return { data: null, text: "" };
  },
};

export const activityCommands: readonly Command[] = [
  setupCommand,
  onCommand,
  offCommand,
  statusCommand,
  previewCommand,
  flushCommand,
  discardCommand,
  hooksCommand,
  hookCommand,
  removeCommand,
];
