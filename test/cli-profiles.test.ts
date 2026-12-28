import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nodeConfigFiles, userConfigDir } from "../packages/cli/src/adapters/node-config.ts";
import {
  fileSecretStore,
  keychainStore,
  libsecretStore,
  type RunTool,
} from "../packages/cli/src/adapters/secret-stores.ts";
import { resolveConnection } from "../packages/cli/src/application/connection.ts";
import { CliError } from "../packages/cli/src/application/errors.ts";
import type { ApiClientFactory, CliPorts, SecretStore, StorageKind } from "../packages/cli/src/application/ports.ts";
import { parseOrigin } from "../packages/cli/src/application/values.ts";
import type { Envelope } from "../packages/cli/src/presentation/output.ts";
import { run } from "../packages/cli/src/presentation/run.ts";

// Connection profiles and credentials (docs/cli.md#profiles): the real configuration files in a temporary directory,
// a fake OS credential store. Every test also checks that no token reached stdout, stderr, the JSON or a file other
// than the store it was saved in.

const tokenA = "pft_AAAAaaaa1111bbbb2222";
const tokenB = "pft_BBBBbbbb3333cccc4444";
const tokens = [tokenA, tokenB];

let root: string;
let repo: string;
let configDir: string;
let keychain: Map<string, string>;
let osStore: boolean;
let printed: string[];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "projectflare-profiles-"));
  repo = join(root, "repo");
  mkdirSync(join(repo, ".git"), { recursive: true });
  configDir = userConfigDir({ XDG_CONFIG_HOME: join(root, "xdg") }, "linux", join(root, "home"));
  keychain = new Map();
  osStore = true;
  printed = [];
});

/** Every file under the temporary directory, but the token file of `--insecure-storage file` when `allowed`. */
function filesOf(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesOf(path) : [path];
  });
}

afterEach(() => {
  const credentials = join(configDir, "credentials.json");
  const leaks = [
    ...filesOf(root)
      .filter((path) => path !== credentials)
      .filter((path) => tokens.some((token) => readFileSync(path, "utf8").includes(token))),
    ...printed.filter((text) => tokens.some((token) => text.includes(token))).map(() => "the output"),
  ];
  rmSync(root, { recursive: true, force: true });
  // Named without the token, so the failure itself does not print it.
  if (leaks.length) throw new Error(`A token was found in ${leaks.join(", ")}.`);
});

const posix = process.platform !== "win32";

function fakeKeychain(): SecretStore {
  return {
    kind: "keychain",
    get: async (account) => keychain.get(account),
    set: async (account, secret) => void keychain.set(account, secret),
    delete: async (account) => keychain.delete(account),
  };
}

interface Options {
  env?: Record<string, string>;
  stdin?: string;
  /** Answers of prompts, in order; a test that gives some runs in a terminal. */
  answers?: string[];
}

function ports(options: Options = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const prompts: { question: string; hidden: boolean }[] = [];
  const answers = [...(options.answers ?? [])];
  const terminal = options.answers !== undefined;
  const file = fileSecretStore(join(configDir, "credentials.json"), process.platform);
  const stores: Record<StorageKind, SecretStore> = { keychain: fakeKeychain(), libsecret: fakeKeychain(), file };
  const value: CliPorts = {
    io: {
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
      stdinIsTTY: terminal,
      stdoutIsTTY: terminal,
    },
    runtime: { cliVersion: "1.0.0", nodeVersion: "v26.14.0", platform: "linux", arch: "x64", env: options.env ?? {} },
    input: {
      readStdin: async () => options.stdin ?? "",
      prompt: async (question, { hidden }) => {
        prompts.push({ question, hidden });
        return answers.shift() ?? "";
      },
    },
    config: nodeConfigFiles({ configDir, cwd: repo }),
    secrets: { system: async () => (osStore ? stores.keychain : undefined), of: (kind) => stores[kind] },
  };
  return { value, out, err, prompts };
}

