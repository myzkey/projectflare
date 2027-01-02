import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach } from "vitest";
import worker from "../../packages/cloudflare/src";
import type { Env } from "../../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createHttpClient, type HttpClientOptions } from "../../packages/cli/src/adapters/http-client.ts";
import { nodeConfigFiles, userConfigDir } from "../../packages/cli/src/adapters/node-config.ts";
import type { Command } from "../../packages/cli/src/presentation/command.ts";
import { commands as registered } from "../../packages/cli/src/presentation/commands.ts";
import { cliPorts, envelopeOf, fakeKeychain, removeAndExpectNoToken, runCli } from "./cli";
import { createTestDatabase, type TestDatabase, type TestDialect } from "./databases";

// The commands that talk to the server (docs/cli.md#commands), through `run` and the real HTTP client, against the
// Worker with D1 or PostgreSQL and real API tokens. Every test also checks that no token was printed or written
// outside the credential store.

export const origin = "https://pf.test";
export const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };
export const viewer = { "CF-Access-Authenticated-User-Email": "viewer@example.com" };

interface CliOptions {
  stdin?: string;
  env?: Record<string, string>;
  fetch?: HttpClientOptions["fetch"];
}

/**
 * For a `describe` of commands: before each test, a database with two projects (Alpha with three tasks, Beta with
 * one) and a viewer of Alpha, an empty configuration directory and an empty keychain. `env`, `db`, `keychain` and
 * `secrets` are those of the running test.
 */
export function useWorkerCli(dialect: TestDialect, extraCommands: Command[] = []) {
  let root: string;
  let configDir: string;
  let printed: string[];
  const t = {
    env: undefined as unknown as Env,
    db: undefined as unknown as TestDatabase,
    keychain: new Map<string, string>(),
    /** The tokens that must not be printed or written; `createToken` adds its own. */
    secrets: [] as string[],
  };

  const workerFetch: HttpClientOptions["fetch"] = (input, init) => worker.fetch(new Request(input, init), t.env);

  async function createToken(input: Record<string, unknown>, headers = owner) {
    const response = await worker.fetch(
      new Request(`${origin}/api/workspaces/ws_demo/api-tokens`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ name: "cli", ...input }),
      }),
      t.env,
    );
    if (response.status !== 201) throw new Error(`token not created: ${await response.text()}`);
    const { token, apiToken } = (await response.json()) as { token: string; apiToken: { id: string } };
    t.secrets.push(token);
    return { token, id: apiToken.id };
  }

  async function revoke(id: string) {
    const response = await worker.fetch(
      new Request(`${origin}/api/api-tokens/${id}`, { method: "DELETE", headers: owner }),
      t.env,
    );
    if (response.status !== 200) throw new Error("not revoked");
  }

  async function cli(argv: string[], options: CliOptions = {}) {
    const store = fakeKeychain(t.keychain);
    const io = cliPorts({
      stdin: options.stdin,
      env: options.env,
      runtime: { nodeVersion: "v22.12.0" },
      config: nodeConfigFiles({ configDir, cwd: join(root, "repo") }),
      secrets: { system: async () => store, of: () => store },
    });
    const result = await runCli(argv, io, {
      commands: [...registered, ...extraCommands],
      createApiClient: (resolveConnection) =>
        createHttpClient({
          resolveConnection,
          fetch: options.fetch ?? workerFetch,
          sleep: () => Promise.resolve(),
          userAgent: "projectflare-cli/test",
        }),
    });
    printed.push(result.stdout, result.stderr);
    return result;
  }

  const json = async (argv: string[], options: CliOptions = {}) => envelopeOf(await cli([...argv, "--json"], options));

  const login = (token: string, ...extra: string[]) =>
    cli(["login", "--url", origin, "--token-stdin", ...extra], { stdin: `${token}\n` });

  beforeEach(async () => {
    t.db = await createTestDatabase(dialect);
    t.env = t.db.env;
    root = mkdtempSync(join(tmpdir(), "projectflare-commands-"));
    mkdirSync(join(root, "repo", ".git"), { recursive: true });
    configDir = userConfigDir({ XDG_CONFIG_HOME: join(root, "xdg") }, "linux", join(root, "home"));
    t.keychain = new Map();
    t.secrets = [];
    printed = [];
    if ((await worker.fetch(new Request(`${origin}/api/me`, { headers: owner }), t.env)).status !== 200) {
      throw new Error("sign-in failed");
    }
    await t.db.exec(`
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

  afterEach(() => removeAndExpectNoToken({ root, tokens: t.secrets, printed }));

  return Object.assign(t, { workerFetch, createToken, revoke, cli, json, login });
}
