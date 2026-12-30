/**
 * `projectflare activity` (#96, docs/ai-activity-client.md): what is taken from Claude Code's hooks, the client's
 * record, and the commands end to end against the Worker on both databases, through the real files and Remote MCP.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { mcpActivityTransport, nodeActivityFiles } from "../packages/cli/src/adapters/node-activity.ts";
import { hooksSettings } from "../packages/cli/src/application/activity.ts";
import { explicitReport, hookEvents, scrubText, toHookEvent } from "../packages/cli/src/application/activity-events.ts";
import {
  activityTimings,
  applyHookEvent,
  emptyState,
  flushPending,
} from "../packages/cli/src/application/activity-state.ts";
import type { ActivityTransport, CliPorts, SecretStore } from "../packages/cli/src/application/ports.ts";
import type { Envelope } from "../packages/cli/src/presentation/output.ts";
import { run } from "../packages/cli/src/presentation/run.ts";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const sessionId = "a378b5fe-0000-4000-8000-000000000001";
const hook = (name: string, extra: Record<string, unknown> = {}) => ({
  hook_event_name: name,
  session_id: sessionId,
  transcript_path: "/Users/someone/.claude/projects/x.jsonl",
  cwd: "/Users/someone/secret-repo",
  ...extra,
});

describe("what the hook takes from Claude Code", () => {
  it("keeps only the allowlisted facts of an event", () => {
    expect(toHookEvent(hook("UserPromptSubmit", { prompt: "deploy with key sk-live-abcdefghijklmnop" }))).toEqual({
      event: "UserPromptSubmit",
      sessionId,
      subagent: false,
    });
    expect(toHookEvent(hook("PostToolUse", { tool_name: "Bash", tool_input: { command: "cat .env" } }))).toEqual({
      event: "PostToolUse",
      sessionId,
      subagent: false,
      tool: "Bash",
    });
    expect(toHookEvent(hook("PostToolUse", { tool_name: "mcp__github__create_issue" }))?.tool).toBe("mcp");
    expect(toHookEvent(hook("PostToolUse", { tool_name: "CustomSecretTool" }))?.tool).toBe("other");
    expect(toHookEvent(hook("Stop", { last_assistant_message: "Done: changed /Users/me/app.ts" }))).toEqual({
      event: "Stop",
      sessionId,
      subagent: false,
    });
    expect(toHookEvent(hook("PreToolUse"))).toBeNull();
    expect(toHookEvent({ ...hook("Stop"), session_id: "../../etc" })).toBeNull();
    expect(toHookEvent("not a hook")).toBeNull();
  });

  it("reads a requested report, scrubbed, and nothing else of the final message", () => {
    const message = [
      "Here it is.",
      "```projectflare-activity",
      JSON.stringify({
        title: "Fixed paging in /Users/me/work/app/src/list.ts",
        summary: "Used token pft_abcdefgh12345678 and mailed dev@example.com; see https://github.com/acme/app/pull/12",
        outcome: "Tests pass",
        kind: "implementation",
        prompt: "the whole conversation",
      }),
      "```",
    ].join("\n");
    expect(explicitReport(message)).toEqual({
      title: "Fixed paging in [path]",
      summary: "Used token pft_[redacted] and mailed [email]; see <github.com>",
      outcome: "Tests pass",
      kind: "implementation",
    });
    expect(explicitReport("```projectflare-activity\nnot json\n```")).toBeNull();
    expect(explicitReport("no block")).toBeNull();
    expect(scrubText("C:\\Users\\me\\x and ghp_abcdefghijklmnopqrstuvwx and AKIAABCDEFGHIJKLMNOP", 200)).toBe(
      "[path] and [redacted] and [redacted]",
    );
  });

  it("registers a hook for every event it reads, SessionEnd not in the background", () => {
    const settings = hooksSettings("projectflare activity hook");
    expect(Object.keys(settings.hooks).sort()).toEqual([...hookEvents].sort());
    expect(settings.hooks.SessionEnd[0]!.hooks[0]).not.toHaveProperty("async");
    expect(settings.hooks.Stop[0]!.hooks[0]).toMatchObject({ async: true });
  });
});

describe("the client's record", () => {
  const start = new Date("2026-12-30T04:00:00.000Z");
  const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
  const apply = (state: ReturnType<typeof emptyState>, name: string, minutes: number, extra = {}, auto = false) =>
    applyHookEvent(state, toHookEvent(hook(name, extra))!, at(minutes), auto);
  const sequences = (state: ReturnType<typeof emptyState>) =>
    state.queue.map((entry) => [entry.args.session.state, entry.args.session.sequence, Boolean(entry.args.activity)]);

  it("reports states on change and as a heartbeat, and makes no activity of a stretch without work", () => {
    const state = emptyState("https://pf.test", "prj_a");
    apply(state, "SessionStart", 0);
    apply(state, "UserPromptSubmit", 1);
    apply(state, "PostToolUse", 2, { tool_name: "Read" });
    apply(state, "PostToolUse", 8, { tool_name: "Read" });
    apply(state, "Stop", 9);
    apply(state, "Notification", 10, { notification_type: "idle_prompt" });
    apply(state, "SessionEnd", 11, { reason: "other" });
    expect(sequences(state)).toEqual([
      ["idle", 1, false],
      ["active", 2, false],
      ["active", 3, false], // the same state, 5 minutes later
      ["idle", 4, false],
      ["ended", 5, false],
    ]);
    expect(state.pending.map((item) => item.activity.title)).toEqual(["Claude Code: 1 turn"]);
    const quiet = emptyState("https://pf.test", "prj_a");
    apply(quiet, "SessionStart", 0);
    apply(quiet, "Stop", 1);
    apply(quiet, "SessionEnd", 2);
    expect(quiet.pending).toEqual([]);
  });

  it("closes a stretch after 15 minutes at a turn end, or at once with a requested report", () => {
    const state = emptyState("https://pf.test", "prj_a");
    apply(state, "UserPromptSubmit", 0);
    apply(state, "PostToolUse", 3, { tool_name: "Edit" });
    apply(state, "Stop", 5);
    expect(state.pending).toEqual([]);
    apply(state, "UserPromptSubmit", 14);
    apply(state, "PostToolUse", 16, { tool_name: "Edit" });
    apply(state, "Stop", 17);
    expect(state.pending.map((item) => item.activity)).toEqual([
      {
        clientActivityId: `${sessionId}:${start.getTime() / 1000}`,
        startedAt: at(0).toISOString(),
        endedAt: at(17).toISOString(),
        title: "Claude Code: 2 turns",
        summary: "2 turns; tools: Edit ×2.",
        outcome: null,
        kind: "other",
      },
    ]);
    const block =
      "```projectflare-activity\n" + JSON.stringify({ title: "Review", summary: "Read it", kind: "review" }) + "\n```";
    apply(state, "UserPromptSubmit", 20);
    apply(state, "Stop", 21, { last_assistant_message: block });
    expect(state.pending.at(-1)!.activity).toMatchObject({ title: "Review", summary: "Read it", kind: "review" });
    // With autoSend, a closed stretch goes out with the state report at once.
    const auto = emptyState("https://pf.test", "prj_a");
    apply(auto, "UserPromptSubmit", 0, {}, true);
    apply(auto, "Stop", 1, { last_assistant_message: block }, true);
    expect(auto.pending).toEqual([]);
    expect(sequences(auto)).toEqual([
      ["active", 1, false],
      ["idle", 2, true],
    ]);
  });

  it("flushes waiting activities with their session's state, a title naming the open stretch", () => {
    const state = emptyState("https://pf.test", "prj_a");
    apply(state, "UserPromptSubmit", 0);
    apply(state, "Stop", 1);
    expect(state.pending).toEqual([]);
    const moved = flushPending(state, at(2), {
      title: "Wrote the notes",
      summary: "Notes",
      outcome: null,
      kind: "documentation",
    });
    expect(moved).toBe(1);
    expect(state.queue.at(-1)!.args).toMatchObject({
      session: { state: "idle", sequence: 3 },
      activity: { title: "Wrote the notes", kind: "documentation", startedAt: at(0).toISOString() },
    });
    expect(flushPending(state, at(3), null)).toBe(0);
  });

  it("forgets reports older than a day and sessions older than a week", () => {
    const state = emptyState("https://pf.test", "prj_a");
    apply(state, "UserPromptSubmit", 0);
    applyHookEvent(
      state,
      toHookEvent({ ...hook("SessionStart"), session_id: "b378b5fe-0000-4000-8000-000000000002" })!,
      new Date(start.getTime() + activityTimings.sessionMs + 60_000),
      false,
    );
    expect(Object.keys(state.sessions)).toEqual(["b378b5fe-0000-4000-8000-000000000002"]);
    expect(state.queue.map((entry) => entry.args.session.clientSessionId)).toEqual([
      "b378b5fe-0000-4000-8000-000000000002",
    ]);
  });
});

describe.each(testDialects)("projectflare activity against the Worker on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let root: string;
  let keychain: Map<string, string>;
  let printed: string[];
  let offline: boolean;
  let clock: Date;
  let recording: string;
  let general: string;

  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };
  const editor = { "CF-Access-Authenticated-User-Email": "editor@example.com" };

  async function api(method: string, path: string, body?: unknown, headers = owner) {
    const response = await worker.fetch(
      new Request(`https://pf.test${path}`, {
        method,
        headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  const keychainStore: SecretStore = {
    kind: "keychain",
    get: async (account) => keychain.get(account),
    set: async (account, secret) => void keychain.set(account, secret),
    delete: async (account) => keychain.delete(account),
  };
  const transport = (): ActivityTransport => {
    const real = mcpActivityTransport({
      userAgent: "test",
      fetch: (input, init) => worker.fetch(new Request(input, init), env),
    });
    return {
      call: (request, options) =>
        offline ? Promise.resolve({ ok: false, retry: true, code: "network_error" }) : real.call(request, options),
    };
  };

  async function cli(argv: string[], stdin = "") {
    const out: string[] = [];
    const err: string[] = [];
    const ports: CliPorts = {
      io: { stdout: (text) => out.push(text), stderr: (text) => err.push(text), stdinIsTTY: false, stdoutIsTTY: false },
      runtime: { cliVersion: "1.0.0", nodeVersion: "v26", platform: "linux", arch: "x64", env: {} },
      input: { readStdin: async () => stdin, prompt: async () => "" },
      config: {
        userConfigPath: join(root, "config.json"),
        readUserConfig: async () => undefined,
        writeUserConfig: async () => {},
        readRepoConfig: async () => undefined,
        writeRepoConfig: async () => join(root, ".projectflare.json"),
      },
      secrets: { system: async () => keychainStore, of: () => keychainStore },
      activity: { files: nodeActivityFiles(root), transport: transport(), now: () => clock },
    };
    const code = await run(argv, { ports, signal: new AbortController().signal });
    printed.push(...out, ...err);
    const text = out.join("");
    return { code, text, err: err.join(""), json: argv.includes("--json") ? (JSON.parse(text) as Envelope) : null };
  }
  const event = (name: string, extra: Record<string, unknown> = {}) =>
    cli(["activity", "hook"], JSON.stringify(hook(name, extra)));
  const minutes = (count: number) => (clock = new Date(clock.getTime() + count * 60_000));
  const setup = (token: string, extra: string[] = []) =>
    cli(["activity", "setup", "--url", "https://pf.test", "--project", "prj_a", "--token-stdin", ...extra], token);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    root = mkdtempSync(join(tmpdir(), "projectflare-activity-"));
    keychain = new Map();
    printed = [];
    offline = false;
    clock = new Date(Math.floor(Date.now() / 1000) * 1000 - 60 * 60_000);
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a');
      INSERT INTO users (id, email, name) VALUES ('usr_ed', 'editor@example.com', 'Editor');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_ed', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', 'usr_ed', 'editor');
    `);
    const token = async (input: Record<string, unknown>) => {
      const created = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "cc", ...input }, editor);
      if (created.status !== 201) throw new Error(JSON.stringify(created.body));
      return created.body.token as string;
    };
    recording = await token({ purpose: "ai_activity", projectIds: ["prj_a"] });
    general = await token({ accessLevel: "write", projectIds: ["prj_a"] });
  });

  afterEach(() => {
    const files = readdirSync(root).filter((name) => !name.endsWith(".lock"));
    const leaks = [
      ...files.filter((name) =>
        [recording, general].some((token) => readFileSync(join(root, name), "utf8").includes(token)),
      ),
      ...printed.filter((text) => [recording, general].some((token) => text.includes(token))).map(() => "the output"),
    ];
    rmSync(root, { recursive: true, force: true });
    if (leaks.length) throw new Error(`A token was found in ${leaks.join(", ")}.`);
  });

  const sessions = () =>
    db.all<{ reported_state: string; last_state_sequence: number }>(
      "SELECT reported_state, last_state_sequence FROM ai_sessions",
    );
  const activities = () =>
    db.all<{ title: string; summary: string; client_activity_id: string }>(
      "SELECT title, summary, client_activity_id FROM ai_activities ORDER BY ended_at",
    );

  it("keeps a general token out, and stays off after setup", async () => {
    const refused = await setup(general);
    expect(refused.code).toBe(4);
    expect(refused.err).toContain("not a recording token");
    expect(keychain.size).toBe(0);
    expect(readdirSync(root)).toEqual([]);

    expect((await setup(recording)).code).toBe(0);
    expect([...keychain.keys()]).toEqual(["ai-activity:https://pf.test"]);
    const status = await cli(["activity", "status", "--check", "--json"]);
    expect(status.json).toMatchObject({
      ok: true,
      data: { configured: true, enabled: false, projectId: "prj_a", credential: "stored", check: { ok: true } },
    });
    await api("PUT", "/api/projects/prj_a/ai-activity/settings", { enabled: true });
    expect((await event("SessionStart", { source: "startup" })).code).toBe(0);
    expect(await sessions()).toEqual([]);
  });

  it("reports a session's states and several activities, never a task or the conversation", async () => {
    await setup(recording);
    await cli(["activity", "on"]);
    await api("PUT", "/api/projects/prj_a/ai-activity/settings", { enabled: true });
    const tasksBefore = (await db.all("SELECT id FROM tasks")).length;

    await event("SessionStart", { source: "startup" });
    minutes(1);
    await event("UserPromptSubmit", { prompt: "Fix the list in /Users/me/secret-repo, key sk-live-abcdefghijklmnop" });
    await event("PostToolUse", { tool_name: "Edit", tool_input: { file_path: "/Users/me/secret-repo/a.ts" } });
    minutes(1);
    const block =
      "```projectflare-activity\n" +
      JSON.stringify({ title: "Fixed the list", summary: "Paging works.", kind: "implementation" }) +
      "\n```";
    await event("Stop", { last_assistant_message: `All done.\n${block}` });
    expect(await sessions()).toEqual([{ reported_state: "idle", last_state_sequence: 3 }]);
    expect(await activities()).toEqual([]);

    const preview = await cli(["activity", "preview", "--json"]);
    expect(preview.json).toMatchObject({
      ok: true,
      data: { waiting: [{ title: "Fixed the list", summary: "Paging works.", kind: "implementation" }], draft: null },
    });
    expect((await cli(["activity", "flush"])).code).toBe(0);
    expect(await activities()).toMatchObject([{ title: "Fixed the list", summary: "Paging works." }]);

    // A second stretch, named by hand.
    minutes(2);
    await event("UserPromptSubmit", { prompt: "now the docs" });
    await event("PostToolUse", { tool_name: "Write" });
    minutes(1);
    await event("Stop", { last_assistant_message: "Wrote docs/guide.md" });
    const flushed = await cli([
      "activity",
      "flush",
      "--title",
      "Wrote the guide",
      "--summary",
      "Setup steps",
      "--kind",
      "documentation",
      "--json",
    ]);
    expect(flushed.json).toMatchObject({ ok: true, data: { moved: 1, sent: 1, refused: 0, remaining: 0 } });
    expect((await activities()).map((row) => row.title)).toEqual(["Fixed the list", "Wrote the guide"]);

    minutes(1);
    await event("SessionEnd", { reason: "prompt_input_exit" });
    expect(await sessions()).toMatchObject([{ reported_state: "ended" }]);
    expect((await db.all("SELECT id FROM tasks")).length).toBe(tasksBefore);
    // Nothing of the prompt, the tools' input, the paths or the final message left the machine or stayed on it.
    const stored = JSON.stringify([
      await db.all("SELECT * FROM ai_sessions"),
      await db.all("SELECT * FROM ai_activities"),
    ]);
    const local = readdirSync(root)
      .map((name) => readFileSync(join(root, name), "utf8"))
      .join("");
    for (const text of [stored, local]) {
      expect(text).not.toMatch(/secret-repo|sk-live|Fix the list in|guide\.md|now the docs/);
    }
  });

  it("keeps reports through a network failure and sends them once, with the same ids", async () => {
    await setup(recording);
    await cli(["activity", "on", "--auto-send"]);
    await api("PUT", "/api/projects/prj_a/ai-activity/settings", { enabled: true });
    offline = true;
    await event("UserPromptSubmit");
    await event("PostToolUse", { tool_name: "Bash" });
    minutes(1);
    const block = "```projectflare-activity\n" + JSON.stringify({ title: "Ran tests", summary: "Green" }) + "\n```";
    expect((await event("Stop", { last_assistant_message: block })).code).toBe(0);
    expect(await sessions()).toEqual([]);
    const failed = await cli(["activity", "flush"]);
    expect(failed.code).toBe(5);
    const status = await cli(["activity", "status", "--json"]);
    expect(status.json).toMatchObject({ data: { queued: 2, last: { outcome: "failed", code: "network_error" } } });

    offline = false;
    expect((await cli(["activity", "flush", "--json"])).json).toMatchObject({ data: { sent: 2, remaining: 0 } });
    expect(await sessions()).toEqual([{ reported_state: "idle", last_state_sequence: 2 }]);
    expect((await activities()).map((row) => row.title)).toEqual(["Ran tests"]);
    // Sent again by hand (a lost answer): stored once.
    expect((await cli(["activity", "flush", "--json"])).json).toMatchObject({ data: { sent: 0, remaining: 0 } });
    expect(await activities()).toHaveLength(1);
  });

  it("drops a report the server refuses, says why, and stops everything when turned off", async () => {
    await setup(recording);
    await cli(["activity", "on"]);
    await event("UserPromptSubmit");
    const status = await cli(["activity", "status", "--json"]);
    expect(status.json).toMatchObject({
      data: { queued: 0, last: { outcome: "refused", code: "ai_activity_not_shared" } },
    });
    expect(await sessions()).toEqual([]);

    minutes(1);
    await event("PostToolUse", { tool_name: "Edit" });
    expect((await cli(["activity", "off"])).code).toBe(0);
    expect(readdirSync(root).sort()).toEqual(["activity.json"]);
    await api("PUT", "/api/projects/prj_a/ai-activity/settings", { enabled: true });
    await event("Stop");
    expect(await sessions()).toEqual([]);
    expect(readdirSync(root)).toEqual(["activity.json"]);
    expect((await cli(["activity", "flush"])).code).toBe(3);

    expect((await cli(["activity", "remove"])).code).toBe(0);
    expect(keychain.size).toBe(0);
    expect(readdirSync(root)).toEqual([]);
  });

  it("starts afresh, off, when the project changes", async () => {
    await setup(recording);
    await cli(["activity", "on"]);
    await api("PUT", "/api/projects/prj_a/ai-activity/settings", { enabled: true });
    await event("UserPromptSubmit");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_b', 'ws_demo', 'B', 'b');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_b', 'usr_ed', 'editor');
    `);
    const moved = await cli(
      ["activity", "setup", "--url", "https://pf.test", "--project", "prj_b", "--token-stdin", "--no-verify", "--json"],
      recording,
    );
    expect(moved.json).toMatchObject({ ok: true, data: { projectId: "prj_b", enabled: false } });
    expect((await cli(["activity", "status", "--json"])).json).toMatchObject({ data: { sessions: 0, queued: 0 } });
  });
});