// The server's answer to `login`'s check (GET /api/cli/me); test/cli-commands.test.ts runs it against the Worker.
const me = {
  id: "usr_1",
  email: "me@example.com",
  name: "Me",
  workspaces: [{ id: "ws_1", name: "Org", role: "owner" }],
  token: { id: "tok_1", workspaceId: "ws_1", accessLevel: "read", projectIds: null },
};
const fakeServer: ApiClientFactory = () => ({
  request: async ({ path }) => {
    if (path !== "/me") throw new Error(`unexpected request ${path}`);
    return { status: 200, body: me, header: () => null };
  },
});

async function cli(argv: string[], options: Options = {}) {
  const io = ports(options);
  const code = await run(argv, {
    ports: io.value,
    signal: new AbortController().signal,
    createApiClient: fakeServer,
  });
  const stdout = io.out.join("");
  const stderr = io.err.join("");
  printed.push(stdout, stderr);
  return { code, stdout, stderr, prompts: io.prompts };
}

async function json(argv: string[], options: Options = {}) {
  const result = await cli([...argv, "--json"], options);
  expect(result.stderr).toBe("");
  return { code: result.code, envelope: JSON.parse(result.stdout) as Envelope };
}

async function connect(request: { profile?: string; project?: string } = {}, options: Options = {}) {
  return resolveConnection(ports(options).value, { ...request, signal: new AbortController().signal });
}

async function connectError(request: { profile?: string; project?: string } = {}, options: Options = {}) {
  const error = await connect(request, options).then(
    () => null,
    (failure: unknown) => failure,
  );
  expect(error).toBeInstanceOf(CliError);
  printed.push((error as CliError).message);
  return error as CliError;
}

async function loginTwo() {
  expect(
    (
      await cli(["login", "--profile", "a", "--url", "https://a.example.com", "--project", "pa", "--token-stdin"], {
        stdin: `${tokenA}\n`,
      })
    ).code,
  ).toBe(0);
  expect(
    (
      await cli(
        ["login", "--profile", "b", "--url", "https://b.example.com:8443/", "--project", "pb", "--token-stdin"],
        { stdin: tokenB },
      )
    ).code,
  ).toBe(0);
}

const userConfig = () => join(configDir, "config.json");
const writeRepoFile = (content: unknown) =>
  writeFileSync(join(repo, ".projectflare.json"), typeof content === "string" ? content : JSON.stringify(content));

