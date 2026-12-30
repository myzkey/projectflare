/**
 * The Claude Code activity PoC (issue #223, docs/ai-activity-claude-code-poc.md): what it keeps from a hook's input,
 * what it never keeps, and how it reads a session's state.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { refusal } from "../scripts/poc/claude-code-activity/payload.ts";
import { explicitReport, toActivityEvent } from "../scripts/poc/claude-code-activity/sanitize.ts";
import { activityDrafts, stateAfter, summarizeSession } from "../scripts/poc/claude-code-activity/session.ts";

const SESSION = "0b6f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4";
const NOW = new Date("2026-12-30T04:00:00.000Z");
const SECRET = "sk-secret-value";

/** What every real hook input carries (as Claude Code 2.1.358 sent it), with secrets where values could hold them. */
const common = {
  session_id: SESSION,
  transcript_path: `/Users/someone/.claude/projects/acme/${SESSION}.jsonl`,
  cwd: "/Users/someone/src/acme-secret-project",
  prompt_id: "p1",
  permission_mode: "default",
  model: "claude-haiku",
  scratchpad_dir: "/private/tmp/someone",
};

describe("toActivityEvent", () => {
  it("keeps the allowlisted facts and none of the prompt, tool input or output, message, paths or model", () => {
    const inputs = [
      { ...common, hook_event_name: "SessionStart", source: "startup" },
      { ...common, hook_event_name: "UserPromptSubmit", prompt: `deploy with ${SECRET}` },
      {
        ...common,
        hook_event_name: "PostToolUse",
        tool_name: "Bash",
        tool_input: { command: `curl -H 'Authorization: ${SECRET}'` },
        tool_response: { stdout: SECRET },
        tool_use_id: "t1",
        duration_ms: 12,
      },
      {
        ...common,
        hook_event_name: "Stop",
        stop_hook_active: false,
        last_assistant_message: `Done. The key is ${SECRET}.`,
        background_tasks: [],
      },
      { ...common, hook_event_name: "SessionEnd", reason: "prompt_input_exit" },
    ];
    const events = inputs.map((input) => toActivityEvent(input, NOW));
    const text = JSON.stringify(events);
    for (const leaked of [SECRET, "acme", "/Users/", "/private/", "claude-haiku", "curl", "transcript"])
      expect(text).not.toContain(leaked);
    expect(events).toEqual([
      { event: "SessionStart", client_session_id: SESSION, at: NOW.toISOString(), source: "startup" },
      {
        event: "UserPromptSubmit",
        client_session_id: SESSION,
        at: NOW.toISOString(),
        chars: `deploy with ${SECRET}`.length,
      },
      { event: "PostToolUse", client_session_id: SESSION, at: NOW.toISOString(), tool: "Bash" },
      { event: "Stop", client_session_id: SESSION, at: NOW.toISOString(), chars: `Done. The key is ${SECRET}.`.length },
      { event: "SessionEnd", client_session_id: SESSION, at: NOW.toISOString(), reason: "prompt_input_exit" },
    ]);
  });

  it("names only built-in tools, and says no more of others than mcp or other", () => {
    const tool = (tool_name: string) =>
      toActivityEvent({ ...common, hook_event_name: "PreToolUse", tool_name, tool_input: {} }, NOW)?.tool;
    expect(tool("Edit")).toBe("Edit");
    expect(tool("mcp__acme-billing__refund")).toBe("mcp");
    expect(tool("AcmeInternalDeploy")).toBe("other");
  });

  it("turns an unexpected enum value into other, so a value it does not know is never copied", () => {
    const event = toActivityEvent({ ...common, hook_event_name: "SessionEnd", reason: `x ${SECRET}` }, NOW);
    expect(event?.reason).toBe("other");
  });

  it("marks subagents without their name, and Claude Code's own helpers as internal", () => {
    const sub = (agent_type: string) =>
      toActivityEvent(
        { ...common, hook_event_name: "SubagentStop", agent_id: "a1", agent_type, last_assistant_message: "x" },
        NOW,
      );
    expect(sub("acme-release-reviewer")).toEqual({
      event: "SubagentStop",
      client_session_id: SESSION,
      at: NOW.toISOString(),
      subagent: true,
      chars: 1,
    });
    expect(sub("")?.internal).toBe(true);
  });

  it("counts the background tasks still running when a turn ends", () => {
    const event = toActivityEvent(
      { ...common, hook_event_name: "Stop", last_assistant_message: "", background_tasks: [{}, {}] },
      NOW,
    );
    expect(event?.background).toBe(2);
  });

  it("drops events it does not record and inputs that are not a hook's", () => {
    expect(toActivityEvent({ ...common, hook_event_name: "FileChanged" }, NOW)).toBeNull();
    expect(toActivityEvent({ ...common, session_id: "../../etc", hook_event_name: "Stop" }, NOW)).toBeNull();
    expect(toActivityEvent("Stop", NOW)).toBeNull();
  });
});

