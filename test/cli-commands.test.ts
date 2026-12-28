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
import { formatTable } from "../packages/cli/src/presentation/table.ts";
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
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES
        ('prj_a', 'ws_demo', 'Alpha', 'alpha', 'ALP'), ('prj_b', 'ws_demo', 'Beta', 'beta', 'BET');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived)
        VALUES ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0);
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
});