describe("cli profiles: login and resolving a connection", () => {
  it("keeps two instances' tokens and projects apart", async () => {
    await loginTwo();
    expect(await connect({ profile: "a" })).toEqual({
      profile: "a",
      origin: "https://a.example.com",
      token: tokenA,
      projectId: "pa",
    });
    expect(await connect({ profile: "b" })).toEqual({
      profile: "b",
      origin: "https://b.example.com:8443",
      token: tokenB,
      projectId: "pb",
    });
    // The first profile became the default; `profile use` and PROJECTFLARE_PROFILE switch it.
    expect((await connect()).profile).toBe("a");
    expect((await cli(["profile", "use", "b"])).code).toBe(0);
    expect(await connect()).toMatchObject({ profile: "b", token: tokenB, projectId: "pb" });
    expect(await connect({}, { env: { PROJECTFLARE_PROFILE: "a" } })).toMatchObject({ token: tokenA, projectId: "pa" });
    expect(await connect({ profile: "b" }, { env: { PROJECTFLARE_PROFILE: "a" } })).toMatchObject({ token: tokenB });
    // The tokens are in the store, under the profile and the origin; the configuration only says where.
    expect([...keychain.keys()].sort()).toEqual(["a@https://a.example.com", "b@https://b.example.com:8443"]);
    expect(JSON.parse(readFileSync(userConfig(), "utf8")).profiles.a).toEqual({
      origin: "https://a.example.com",
      projectId: "pa",
      credential: { storage: "keychain", origin: "https://a.example.com" },
    });
  });

  it.skipIf(!posix)("writes the user configuration readable by the user only", async () => {
    await loginTwo();
    expect(statSync(userConfig()).mode & 0o777).toBe(0o600);
    expect(statSync(configDir).mode & 0o777).toBe(0o700);
  });

  it("applies a repository file's project only to the profile it names", async () => {
    await loginTwo();
    writeRepoFile({ profile: "b", projectId: "repo-project" });
    expect(await connect()).toEqual({
      profile: "b",
      origin: "https://b.example.com:8443",
      token: tokenB,
      projectId: "repo-project",
    });
    expect(await connect({ profile: "a" })).toMatchObject({ token: tokenA, projectId: "pa" });
    expect(await connect({ project: "flag-project" })).toMatchObject({ token: tokenB, projectId: "flag-project" });
  });

  it("never lets a repository file set the origin or a token", async () => {
    await loginTwo();
    for (const content of [
      { profile: "a", origin: "https://evil.example.com" },
      { profile: "a", url: "https://evil.example.com" },
      { profile: "a", token: "pft_x" },
      { projectId: "p1" },
      { profile: "a", extra: true },
      "{ not json",
    ]) {
      writeRepoFile(content);
      const { code, envelope } = await json(["status"]);
      expect(code).toBe(3);
      expect(envelope).toMatchObject({ ok: false, error: { code: "invalid_config" } });
      expect(!envelope.ok && envelope.error.message).toContain(".projectflare.json");
      expect((await connectError()).exitCode).toBe(3);
    }
    writeRepoFile({ profile: "a", origin: "https://evil.example.com" });
    const text = await cli(["status"]);
    expect(text.stderr).toContain("'origin' is not allowed");
  });

  it("does not send a stored token to another origin", async () => {
    await loginTwo();
    const error = await connectError({ profile: "a" }, { env: { PROJECTFLARE_URL: "https://evil.example.com" } });
    expect(error.code).toBe("credential_origin_mismatch");
    expect(error.exitCode).toBe(4);
    // A token given for that origin is used, without the other instance's project.
    expect(
      await connect(
        { profile: "a" },
        { env: { PROJECTFLARE_URL: "https://c.example.com", PROJECTFLARE_TOKEN: tokenB } },
      ),
    ).toEqual({ profile: "a", origin: "https://c.example.com", token: tokenB, projectId: undefined });

    // A profile whose origin was edited by hand keeps its token bound to the old one.
    const config = JSON.parse(readFileSync(userConfig(), "utf8"));
    config.profiles.a.origin = "https://evil.example.com";
    writeFileSync(userConfig(), JSON.stringify(config));
    expect((await connectError({ profile: "a" })).code).toBe("credential_origin_mismatch");
    const status = await json(["status", "--profile", "a"]);
    expect(status.code).toBe(0);
    expect(status.envelope).toMatchObject({ ok: true, data: { credential: { present: false, source: null } } });
  });

  it("works from environment variables alone, for CI", async () => {
    const env = { PROJECTFLARE_URL: "https://ci.example.com", PROJECTFLARE_TOKEN: tokenA };
    expect(await connect({ project: "p1" }, { env })).toEqual({
      profile: undefined,
      origin: "https://ci.example.com",
      token: tokenA,
      projectId: "p1",
    });
    // A committed repository file names a profile this machine does not have: its project still applies.
    writeRepoFile({ profile: "work", projectId: "repo-project" });
    expect(await connect({}, { env })).toMatchObject({ profile: "work", projectId: "repo-project" });
    const status = await json(["status"], { env });
    expect(status.envelope).toMatchObject({
      ok: true,
      data: {
        profile: { name: "work", source: ".projectflare.json", exists: false },
        origin: { value: "https://ci.example.com", source: "PROJECTFLARE_URL" },
        credential: { source: "env", present: true },
      },
    });
  });

  it("fails with a configuration error when nothing is configured", async () => {
    const error = await connectError();
    expect(error).toMatchObject({ code: "profile_not_found", exitCode: 3 });
    expect(error.message).toContain("projectflare login");
    expect((await connectError({ profile: "nope" })).message).toContain("Profile 'nope' (from --profile)");
    expect((await connectError({}, { env: { PROJECTFLARE_URL: "https://a.example.com" } })).code).toBe("not_logged_in");
  });

  it("asks for the token without echoing it in a terminal", async () => {
    const result = await cli(["login", "--url", "https://pm.example.com"], { answers: [tokenA] });
    expect(result.code).toBe(0);
    expect(result.prompts).toEqual([{ question: expect.stringContaining("API token"), hidden: true }]);
    expect(result.stdout).toContain("profile 'default' (default)");
    expect(await connect()).toMatchObject({ profile: "default", token: tokenA });
  });

  it("logging in again for another origin replaces the old token", async () => {
    await loginTwo();
    const result = await json(["login", "--profile", "a", "--url", "https://new.example.com", "--token-stdin"], {
      stdin: tokenB,
    });
    expect(result.envelope).toMatchObject({
      ok: true,
      data: {
        profile: "a",
        origin: "https://new.example.com",
        projectId: null,
        previousOrigin: "https://a.example.com",
      },
    });
    expect(keychain.has("a@https://a.example.com")).toBe(false);
    expect(await connect({ profile: "a" })).toMatchObject({ origin: "https://new.example.com", token: tokenB });
  });
});