describe("explicitReport", () => {
  const fence = (body: string) => `Here it is.\n\`\`\`projectflare-activity\n${body}\n\`\`\``;

  it("reads the report the person asked for, keeping only its four fields within their limits", () => {
    const report = explicitReport(
      fence(
        JSON.stringify({
          title: "  Fix the login redirect  ",
          summary: "s".repeat(1200),
          outcome: "Merged",
          kind: "implementation",
          files: ["/Users/someone/secret.ts"],
        }),
      ),
    );
    expect(report).toEqual({
      title: "Fix the login redirect",
      summary: "s".repeat(1000),
      outcome: "Merged",
      kind: "implementation",
    });
  });

  it("is null without the fence, with broken JSON or without a title and summary; an unknown kind is other", () => {
    expect(explicitReport('{"title":"a","summary":"b"}')).toBeNull();
    expect(explicitReport(fence("{not json"))).toBeNull();
    expect(explicitReport(fence('{"title":"a"}'))).toBeNull();
    expect(explicitReport(fence('{"title":"a","summary":"b","kind":"deploy"}'))?.kind).toBe("other");
  });

  it("is taken from the main thread's Stop only", () => {
    const message = fence('{"title":"a","summary":"b","kind":"review"}');
    const main = toActivityEvent({ ...common, hook_event_name: "Stop", last_assistant_message: message }, NOW);
    const sub = toActivityEvent(
      { ...common, hook_event_name: "SubagentStop", agent_id: "a", agent_type: "x", last_assistant_message: message },
      NOW,
    );
    expect(main?.report?.title).toBe("a");
    expect(sub?.report).toBeUndefined();
  });
});

/** The events a run recorded, in order (`at` one second apart from 04:00). */
const run = (...events: [string, Record<string, unknown>?][]) =>
  events.map(([event, extra], index) => ({
    event,
    client_session_id: SESSION,
    at: new Date(NOW.getTime() + index * 1000).toISOString(),
    sequence: index + 1,
    ...extra,
  })) as Parameters<typeof summarizeSession>[0];

describe("session state", () => {
  it("is idle after a turn, active while working, and ended at SessionEnd, as the real runs showed", () => {
    const events = run(["SessionStart", { source: "startup" }], ["UserPromptSubmit"], ["PreToolUse", { tool: "Bash" }]);
    expect(summarizeSession(events).state).toBe("active");
    expect(summarizeSession([...events, ...run(["Stop"]).map((e) => ({ ...e, sequence: 4 }))]).state).toBe("idle");
    expect(stateAfter({ event: "SessionEnd", client_session_id: SESSION, at: "" })).toBe("ended");
  });

  it("stays active when a turn ends with background tasks running, and ignores subagent stops", () => {
    expect(stateAfter({ event: "Stop", client_session_id: SESSION, at: "", background: 1 })).toBe("active");
    expect(stateAfter({ event: "SubagentStop", client_session_id: SESSION, at: "", subagent: true })).toBeNull();
  });

  it("goes back from ended when the same session id is resumed", () => {
    const events = run(
      ["SessionStart", { source: "startup" }],
      ["SessionEnd", { reason: "other" }],
      ["SessionStart", { source: "resume" }],
      ["UserPromptSubmit"],
    );
    const summary = summarizeSession(events);
    expect(summary.state).toBe("active");
    expect(summary.starts).toEqual({ startup: 1, resume: 1 });
  });

  it("reports the silences a timer would have had to fill", () => {
    const events = run(["UserPromptSubmit"], ["PreToolUse", { tool: "Bash" }]);
    events[1] = { ...events[1], at: new Date(NOW.getTime() + 7 * 60_000).toISOString() } as (typeof events)[1];
    expect(summarizeSession(events).silences).toEqual([420]);
  });
});

