import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createHttpClient, type HttpClientOptions } from "../packages/cli/src/adapters/http-client.ts";
import { nodeConfigFiles, userConfigDir } from "../packages/cli/src/adapters/node-config.ts";
import type { CliPorts, SecretStore } from "../packages/cli/src/application/ports.ts";
import type { Command } from "../packages/cli/src/presentation/command.ts";
import { commands as registered } from "../packages/cli/src/presentation/commands.ts";
import type { Envelope } from "../packages/cli/src/presentation/output.ts";
import { run } from "../packages/cli/src/presentation/run.ts";
import { serverClient } from "../packages/cli/src/presentation/server.ts";
import { displayWidth, formatTable } from "../packages/cli/src/presentation/table.ts";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

// The first commands that talk to the server (docs/cli.md#commands): login's check, status --check and project list,
// through `run` and the real HTTP client, against the Worker with D1 and PostgreSQL and real API tokens. The server
// decides what a token may do; the CLI only reports it with the right exit code, and never prints the token.

const origin = "https://pf.test";
const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };
const viewer = { "CF-Access-Authenticated-User-Email": "viewer@example.com" };
const never = new AbortController().signal;

/** A command that writes, as later commands (#224) will: what a read-only token or a viewer cannot do. */
const createTask: Command = {
  name: "test create-task",
  summary: "Creates a task (test only)",
  async run(context) {
    const { body } = await serverClient(context).request({
      method: "POST",
      path: "/projects/prj_a/tasks",
      body: { title: "From a test" },
      signal: context.signal,
    });
    return { data: body, text: "created" };
  },
};