describe("cli profiles: non-interactive login", () => {
  it("fails cleanly without a token and stores nothing", async () => {
    for (const argv of [
      ["login", "--url", "https://pm.example.com"],
      ["login", "--url", "https://pm.example.com", "--no-input"],
    ]) {
      const result = await json(argv);
      expect(result.code).toBe(2);
      expect(result.envelope).toMatchObject({ ok: false, error: { code: "missing_argument" } });
      expect(!result.envelope.ok && result.envelope.error.message).toContain(
        "Give the token on stdin with --token-stdin",
      );
    }
    const empty = await json(["login", "--url", "https://pm.example.com", "--token-stdin"], { stdin: "\n" });
    expect(empty.code).toBe(2);
    expect((await json(["login", "--token-stdin"], { stdin: tokenA })).envelope).toMatchObject({
      error: { code: "missing_argument", message: expect.stringContaining("--url") },
    });
    expect(keychain.size).toBe(0);
    expect(readdirSync(root).includes("xdg")).toBe(false);
  });

  it("never takes the token as an argument, and never echoes it", async () => {
    for (const argv of [
      ["login", "--url", "https://pm.example.com", `--token=${tokenA}`],
      ["login", "--url", "https://pm.example.com", "--token", tokenA],
      ["login", "--url", "https://pm.example.com", tokenA],
    ]) {
      const result = await cli(argv);
      expect(result.code).toBe(2);
    }
    expect(keychain.size).toBe(0);
  });

  it("does not echo a malformed token", async () => {
    const result = await json(["login", "--url", "https://pm.example.com", "--token-stdin"], {
      stdin: `${tokenA} ${tokenB}`,
    });
    expect(result.code).toBe(2);
    expect(result.envelope).toMatchObject({ ok: false, error: { code: "invalid_argument" } });
  });

  it("refuses an invalid PROJECTFLARE_TOKEN without showing it", async () => {
    const result = await json(["status"], {
      env: { PROJECTFLARE_URL: "https://pm.example.com", PROJECTFLARE_TOKEN: `${tokenA}\u0000` },
    });
    expect(result.code).toBe(3);
  });
});