describe("activityDrafts", () => {
  it("closes a draft at the first turn end after the window is full, never inside a turn", () => {
    const events = run(
      ["SessionStart", { source: "startup" }],
      ["UserPromptSubmit"],
      ["PostToolUse", { tool: "Edit" }],
      ["PostToolUse", { tool: "Edit" }],
      ["Stop"],
      ["UserPromptSubmit"],
      ["PostToolUse", { tool: "Bash" }],
      ["Stop"],
      ["SessionEnd", { reason: "other" }],
    );
    // A 2-second window: full by the first Stop, so that turn is one draft and the next another.
    const drafts = activityDrafts(events, 2000);
    expect(drafts.map((draft) => draft.title)).toEqual(["1 turn(s): Edit ×2", "1 turn(s): Bash ×1"]);
    expect(activityDrafts(events).map((draft) => draft.title)).toEqual(["2 turn(s): Edit ×2, Bash ×1"]);
  });
});

describe("mock receiver", () => {
  it("refuses a payload with any field beyond the allowlist", () => {
    const event = { event: "Stop", client_session_id: SESSION, at: NOW.toISOString(), sequence: 1 };
    expect(refusal(event)).toBeNull();
    expect(refusal({ ...event, prompt: "x" })).toBe("unknown_field:prompt");
    expect(refusal({ ...event, report: { title: "a", summary: "b", kind: "other", cwd: "/x" } })).toBe(
      "unknown_field:report.cwd",
    );
    expect(refusal({ ...event, sequence: 0 })).toBe("invalid_sequence");
  });
});

describe("hook", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  const hook = (env: Record<string, string>, input: unknown) => {
    const dir = mkdtempSync(join(tmpdir(), "activity-poc-"));
    dirs.push(dir);
    const result = spawnSync(process.execPath, ["scripts/poc/claude-code-activity/hook.ts"], {
      input: JSON.stringify(input),
      env: { PATH: process.env.PATH ?? "", PROJECTFLARE_ACTIVITY_POC_DIR: dir, ...env },
      encoding: "utf8",
    });
    return { result, dir };
  };
  const stop = { ...common, hook_event_name: "Stop", last_assistant_message: SECRET };

  it("does nothing unless turned on", () => {
    const { result, dir } = hook({}, stop);
    expect(result.status).toBe(0);
    expect(existsSync(join(dir, "events.jsonl"))).toBe(false);
  });

  it("records sanitized events with a sequence per session, prints nothing and exits 0, even on bad input", () => {
    const first = hook({ PROJECTFLARE_ACTIVITY_POC: "1" }, stop);
    expect(first.result).toMatchObject({ status: 0, stdout: "", stderr: "" });
    const lines = readFileSync(join(first.dir, "events.jsonl"), "utf8").trim().split("\n");
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      { event: "Stop", client_session_id: SESSION, at: expect.any(String), chars: SECRET.length, sequence: 1 },
    ]);
    expect(lines.join("")).not.toContain(SECRET);
    const spawned = spawnSync(process.execPath, ["scripts/poc/claude-code-activity/hook.ts"], {
      input: "not json",
      env: { PATH: process.env.PATH ?? "", PROJECTFLARE_ACTIVITY_POC: "1", PROJECTFLARE_ACTIVITY_POC_DIR: first.dir },
      encoding: "utf8",
    });
    expect(spawned).toMatchObject({ status: 0, stdout: "", stderr: "" });
  });
});
