/**
 * The built CLI against a real local Worker (docs/cli.md#end-to-end-test): starts `wrangler dev` on a fresh database of
 * its own (scripts/e2e/server.ts, port CLI_E2E_PORT, default 8841, state in .wrangler/e2e-<port>), makes API tokens
 * through the REST API as the development user, then runs packages/cli/dist/projectflare.js the way a person would:
 * login --token-stdin, status --check, project list (table and --json), a token limited to one project, a revoked
 * token, logout. The CLI gets an empty home and configuration directory and keeps the token in a file
 * (--insecure-storage file), so the machine's own credential store is never touched. Everything it started or wrote is
 * removed afterwards, also on failure.
 *
 *   node scripts/e2e/cli.ts                                   builds the app and the CLI first
 *   E2E_SKIP_BUILD=1 CLI_SKIP_BUILD=1 node scripts/e2e/cli.ts reuses dist/ and packages/cli/dist
 */
import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const repo = join(import.meta.dirname, "../..");
const port = process.env.CLI_E2E_PORT ?? "8841";
if (port === "8787" || port === "8788") throw new Error(`Port ${port} belongs to pnpm dev or the Playwright tests.`);
const origin = `http://127.0.0.1:${port}`;
const state = join(repo, `.wrangler/e2e-${port}`);
const bin = join(repo, "packages/cli/dist/projectflare.js");
const work = mkdtempSync(join(tmpdir(), "projectflare-cli-e2e-"));
const secrets: string[] = [];
let server: ChildProcess | undefined;
let steps = 0;
let currentStep = "starting";

function step(name: string) {
  steps++;
  currentStep = name;
  console.log(`cli e2e: ${name}`);
}

/** A failed check. Its message is written by this script, never taken from a response, so it holds no token. */
class CheckFailed extends Error {}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new CheckFailed(message);
}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  // The development user (AUTH_MODE=development): local@example.com, the demo organization's owner.
  const response = await fetch(`${origin}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  // The body is left out: an answer from the token routes may hold a token.
  if (!response.ok) throw new Error(`${method} ${path}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

async function createToken(input: Record<string, unknown>) {
  const created = await api<{ token: string; apiToken: { id: string } }>("POST", "/api/workspaces/ws_demo/api-tokens", {
    name: `cli-e2e-${secrets.length}`,
    expiresInDays: 1,
    ...input,
  });
  secrets.push(created.token);
  return { token: created.token, id: created.apiToken.id };
}

const cliEnv = {
  PATH: [dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
  HOME: join(work, "home"),
  XDG_CONFIG_HOME: join(work, "config"),
};

function cli(args: string[], stdin = "") {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: work,
    env: cliEnv,
    input: stdin,
    encoding: "utf8",
    timeout: 60_000,
  });
  const output = `${result.stdout}${result.stderr}`;
  for (const secret of secrets) check(!output.includes(secret), `projectflare ${args.join(" ")} printed a token`);
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

function json(args: string[], stdin = "") {
  const result = cli([...args, "--json"], stdin);
  check(
    result.stderr === "",
    `projectflare ${args.join(" ")} --json wrote ${result.stderr.length} characters to stderr`,
  );
  return { code: result.code, envelope: JSON.parse(result.stdout) as { ok: boolean; data?: any; error?: any } };
}

const login = (token: string, ...extra: string[]) =>
  cli(
    ["login", "--url", origin, "--allow-insecure-localhost", "--token-stdin", "--insecure-storage", "file", ...extra],
    `${token}\n`,
  );

async function startServer() {
  server = spawn(process.execPath, ["scripts/e2e/server.ts"], {
    cwd: repo,
    env: { ...process.env, E2E_PORT: port },
    stdio: ["ignore", "ignore", "inherit"],
    detached: true,
  });
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`the e2e server exited with ${server.exitCode}`);
    const live = await fetch(`${origin}/api/health/live`).then(
      (response) => response.ok,
      () => false,
    );
    if (live) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`the e2e server did not answer on ${origin}`);
}

async function stopServer() {
  if (!server || server.exitCode !== null || server.pid === undefined) return;
  const exited = new Promise((resolve) => server?.once("exit", resolve));
  // The whole group: pnpm, wrangler and workerd.
  process.kill(-server.pid, "SIGTERM");
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 10_000))]);
  if (server.exitCode === null) process.kill(-server.pid, "SIGKILL");
}