describe("cli profiles: origins", () => {
  it.each([
    ["HTTPS://PM.Example.com:443/", "https://pm.example.com"],
    ["https://pm.example.com:8443", "https://pm.example.com:8443"],
    ["  https://xn--r8jz45g.example  ", "https://xn--r8jz45g.example"],
  ])("normalizes %j", (input, origin) => {
    expect(parseOrigin(input, { allowInsecureLocalhost: false, code: "invalid_argument", source: "--url" })).toBe(
      origin,
    );
  });

  it.each([
    ["http://pm.example.com", true],
    ["http://localhost:8787", false],
    ["http://10.0.0.1", true],
    ["ftp://pm.example.com", true],
    ["https://user:pass@pm.example.com", true],
    ["https://pm.example.com/app", true],
    ["https://pm.example.com/?x=1", true],
    ["pm.example.com", true],
  ])("refuses %j (even with --allow-insecure-localhost: %s)", async (url, always) => {
    const result = await json(["login", "--url", url, "--token-stdin"], { stdin: tokenA });
    expect(result.code).toBe(2);
    expect(result.envelope).toMatchObject({ ok: false, error: { code: "invalid_argument" } });
    const allowed = await json(["login", "--url", url, "--token-stdin", "--allow-insecure-localhost"], {
      stdin: tokenA,
    });
    expect(allowed.code).toBe(always ? 2 : 0);
  });

  it.each(["http://localhost:8787", "http://127.0.0.1:8787", "http://[::1]:8787"])(
    "accepts %s with --allow-insecure-localhost",
    async (url) => {
      const result = await cli(["login", "--url", url, "--allow-insecure-localhost", "--token-stdin"], {
        stdin: tokenA,
      });
      expect(result.code).toBe(0);
      expect((await connect()).origin).toBe(url);
      // PROJECTFLARE_URL needs the same explicit permission.
      const env = { PROJECTFLARE_URL: url, PROJECTFLARE_TOKEN: tokenB };
      expect((await connectError({}, { env })).code).toBe("invalid_config");
      expect(await connect({}, { env: { ...env, PROJECTFLARE_ALLOW_INSECURE_LOCALHOST: "1" } })).toMatchObject({
        origin: url,
        token: tokenB,
      });
    },
  );
});

describe("cli profiles: configuration errors", () => {
  it.each([
    ["{ broken", "not valid JSON"],
    ["[]", "must be a JSON object"],
    [JSON.stringify({ version: 2, profiles: {} }), "unsupported version"],
    [JSON.stringify({ version: 1, profiles: { a: { origin: "http://pm.example.com" } } }), "only https://"],
    [JSON.stringify({ version: 1, profiles: { a: { origin: "https://a.example.com", token: "x" } } }), "unknown key"],
    [JSON.stringify({ version: 1, defaultProfile: "x", profiles: {} }), "is not a profile"],
    [
      JSON.stringify({
        version: 1,
        profiles: {
          a: { origin: "https://a.example.com", credential: { storage: "paper", origin: "https://a.example.com" } },
        },
      }),
      "credential.storage",
    ],
  ])("%s is exit 3 with a clear message", async (content, message) => {
    mkdirSync(configDir, { recursive: true });
    writeFileSync(userConfig(), content);
    for (const argv of [
      ["status"],
      ["profile", "list"],
      ["logout"],
      ["login", "--url", "https://a.example.com", "--token-stdin"],
    ]) {
      const text = await cli(argv, { stdin: tokenA });
      expect(text.code).toBe(3);
      expect(text.stderr).toContain(userConfig());
      expect(text.stderr).toContain(message);
      const result = await json(argv, { stdin: tokenA });
      expect(result.envelope).toMatchObject({ ok: false, error: { code: "invalid_config" } });
    }
    expect(keychain.size).toBe(0);
  });
});