describe.each(testDialects)("cli commands against the Worker on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let root: string;
  let configDir: string;
  let keychain: Map<string, string>;
  let secrets: string[];
  let printed: string[];

  const workerFetch: HttpClientOptions["fetch"] = (input, init) => worker.fetch(new Request(input, init), env);

  async function createToken(input: Record<string, unknown>, headers = owner) {
    const response = await worker.fetch(
      new Request(`${origin}/api/workspaces/ws_demo/api-tokens`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ name: "cli", ...input }),
      }),
      env,
    );
    if (response.status !== 201) throw new Error(`token not created: ${await response.text()}`);
    const { token, apiToken } = (await response.json()) as { token: string; apiToken: { id: string } };
    secrets.push(token);
    return { token, id: apiToken.id };
  }

  async function revoke(id: string) {
    const response = await worker.fetch(
      new Request(`${origin}/api/api-tokens/${id}`, { method: "DELETE", headers: owner }),
      env,
    );
    if (response.status !== 200) throw new Error("not revoked");
  }

  function ports(stdin: string, envVars: Record<string, string> = {}): CliPorts & { out: string[]; err: string[] } {
    const out: string[] = [];
    const err: string[] = [];
    const store: SecretStore = {
      kind: "keychain",
      get: async (account) => keychain.get(account),
      set: async (account, secret) => void keychain.set(account, secret),
      delete: async (account) => keychain.delete(account),
    };
    return {
      out,
      err,
      io: { stdout: (text) => out.push(text), stderr: (text) => err.push(text), stdinIsTTY: false, stdoutIsTTY: false },
      runtime: { cliVersion: "1.0.0", nodeVersion: "v22.12.0", platform: "linux", arch: "x64", env: envVars },
      input: { readStdin: async () => stdin, prompt: async () => "" },
      config: nodeConfigFiles({ configDir, cwd: join(root, "repo") }),
      secrets: { system: async () => store, of: () => store },
    };
  }

  async function cli(
    argv: string[],
    options: { stdin?: string; env?: Record<string, string>; fetch?: HttpClientOptions["fetch"] } = {},
  ) {
    const io = ports(options.stdin ?? "", options.env);
    const code = await run(argv, {
      ports: io,
      signal: never,
      commands: [...registered, createTask],
      createApiClient: (resolveConnection) =>
        createHttpClient({
          resolveConnection,
          fetch: options.fetch ?? workerFetch,
          sleep: () => Promise.resolve(),
          userAgent: "projectflare-cli/test",
        }),
    });
    const stdout = io.out.join("");
    const stderr = io.err.join("");
    printed.push(stdout, stderr);
    return { code, stdout, stderr };
  }

  async function json(argv: string[], options: Parameters<typeof cli>[1] = {}) {
    const result = await cli([...argv, "--json"], options);
    expect(result.stderr).toBe("");
    return { code: result.code, envelope: JSON.parse(result.stdout) as Envelope & { data?: any; error?: any } };
  }

  const login = (token: string, ...extra: string[]) =>
    cli(["login", "--url", origin, "--token-stdin", ...extra], { stdin: `${token}\n` });

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    root = mkdtempSync(join(tmpdir(), "projectflare-commands-"));
    mkdirSync(join(root, "repo", ".git"), { recursive: true });
    configDir = userConfigDir({ XDG_CONFIG_HOME: join(root, "xdg") }, "linux", join(root, "home"));
    keychain = new Map();
    secrets = [];
    printed = [];
    if ((await worker.fetch(new Request(`${origin}/api/me`, { headers: owner }), env)).status !== 200) {
      throw new Error("sign-in failed");
    }
    await db.exec(`
      UPDATE workspaces SET name = 'Demo Org' WHERE id = 'ws_demo';
      INSERT INTO projects (id, workspace_id, name, slug, key, last_task_number) VALUES
        ('prj_a', 'ws_demo', 'Alpha', 'alpha', 'ALP', 3), ('prj_b', 'ws_demo', 'Beta', 'beta', 'BET', 1);
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('doing', 'prj_a', '作業中', '#2563eb', 2, 0, 0),
        ('done', 'prj_a', 'Done', '#16a34a', 3, 1, 0), ('todo', 'prj_b', 'Todo', '#64748b', 1, 0, 0);
      INSERT INTO tasks (id, project_id, title, status, number, priority, description) VALUES
        ('tsk_a1', 'prj_a', 'Write the spec', 'doing', 1, 'high', 'First line\n\u001b[2Jsecond'),
        ('tsk_a2', 'prj_a', 'Ship it', 'done', 2, 'medium', NULL),
        ('tsk_a3', 'prj_a', '仕様を書く', 'todo', 3, 'low', NULL),
        ('tsk_b1', 'prj_b', 'Secret B', 'todo', 1, 'medium', NULL);
      INSERT INTO users (id, email, name) VALUES ('usr_v', 'viewer@example.com', 'Viewer');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_v', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', 'usr_v', 'viewer');
    `);
  });

  afterEach(() => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
      );
    const leaked =
      files(root).some((file) => secrets.some((secret) => readFileSync(file, "utf8").includes(secret))) ||
      printed.some((text) => secrets.some((secret) => text.includes(secret)));
    rmSync(root, { recursive: true, force: true });
    if (leaked) throw new Error("A token was printed or written outside the credential store.");
  });

  it("login checks the token with the server and shows who it is, never the token", async () => {
    const { token, id } = await createToken({ accessLevel: "read", projectIds: ["prj_a"] });
    const text = await login(token);
    expect(text.code).toBe(0);
    expect(text.stderr).toBe("");
    expect(text.stdout).toContain("Signed in as owner <owner@example.com>.");
    expect(text.stdout).toContain("Organization: Demo Org (ws_demo), role owner");
    expect(text.stdout).toContain("Token: read only; projects prj_a");
    expect(keychain.get(`default@${origin}`)).toBe(token);

    const again = await json(["login", "--url", origin, "--token-stdin"], { stdin: token });
    expect(again.envelope).toMatchObject({
      ok: true,
      data: {
        profile: "default",
        origin,
        verification: "verified",
        warning: null,
        identity: {
          user: { email: "owner@example.com" },
          organization: { id: "ws_demo", name: "Demo Org", role: "owner" },
          token: { id, accessLevel: "read", projectIds: ["prj_a"] },
        },
      },
    });
  });

  it("login stores nothing when the server refuses the token, and keeps the profile's token", async () => {
    const good = await createToken({ accessLevel: "write" });
    expect((await login(good.token)).code).toBe(0);

    const revoked = await createToken({ accessLevel: "read" });
    await revoke(revoked.id);
    const expired = await createToken({ accessLevel: "read" });
    await db.exec(`UPDATE api_tokens SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = '${expired.id}'`);
    for (const refused of [revoked.token, expired.token, "pft_unknown_token_value"]) {
      const result = await login(refused);
      expect(result.code).toBe(4);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("The server refused the API token");
      expect(result.stderr).toContain("Nothing was saved.");
      expect(keychain.get(`default@${origin}`)).toBe(good.token);
    }
    const envelope = (await json(["login", "--url", origin, "--token-stdin"], { stdin: revoked.token })).envelope;
    expect(envelope).toMatchObject({
      ok: false,
      error: { code: "unauthenticated", details: { status: 401, serverError: "invalid_token" } },
    });

    // A first login with a refused token leaves no profile behind.
    const fresh = await cli(["login", "--profile", "other", "--url", origin, "--token-stdin"], {
      stdin: revoked.token,
    });
    expect(fresh.code).toBe(4);
    expect((await json(["profile", "list"])).envelope.data.profiles.map((p: { name: string }) => p.name)).toEqual([
      "default",
    ]);
  });

  it("login stores the token with a warning when the server cannot be reached, and skips the check on request", async () => {
    const { token } = await createToken({ accessLevel: "read" });
    const offline: HttpClientOptions["fetch"] = () =>
      Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }));
    const text = await cli(["login", "--url", origin, "--token-stdin"], { stdin: token, fetch: offline });
    expect(text.code).toBe(0);
    expect(text.stderr).toContain("projectflare: warning: The token was saved but not checked: Could not reach");
    expect(keychain.get(`default@${origin}`)).toBe(token);

    const quiet = await json(["login", "--url", origin, "--token-stdin"], { stdin: token, fetch: offline });
    expect(quiet.envelope).toMatchObject({ ok: true, data: { verification: "unverified", identity: null } });
    expect(quiet.envelope.data.warning).toContain("ECONNREFUSED");

    let called = false;
    const watched: HttpClientOptions["fetch"] = (input, init) => ((called = true), workerFetch(input, init));
    const skipped = await cli(["login", "--url", origin, "--token-stdin", "--no-verify"], {
      stdin: "pft_unknown_token_value",
      fetch: watched,
    });
    secrets.push("pft_unknown_token_value");
    expect(skipped).toMatchObject({ code: 0, stderr: "" });
    expect(skipped.stdout).toContain("not checked with the server (--no-verify)");
    expect(called).toBe(false);
  });

  it("status stays offline; status --check asks the server and fails as the request does", async () => {
    const { token, id } = await createToken({ accessLevel: "write" });
    expect((await login(token)).code).toBe(0);

    let requests = 0;
    const counted: HttpClientOptions["fetch"] = (input, init) => (requests++, workerFetch(input, init));
    const offline = await json(["status"], { fetch: counted });
    expect(offline.envelope).toMatchObject({ ok: true, data: { server: null, credential: { present: true } } });
    expect(requests).toBe(0);

    const checked = await cli(["status", "--check"]);
    expect(checked.code).toBe(0);
    expect(checked.stdout).toContain("Server:     reachable");
    expect(checked.stdout).toContain("Token: read and write; all projects the user can open");
    expect((await json(["status", "--check"])).envelope).toMatchObject({
      ok: true,
      data: { server: { reachable: true, identity: { token: { id, accessLevel: "write", projectIds: null } } } },
    });

    await revoke(id);
    const refused = await json(["status", "--check"]);
    expect(refused).toMatchObject({ code: 4, envelope: { ok: false, error: { code: "unauthenticated" } } });
    // Plain status still works: it does not ask the server.
    expect((await json(["status"])).code).toBe(0);

    const unreachable = await json(["status", "--check"], {
      fetch: () => Promise.reject(new TypeError("fetch failed")),
    });
    expect(unreachable).toMatchObject({ code: 5, envelope: { error: { code: "network_error" } } });

    expect(await json(["status", "--check", "--profile", "nope"])).toMatchObject({
      code: 3,
      envelope: { error: { code: "profile_not_found" } },
    });
  });

  it("project list prints a table and the JSON list, limited to the token's projects", async () => {
    const all = await createToken({ accessLevel: "read" });
    expect((await login(all.token)).code).toBe(0);
    const table = await cli(["project", "list"]);
    expect(table.code).toBe(0);
    // The D1 test database also holds the demo project; only these two are this test's.
    const rows = table.stdout.split("\n").map((line) => line.split(/\s{2,}/));
    expect(rows[0]).toEqual(["ID", "KEY", "NAME", "ORGANIZATION"]);
    expect(rows).toContainEqual(["prj_a", "ALP", "Alpha", "Demo Org"]);
    expect(rows).toContainEqual(["prj_b", "BET", "Beta", "Demo Org"]);
    expect(table.stdout.endsWith("\n")).toBe(true);
    const list = await json(["project", "list"]);
    expect(list.code).toBe(0);
    expect(Array.isArray(list.envelope.data)).toBe(true);
    expect(list.envelope.data.map((project: { id: string }) => project.id)).toEqual(
      expect.arrayContaining(["prj_a", "prj_b"]),
    );
    expect(list.envelope.data[0]).toMatchObject({ id: "prj_a", key: "ALP", name: "Alpha", workspaceId: "ws_demo" });

    // A token limited to one project lists only it, whatever the user can open: the server decides.
    const scoped = await createToken({ accessLevel: "read", projectIds: ["prj_b"] });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: scoped.token };
    expect((await json(["project", "list"], { env })).envelope.data.map((p: { id: string }) => p.id)).toEqual([
      "prj_b",
    ]);

    await revoke(all.id);
    expect(await json(["project", "list"])).toMatchObject({
      code: 4,
      envelope: { error: { code: "unauthenticated" } },
    });
    expect(await json(["project", "list"], { env: {} })).toMatchObject({ code: 4 });
  });

  it("task list shows the project's open tasks, filters them and fails without a project", async () => {
    const { token } = await createToken({ accessLevel: "read" });
    expect((await login(token)).code).toBe(0);
    const table = await cli(["task", "list", "--project", "prj_a"]);
    expect(table).toMatchObject({ code: 0, stderr: "" });
    const rows = table.stdout
      .trimEnd()
      .split("\n")
      .map((line) => line.split(/\s{2,}/));
    expect(rows).toEqual([
      ["KEY", "STATUS", "PRIORITY", "DUE", "TITLE"],
      ["ALP-3", "Todo", "low", "-", "仕様を書く"],
      ["ALP-1", "作業中", "high", "-", "Write the spec"],
    ]);
    // Wide characters take two columns: every TITLE starts in the same column.
    const lines = table.stdout.trimEnd().split("\n");
    const titleColumn = (line: string) => displayWidth(line.slice(0, line.lastIndexOf("  ") + 2));
    expect(new Set(lines.map(titleColumn)).size).toBe(1);

    const all = await json(["task", "list", "--project", "prj_a", "--all"]);
    expect(all.envelope.data.map((task: { taskKey: string }) => task.taskKey)).toEqual(["ALP-3", "ALP-1", "ALP-2"]);
    const done = await json(["task", "list", "--project", "prj_a", "--status", "done"]);
    expect(done.envelope.data.map((task: { id: string }) => task.id)).toEqual(["tsk_a2"]);
    const named = await json(["task", "list", "--project", "prj_a", "--status", "作業中"]);
    expect(named.envelope.data.map((task: { id: string }) => task.id)).toEqual(["tsk_a1"]);
    expect(await json(["task", "list", "--project", "prj_a", "--status", "nope"])).toMatchObject({
      code: 2,
      envelope: { error: { code: "invalid_argument" } },
    });

    const me = (await json(["status", "--check"])).envelope.data.server.identity.user.id;
    await db.exec(`UPDATE tasks SET assignee_user_id = '${me}' WHERE id = 'tsk_a3'`);
    const mine = await json(["task", "list", "--project", "prj_a", "--assignee", "me"]);
    expect(mine.envelope.data.map((task: { id: string }) => task.id)).toEqual(["tsk_a3"]);
    const nobody = await json(["task", "list", "--project", "prj_a", "--assignee", "none"]);
    expect(nobody.envelope.data.map((task: { id: string }) => task.id)).toEqual(["tsk_a1"]);

    expect(await json(["task", "list"])).toMatchObject({ code: 2, envelope: { error: { code: "missing_argument" } } });
    const scoped = await createToken({ accessLevel: "read", projectIds: ["prj_b"] });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: scoped.token };
    expect(await json(["task", "list", "--project", "prj_a"], { env })).toMatchObject({
      code: 6,
      envelope: { error: { code: "not_found" } },
    });
  });

  it("task view finds a task by key, number or id, and prints its description safely", async () => {
    const { token } = await createToken({ accessLevel: "read" });
    expect((await login(token)).code).toBe(0);
    const text = await cli(["task", "view", "alp-1"]);
    expect(text).toMatchObject({ code: 0, stderr: "" });
    const lines = text.stdout.split("\n");
    expect(lines[0]).toBe("ALP-1  Write the spec");
    expect(lines).toContain("Status:    作業中");
    expect(lines).toContain("Priority:  high");
    expect(lines).toContain("ID:        tsk_a1");
    expect(lines.slice(-3)).toEqual(["First line", "�[2Jsecond", ""]);

    for (const argv of [["ALP-1"], ["1", "--project", "prj_a"], ["tsk_a1"]]) {
      const found = await json(["task", "view", ...argv]);
      expect(found.envelope).toMatchObject({ ok: true, data: { id: "tsk_a1", description: expect.any(String) } });
    }
    expect(await json(["task", "view", "1"])).toMatchObject({
      code: 2,
      envelope: { error: { code: "missing_argument" } },
    });
    expect(await json(["task", "view", "ALP-99"])).toMatchObject({
      code: 6,
      envelope: { error: { code: "not_found" } },
    });
    expect(await json(["task", "view", "no such/task"])).toMatchObject({
      code: 2,
      envelope: { error: { code: "invalid_argument" } },
    });
    expect(await json(["task", "view"])).toMatchObject({ code: 2 });

    // A token limited to one project cannot see another project's task, by any name.
    const scoped = await createToken({ accessLevel: "read", projectIds: ["prj_a"] });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: scoped.token };
    for (const name of ["BET-1", "tsk_b1"]) {
      expect(await json(["task", "view", name], { env })).toMatchObject({
        code: 6,
        envelope: { error: { code: "not_found" } },
      });
    }
  });

  it("task create makes a task from the options given, and a read-only token cannot", async () => {
    const { token } = await createToken({ accessLevel: "write" });
    expect((await login(token)).code).toBe(0);
    const text = await cli(["task", "create", "--project", "prj_a", "Write", "the", "docs"]);
    expect(text).toMatchObject({ code: 0, stderr: "", stdout: "Created ALP-4: Write the docs\n" });

    const created = await json(
      [
        "task",
        "create",
        "--project",
        "prj_a",
        "Plan the release",
        "--status",
        "作業中",
        "--priority",
        "urgent",
        "--assignee",
        "me",
        "--due",
        "2027-01-15",
        "--tags",
        "cli, release",
        "--parent",
        "ALP-1",
        "--description",
        "-",
      ],
      { stdin: "From **stdin**\n" },
    );
    expect(created.envelope).toMatchObject({
      ok: true,
      data: {
        taskKey: "ALP-5",
        title: "Plan the release",
        status: "doing",
        priority: "urgent",
        dueOn: "2027-01-15",
        tags: ["cli", "release"],
        parentTaskId: "tsk_a1",
        description: "From **stdin**\n",
      },
    });
    expect(created.envelope.data.assigneeUserId).toBeTruthy();

    // The server checks the values: a bad one is refused with exit 6, and nothing is made.
    expect(await json(["task", "create", "--project", "prj_a", "Bad", "--priority", "someday"])).toMatchObject({
      code: 6,
      envelope: { error: { code: "invalid_request" } },
    });
    expect(await db.get("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Bad'")).toEqual({ n: 0 });

    const reader = await createToken({ accessLevel: "read" });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: reader.token };
    expect(await json(["task", "create", "--project", "prj_a", "Nope"], { env })).toMatchObject({
      code: 4,
      envelope: { error: { code: "permission_denied" } },
    });
    expect(await json(["task", "create", "Nope"])).toMatchObject({ code: 2 });
  });

  it("task update changes only the options given, against the version it read", async () => {
    const { token } = await createToken({ accessLevel: "write" });
    expect((await login(token)).code).toBe(0);
    const before = (await json(["task", "view", "ALP-1"])).envelope.data;
    const text = await cli(["task", "update", "ALP-1", "--status", "done"]);
    expect(text).toMatchObject({ code: 0, stdout: "Updated ALP-1: Write the spec\n" });
    const after = (await json(["task", "view", "ALP-1"])).envelope.data;
    expect(after).toMatchObject({ status: "done", priority: "high", description: before.description });
    expect(after.version).toBeGreaterThan(before.version);

    const cleared = await json(["task", "update", "ALP-1", "--title", "Renamed", "--due", "none", "--progress", "40"]);
    expect(cleared.envelope.data).toMatchObject({ title: "Renamed", dueOn: null, progress: 40 });

    expect(await json(["task", "update", "ALP-1"])).toMatchObject({
      code: 2,
      envelope: { error: { code: "missing_argument" } },
    });
    expect(await json(["task", "update", "ALP-1", "--progress", "half"])).toMatchObject({ code: 2 });
    expect(await json(["task", "update", "ALP-1", "--status", "nope"])).toMatchObject({ code: 2 });

    // Someone else's change between the read and the write: refused, nothing overwritten.
    let changedMeanwhile = false;
    const racing: HttpClientOptions["fetch"] = async (input, init) => {
      if (init?.method === "PATCH" && !changedMeanwhile) {
        changedMeanwhile = true;
        await db.exec("UPDATE tasks SET title = 'Theirs', version = version + 1 WHERE id = 'tsk_a1'");
      }
      return workerFetch(input, init);
    };
    expect(await json(["task", "update", "ALP-1", "--title", "Mine"], { fetch: racing })).toMatchObject({
      code: 6,
      envelope: { error: { code: "conflict" } },
    });
    expect(await db.get("SELECT title FROM tasks WHERE id = 'tsk_a1'")).toEqual({ title: "Theirs" });
  });

  it("comment add posts the arguments or stdin, and comment list shows the latest oldest first", async () => {
    const { token } = await createToken({ accessLevel: "write" });
    expect((await login(token)).code).toBe(0);
    expect(await cli(["comment", "list", "ALP-1"])).toMatchObject({ code: 0, stdout: "No comments on ALP-1.\n" });

    expect(await cli(["comment", "add", "ALP-1", "Looks", "good"])).toMatchObject({
      code: 0,
      stdout: "Commented on ALP-1.\n",
    });
    const piped = await json(["comment", "add", "ALP-1"], { stdin: "From stdin\n\tsecond line" });
    expect(piped.envelope).toMatchObject({ ok: true, data: { body: "From stdin\n\tsecond line" } });
    // The server refuses control characters in a comment: exit 6, nothing posted.
    expect(await json(["comment", "add", "ALP-1", "Evil\u001b[2J"])).toMatchObject({
      code: 6,
      envelope: { error: { code: "invalid_request", details: { serverError: "invalid_text" } } },
    });
    for (let index = 0; index < 3; index++) {
      expect((await cli(["comment", "add", "ALP-1", `Note ${index}`])).code).toBe(0);
    }

    // Comments written in the same second: give them distinct times, so their order is the test's.
    await db.exec(`
      UPDATE task_comments SET created_at = CASE body
        WHEN 'Looks good' THEN '2027-01-01 10:00:00' WHEN 'Note 0' THEN '2027-01-01 10:02:00'
        WHEN 'Note 1' THEN '2027-01-01 10:03:00' WHEN 'Note 2' THEN '2027-01-01 10:04:00'
        ELSE '2027-01-01 10:01:00' END
      WHERE task_id = 'tsk_a1';
      UPDATE task_comments SET updated_at = created_at WHERE task_id = 'tsk_a1';`);
    const text = await cli(["comment", "list", "ALP-1", "--limit", "4"]);
    expect(text.code).toBe(0);
    const blocks = text.stdout.trimEnd().split("\n\n");
    expect(blocks[0]).toBe("Older comments are not shown; --limit takes up to 1000.");
    expect(blocks.slice(1).map((block) => block.split("\n").slice(1))).toEqual([
      ["  From stdin", "      second line"],
      ["  Note 0"],
      ["  Note 1"],
      ["  Note 2"],
    ]);
    expect(blocks[1]).toMatch(/^owner {2}2027-01-01 10:01:00$/m);

    const all = await json(["comment", "list", "ALP-1"]);
    expect(all.envelope.data).toMatchObject({ task: { id: "tsk_a1", taskKey: "ALP-1" }, truncated: false });
    expect(all.envelope.data.comments.map((comment: { body: string }) => comment.body)).toEqual([
      "Note 2",
      "Note 1",
      "Note 0",
      "From stdin\n\tsecond line",
      "Looks good",
    ]);

    expect(await json(["comment", "add", "ALP-1"], { stdin: "  \n" })).toMatchObject({
      code: 2,
      envelope: { error: { code: "missing_argument" } },
    });
    expect(await json(["comment", "list", "ALP-1", "--limit", "0"])).toMatchObject({ code: 2 });
    expect(await json(["comment", "add", "ALP-99", "Hi"])).toMatchObject({ code: 6 });

    const reader = await createToken({ accessLevel: "read" });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: reader.token };
    expect(await json(["comment", "add", "ALP-1", "Nope"], { env })).toMatchObject({
      code: 4,
      envelope: { error: { code: "permission_denied" } },
    });
    expect((await json(["comment", "list", "ALP-1"], { env })).envelope.data.comments).toHaveLength(5);
  });

  it("wiki search finds pages a page of results at a time, and wiki view shows one, only in the token's projects", async () => {
    async function page(projectId: string, title: string, bodyMarkdown: string) {
      const response = await worker.fetch(
        new Request(`${origin}/api/projects/${projectId}/wiki`, {
          method: "POST",
          headers: { ...owner, "content-type": "application/json" },
          body: JSON.stringify({ title, bodyMarkdown }),
        }),
        env,
      );
      if (response.status !== 201) throw new Error(`page not created: ${await response.text()}`);
      return ((await response.json()) as { id: string }).id;
    }
    const setup = await page("prj_a", "Setup guide", "Install with pnpm.");
    // The app refuses control characters; one already stored is still shown safely.
    await db.exec(
      `UPDATE wiki_pages SET body_markdown = 'Install with pnpm.\n\u001b[2Jcleared\tthen run.' WHERE id = '${setup}'`,
    );
    await page("prj_a", "Release notes", "Mentions setup once.");
    await page("prj_a", "Glossary", "Words.");
    const secret = await page("prj_b", "Setup B", "Secret setup.");
    const { token } = await createToken({ accessLevel: "read", projectIds: ["prj_a"] });
    const vars = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: token };

    // The server searches: title or body, any case; another project's page is not found.
    const found = await json(["wiki", "search", "SETUP", "--project", "prj_a"], { env: vars });
    expect(found.code).toBe(0);
    expect(found.envelope.data).toMatchObject({ hasMore: false, nextCursor: null });
    expect(found.envelope.data.items.map((item: { title: string }) => item.title).sort()).toEqual([
      "Release notes",
      "Setup guide",
    ]);
    expect(found.envelope.data.items[0]).toMatchObject({ excerpt: expect.any(String) });
    expect(found.envelope.data.items[0].bodyMarkdown).toBeUndefined();

    // One page at a time: the text says how to ask for the next, and the cursor gets it.
    const first = await cli(["wiki", "search", "--project", "prj_a", "--limit", "2"], { env: vars });
    expect(first).toMatchObject({ code: 0, stderr: "" });
    expect(first.stdout.split("\n")[0]).toMatch(/^ID\s+UPDATED\s+TITLE$/);
    const cursor = /More: --cursor (\S+)/.exec(first.stdout)?.[1];
    expect(cursor).toBeTruthy();
    const rest = await json(["wiki", "search", "--project", "prj_a", "--limit", "2", "--cursor", cursor!], {
      env: vars,
    });
    expect(rest.envelope.data).toMatchObject({ hasMore: false, items: [expect.anything()] });
    expect((await cli(["wiki", "search", "nothing-like-this", "--project", "prj_a"], { env: vars })).stdout).toBe(
      'No wiki pages hold "nothing-like-this".\n',
    );
    for (const limit of ["0", "201", "x"]) {
      expect(await json(["wiki", "search", "--project", "prj_a", "--limit", limit], { env: vars })).toMatchObject({
        code: 2,
        envelope: { error: { code: "invalid_argument" } },
      });
    }
    expect(await json(["wiki", "search", "setup", "--project", "prj_b"], { env: vars })).toMatchObject({
      code: 6,
      envelope: { error: { code: "not_found" } },
    });

    // The whole page, its Markdown line by line with control characters replaced.
    const shown = await cli(["wiki", "view", setup], { env: vars });
    expect(shown).toMatchObject({ code: 0, stderr: "" });
    const lines = shown.stdout.split("\n");
    expect(lines[0]).toBe("Setup guide");
    expect(lines).toContain(`ID:       ${setup}`);
    expect(lines.slice(-3)).toEqual(["Install with pnpm.", "�[2Jcleared    then run.", ""]);
    expect(await json(["wiki", "view", setup], { env: vars })).toMatchObject({
      code: 0,
      envelope: { data: { id: setup, bodyMarkdown: expect.stringContaining("pnpm") } },
    });
    expect(await json(["wiki", "view", secret], { env: vars })).toMatchObject({
      code: 6,
      envelope: { error: { code: "not_found" } },
    });
    expect(await json(["wiki", "view"], { env: vars })).toMatchObject({ code: 2 });
  });

  it("reports what the server refuses with exit 4: a read-only token, and a role that does not allow it", async () => {
    const reader = await createToken({ accessLevel: "read" });
    const readOnly = await cli(["test", "create-task"], {
      env: { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: reader.token },
    });
    expect(readOnly.code).toBe(4);
    expect(readOnly.stderr).toContain("The API token is read only; this needs a token with write access");
    expect(readOnly.stderr).toContain("token_read_only, HTTP 403");

    // A viewer's write token still cannot write: never more than the user's own role.
    const viewers = await createToken({ accessLevel: "write" }, viewer);
    const forbidden = await json(["test", "create-task"], {
      env: { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: viewers.token },
    });
    expect(forbidden).toMatchObject({
      code: 4,
      envelope: { error: { code: "permission_denied", details: { status: 403, serverError: "forbidden" } } },
    });
    expect(await db.get("SELECT COUNT(*) AS n FROM tasks WHERE title = 'From a test'")).toEqual({ n: 0 });
  });
});

describe("cli text output of server data", () => {
  it("replaces control characters, so a name cannot rewrite the terminal", () => {
    const table = formatTable(["ID", "NAME"], [["prj_a", "Evil\u001b[2J\nline\u202e"]]);
    expect(table).toBe("ID     NAME\nprj_a  Evil�[2J�line�");
  });

  it("pads a column by the width a terminal gives it, two columns for a wide character", () => {
    expect(displayWidth("Todo作業中")).toBe(10);
    expect(
      formatTable(
        ["STATUS", "KEY"],
        [
          ["作業中", "A-1"],
          ["Todo", "A-2"],
        ],
      ),
    ).toBe("STATUS  KEY\n作業中  A-1\nTodo    A-2");
  });
});