async function main() {
  if (process.env.CLI_SKIP_BUILD !== "1") execFileSync("pnpm", ["build:cli"], { cwd: repo, stdio: "inherit" });
  step(`starting the Worker on ${origin}`);
  await startServer();
  await api("GET", "/api/me");
  const extra = await api<{ id: string }>("POST", "/api/workspaces/ws_demo/projects", {
    name: "CLI e2e",
    key: "CLIE",
  });

  step("login with a read-only token, checked with the server");
  const reader = await createToken({ accessLevel: "read" });
  const loggedIn = login(reader.token);
  check(loggedIn.code === 0, `login exited ${loggedIn.code}`);
  check(loggedIn.stdout.includes("Signed in as local"), `login did not say who`);
  check(loggedIn.stdout.includes("Token: read only; all projects"), "login did not show the token's access");

  step("status --check");
  const status = cli(["status", "--check"]);
  check(status.code === 0 && status.stdout.includes("reachable"), `status --check: ${status.code}`);

  step("project list, as a table and as JSON");
  const table = cli(["project", "list"]);
  check(table.code === 0, `project list exited ${table.code}`);
  check(table.stdout.startsWith("ID"), "project list has no header");
  check(table.stdout.includes("prj_launch") && table.stdout.includes(extra.id), "project list misses a project");
  const list = json(["project", "list"]);
  check(list.code === 0 && list.envelope.ok && Array.isArray(list.envelope.data), "project list --json");

  step("task list and task view in a new project");
  const task = await api<{ id: string; taskKey: string }>("POST", `/api/projects/${extra.id}/tasks`, {
    title: "From the CLI e2e",
  });
  const tasks = cli(["task", "list", "--project", extra.id]);
  check(tasks.code === 0 && tasks.stdout.includes(task.taskKey), `task list exited ${tasks.code}`);
  const viewed = json(["task", "view", task.taskKey]);
  check(viewed.code === 0 && viewed.envelope.data.id === task.id, `task view exited ${viewed.code}`);

  step("task create, task update and comments with a write token");
  const writer = await createToken({ accessLevel: "write" });
  check(login(writer.token, "--profile", "writer").code === 0, "login --profile writer");
  const made = json(["task", "create", "--profile", "writer", "--project", extra.id, "Made", "by", "the", "CLI"]);
  check(made.code === 0 && made.envelope.data.title === "Made by the CLI", `task create exited ${made.code}`);
  const key = made.envelope.data.taskKey as string;
  const updated = json(["task", "update", key, "--profile", "writer", "--priority", "high"]);
  check(updated.code === 0 && updated.envelope.data.priority === "high", `task update exited ${updated.code}`);
  const commented = cli(["comment", "add", key, "--profile", "writer", "Done", "from", "the", "CLI"]);
  check(commented.code === 0, `comment add exited ${commented.code}`);
  const comments = json(["comment", "list", key, "--profile", "writer"]);
  check(comments.code === 0 && comments.envelope.data.comments[0]?.body === "Done from the CLI", "comment list");
  check(cli(["logout", "--profile", "writer"]).code === 0, "logout --profile writer");

  step("a token limited to one project lists only it");
  const scoped = await createToken({ accessLevel: "read", projectIds: [extra.id] });
  check(login(scoped.token, "--profile", "scoped").code === 0, "login --profile scoped");
  const only = json(["project", "list", "--profile", "scoped"]);
  check(JSON.stringify(only.envelope.data.map((p: { id: string }) => p.id)) === JSON.stringify([extra.id]), "scope");

  step("a revoked token: refused with exit 4, and login stores nothing");
  await api("DELETE", `/api/api-tokens/${reader.id}`);
  const refused = json(["status", "--check"]);
  check(refused.code === 4 && refused.envelope.error.code === "unauthenticated", `status --check: ${refused.code}`);
  check(cli(["project", "list"]).code === 4, "project list with a revoked token did not exit 4");
  check(login(reader.token, "--profile", "revoked").code === 4, "login with a revoked token did not exit 4");
  const profiles = json(["profile", "list"]).envelope.data.profiles.map((p: { name: string }) => p.name);
  check(!profiles.includes("revoked"), "a refused login left a profile");

  step("logout");
  check(cli(["logout"]).code === 0 && cli(["logout", "--profile", "scoped"]).code === 0, "logout");
  check(json(["status"]).envelope.data.credential.present === false, "status still finds a token after logout");
  const config = join(work, "config", "projectflare");
  for (const file of readdirSync(config)) {
    const text = readFileSync(join(config, file), "utf8");
    check(!secrets.some((secret) => text.includes(secret)), `${file} still holds a token after logout`);
  }
}

let failed = false;
try {
  await main();
  console.log(`cli e2e: ${steps} steps passed`);
} catch (error) {
  failed = true;
  // Only the step is named, never the error: a message can carry text that came from the server or the CLI.
  // Rerun the step by hand to see more.
  console.error(`cli e2e failed at step ${steps} (${currentStep})`);
  if (error instanceof CheckFailed) console.error("a check of that step did not hold");
} finally {
  await stopServer();
  rmSync(work, { recursive: true, force: true });
  rmSync(state, { recursive: true, force: true });
  rmSync(join(repo, `wrangler.e2e-${port}.toml`), { force: true });
}
process.exit(failed ? 1 : 0);