describe("cli profiles: logout, status, init and profile list", () => {
  it("logout removes the stored token and says how to revoke it", async () => {
    await loginTwo();
    const result = await cli(["logout", "--profile", "a"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Removed the token of profile 'a'");
    expect(result.stdout).toContain("revoke it in ProjectFlare under Account → API tokens");
    expect(keychain.has("a@https://a.example.com")).toBe(false);
    expect(keychain.has("b@https://b.example.com:8443")).toBe(true);
    expect(await connectError({ profile: "a" })).toMatchObject({ code: "not_logged_in", exitCode: 4 });
    expect(await connect({ profile: "b" })).toMatchObject({ token: tokenB });
    const again = await json(["logout", "--profile", "a"]);
    expect(again.envelope).toMatchObject({ ok: true, data: { removed: false } });
    expect((await json(["logout", "--profile", "zz"])).code).toBe(3);
  });

  it("status shows where everything comes from, never the token", async () => {
    await loginTwo();
    writeRepoFile({ profile: "b", projectId: "repo-project" });
    const text = await cli(["status"]);
    expect(text.code).toBe(0);
    expect(text.stdout).toContain("b (from .projectflare.json)");
    expect(text.stdout).toContain("https://b.example.com:8443 (from profile)");
    expect(text.stdout).toContain("repo-project (from .projectflare.json)");
    expect(text.stdout).toContain("stored in the macOS Keychain");
    const result = await json(["status", "--profile", "a"]);
    expect(result.envelope).toEqual({
      ok: true,
      data: {
        profile: { name: "a", source: "--profile", exists: true },
        origin: { value: "https://a.example.com", source: "profile" },
        projectId: { value: "pa", source: "profile" },
        credential: { source: "store", storage: "keychain", present: true, problem: null },
        userConfig: userConfig(),
        repoConfig: join(repo, ".projectflare.json"),
        server: null,
      },
    });
    const list = await json(["profile", "list"]);
    expect(list.envelope).toMatchObject({
      ok: true,
      data: {
        profiles: [
          { name: "a", origin: "https://a.example.com", projectId: "pa", storage: "keychain", default: true },
          { name: "b", origin: "https://b.example.com:8443", projectId: "pb", storage: "keychain", default: false },
        ],
      },
    });
  });

  it("init writes a profile name and a project id only", async () => {
    await loginTwo();
    const result = await cli(["init", "--profile", "b"]);
    expect(result.code).toBe(0);
    expect(JSON.parse(readFileSync(join(repo, ".projectflare.json"), "utf8"))).toEqual({
      profile: "b",
      projectId: "pb",
    });
    expect((await json(["init", "--project", "p9"])).envelope).toMatchObject({
      ok: false,
      error: { code: "invalid_config", message: expect.stringContaining("--force") },
    });
    expect((await cli(["init", "--project", "p9", "--force"])).code).toBe(0);
    expect(JSON.parse(readFileSync(join(repo, ".projectflare.json"), "utf8"))).toEqual({
      profile: "a",
      projectId: "p9",
    });
    expect(await connect()).toMatchObject({ profile: "a", token: tokenA, projectId: "p9" });
  });

  it("init without a project fails without prompting when not interactive", async () => {
    await cli(["login", "--url", "https://a.example.com", "--token-stdin"], { stdin: tokenA });
    const result = await json(["init"]);
    expect(result.envelope).toMatchObject({ ok: false, error: { code: "missing_argument" } });
    expect((await cli(["init"], { answers: ["p7"] })).code).toBe(0);
  });
});

describe("cli profiles: credential storage", () => {
  it("without an OS store, login fails unless a file is asked for", async () => {
    osStore = false;
    const refused = await json(["login", "--url", "https://pm.example.com", "--token-stdin"], { stdin: tokenA });
    expect(refused.code).toBe(3);
    expect(refused.envelope).toMatchObject({ ok: false, error: { code: "credential_storage_unavailable" } });
    expect(!refused.envelope.ok && refused.envelope.error.message).toContain("--insecure-storage file");
    expect((await json(["login", "--url", "https://pm.example.com", "--insecure-storage", "disk"])).code).toBe(2);

    const stored = await json(
      ["login", "--url", "https://pm.example.com", "--token-stdin", "--insecure-storage", "file"],
      {
        stdin: tokenA,
      },
    );
    expect(stored.envelope).toMatchObject({ ok: true, data: { storage: "file" } });
    const file = join(configDir, "credentials.json");
    expect(readFileSync(file, "utf8")).toContain(tokenA);
    expect(await connect()).toMatchObject({ token: tokenA });
    expect((await cli(["logout"])).code).toBe(0);
    expect(readFileSync(file, "utf8")).not.toContain(tokenA);
  });

  it.skipIf(!posix)("keeps the token file at 0600 and refuses it when others can read it", async () => {
    osStore = false;
    await cli(["login", "--url", "https://pm.example.com", "--token-stdin", "--insecure-storage", "file"], {
      stdin: tokenA,
    });
    const file = join(configDir, "credentials.json");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    chmodSync(file, 0o644);
    const error = await connectError();
    expect(error).toMatchObject({ code: "invalid_config", exitCode: 3 });
    expect(error.message).toContain("chmod 600");
  });

  it("hands the secret to `security` and `secret-tool` on stdin, never in their arguments", async () => {
    const calls: { command: string; args: readonly string[]; stdin?: string }[] = [];
    const items = new Map<string, string>();
    const fakeTool: RunTool = async (command, args, { stdin }) => {
      calls.push({ command, args, stdin });
      if (command === "security") {
        if (args[0] === "-i") {
          const match = /-a "([^"]*)".*-w "((?:[^"\\]|\\.)*)"/.exec(stdin ?? "");
          if (match) items.set(match[1] as string, (match[2] as string).replace(/\\(.)/g, "$1"));
          return { code: 0, stdout: "", stderr: "" };
        }
        const account = args[args.indexOf("-a") + 1] as string;
        if (!items.has(account)) return { code: 44, stdout: "", stderr: "not found" };
        if (args[0] === "delete-generic-password") {
          items.delete(account);
          return { code: 0, stdout: "", stderr: "" };
        }
        return { code: 0, stdout: `${items.get(account)}\n`, stderr: "" };
      }
      const account = args[args.indexOf("account") + 1] as string;
      if (args[0] === "store") items.set(account, stdin ?? "");
      if (args[0] === "clear") items.delete(account);
      if (args[0] === "lookup") {
        return items.has(account)
          ? { code: 0, stdout: items.get(account) as string, stderr: "" }
          : { code: 1, stdout: "", stderr: "" };
      }
      return { code: 0, stdout: "", stderr: "" };
    };
    const signal = new AbortController().signal;
    for (const store of [keychainStore(fakeTool), libsecretStore(fakeTool)]) {
      const account = `${store.kind}@https://pm.example.com`;
      await store.set(account, tokenA, signal);
      expect(await store.get(account, signal)).toBe(tokenA);
      expect(await store.delete(account, signal)).toBe(true);
      expect(await store.get(account, signal)).toBeUndefined();
      expect(await store.delete(account, signal)).toBe(false);
    }
    expect(calls.some((call) => call.stdin?.includes(tokenA))).toBe(true);
    for (const call of calls) expect(call.args.join(" ")).not.toContain(tokenA);
  });

  it("finds the user configuration directory per platform", () => {
    expect(userConfigDir({ XDG_CONFIG_HOME: "/x" }, "linux", "/home/u")).toBe(join("/x", "projectflare"));
    expect(userConfigDir({ XDG_CONFIG_HOME: "relative" }, "darwin", "/Users/u")).toBe(
      join("/Users/u", ".config", "projectflare"),
    );
    expect(userConfigDir({}, "darwin", "/Users/u")).toBe(join("/Users/u", ".config", "projectflare"));
    expect(userConfigDir({ APPDATA: "C:\\AppData" }, "win32", "C:\\Users\\u")).toBe(
      join("C:\\AppData", "projectflare"),
    );
  });
});
